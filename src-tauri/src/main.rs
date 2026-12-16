#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::{collections::BTreeMap, fs, path::PathBuf, time::Duration};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

type Values = BTreeMap<String, String>;
type CommandResult<T> = Result<T, String>;

struct Database(PathBuf);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Certificate {
    id: i64,
    values: Values,
    updated_at: String,
}

fn connect(path: &PathBuf) -> rusqlite::Result<Connection> {
    let connection = Connection::open(path)?;
    connection.busy_timeout(Duration::from_secs(5))?;
    Ok(connection)
}

fn read_certificate(row: &rusqlite::Row<'_>) -> rusqlite::Result<Certificate> {
    let json: String = row.get(1)?;
    let values = serde_json::from_str(&json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(1, rusqlite::types::Type::Text, Box::new(error))
    })?;
    Ok(Certificate { id: row.get(0)?, values, updated_at: row.get(2)? })
}

#[tauri::command]
fn list_certificates(database: State<'_, Database>) -> CommandResult<Vec<Certificate>> {
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    let mut statement = connection
        .prepare("SELECT id, record_json, updated_at FROM certificates ORDER BY updated_at DESC, id DESC")
        .map_err(|error| error.to_string())?;
    let rows = statement.query_map([], read_certificate).map_err(|error| error.to_string())?;
    rows.collect::<rusqlite::Result<_>>().map_err(|error| error.to_string())
}

#[tauri::command]
fn save_certificate(
    id: Option<i64>,
    values: Values,
    template_version: String,
    database: State<'_, Database>,
) -> CommandResult<Certificate> {
    if template_version != "death-certificate-front-v1"
        || values.len() > 73
        || values.values().any(|value| value.chars().count() > 1000)
    {
        return Err("Invalid certificate data.".into());
    }
    let json = serde_json::to_string(&values).map_err(|error| error.to_string())?;
    let mut connection = connect(&database.0).map_err(|error| error.to_string())?;
    let transaction = connection.transaction().map_err(|error| error.to_string())?;
    let record_id = match id {
        Some(record_id) => {
            let updated = transaction.execute(
                "UPDATE certificates SET record_json = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                 WHERE id = ?2 AND template_version = ?3",
                params![json, record_id, template_version],
            ).map_err(|error| error.to_string())?;
            if updated == 0 {
                return Err("The saved certificate could not be found.".into());
            }
            record_id
        }
        None => {
            transaction.execute(
                "INSERT INTO certificates (record_json, template_version) VALUES (?1, ?2)",
                params![json, template_version],
            ).map_err(|error| error.to_string())?;
            transaction.last_insert_rowid()
        }
    };
    let record = transaction.query_row(
        "SELECT id, record_json, updated_at FROM certificates WHERE id = ?1",
        [record_id],
        read_certificate,
    ).optional().map_err(|error| error.to_string())?
        .ok_or_else(|| "The saved certificate could not be found.".to_owned())?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(record)
}

#[tauri::command]
fn load_print_font() -> CommandResult<Vec<u8>> {
    let directory = std::env::var_os("WINDIR").ok_or("Windows directory not found.")?;
    fs::read(PathBuf::from(directory).join("Fonts").join("courbd.ttf"))
        .map_err(|_| "Courier New Bold is required for the approved print layout.".into())
}

#[tauri::command]
async fn save_pdf(app: tauri::AppHandle, bytes: Vec<u8>) -> CommandResult<bool> {
    if bytes.len() > 10 * 1024 * 1024 || !bytes.starts_with(b"%PDF-") {
        return Err("Invalid print PDF.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let destination = app.dialog().file()
            .add_filter("PDF document", &["pdf"])
            .set_file_name("death-certificate-print.pdf")
            .blocking_save_file();
        let Some(destination) = destination else { return Ok(false); };
        let path = destination.into_path().map_err(|error| error.to_string())?;
        fs::write(path, bytes).map_err(|error| error.to_string())?;
        Ok(true)
    }).await.map_err(|error| error.to_string())?
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let directory = app.path().app_local_data_dir()?;
            fs::create_dir_all(&directory)?;
            let database = directory.join("records.sqlite3");
            let connection = connect(&database)?;
            connection.execute_batch(
                "CREATE TABLE IF NOT EXISTS certificates (
                    id INTEGER PRIMARY KEY,
                    template_version TEXT NOT NULL,
                    record_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                );"
            )?;
            app.manage(Database(database));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list_certificates, save_certificate, load_print_font, save_pdf])
        .run(tauri::generate_context!())
        .expect("FormAlign failed to start");
}
