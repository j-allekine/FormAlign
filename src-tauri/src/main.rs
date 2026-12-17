#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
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
        .prepare("SELECT id, record_json, updated_at FROM certificates WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC")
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
        || values.len() > 96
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
                 WHERE id = ?2 AND template_version = ?3 AND deleted_at IS NULL",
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
fn delete_certificate(id: i64, database: State<'_, Database>) -> CommandResult<()> {
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    connection.execute(
        "UPDATE certificates SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1 AND deleted_at IS NULL",
        [id],
    ).map_err(|error| error.to_string())?;
    Ok(())
}

#[derive(Deserialize, Serialize)]
struct CertificateDefaults {
    province: String,
    city_municipality: String,
    death_place: String,
    preparer_name: String,
    preparer_title: String,
}

#[derive(Serialize)]
struct Doctor {
    id: i64,
    name: String,
}

fn read_doctor(row: &rusqlite::Row<'_>) -> rusqlite::Result<Doctor> {
    Ok(Doctor { id: row.get(0)?, name: row.get(1)? })
}

#[tauri::command]
fn load_defaults(database: State<'_, Database>) -> CommandResult<CertificateDefaults> {
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    connection.query_row(
        "SELECT province, city_municipality, death_place, preparer_name, preparer_title FROM certificate_defaults WHERE id = 1",
        [],
        |row| Ok(CertificateDefaults {
            province: row.get(0)?,
            city_municipality: row.get(1)?,
            death_place: row.get(2)?,
            preparer_name: row.get(3)?,
            preparer_title: row.get(4)?,
        }),
    ).map_err(|error| error.to_string())
}

#[tauri::command]
fn save_defaults(defaults: CertificateDefaults, database: State<'_, Database>) -> CommandResult<CertificateDefaults> {
    let defaults = CertificateDefaults {
        province: defaults.province.trim().to_owned(),
        city_municipality: defaults.city_municipality.trim().to_owned(),
        death_place: defaults.death_place.trim().to_owned(),
        preparer_name: defaults.preparer_name.trim().to_owned(),
        preparer_title: defaults.preparer_title.trim().to_owned(),
    };
    let values = [&defaults.province, &defaults.city_municipality, &defaults.death_place, &defaults.preparer_name, &defaults.preparer_title];
    if values.iter().any(|value| value.chars().count() > 1000) {
        return Err("A certificate default is too long.".into());
    }
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    connection.execute(
        "UPDATE certificate_defaults SET province = ?1, city_municipality = ?2,
            death_place = ?3, preparer_name = ?4, preparer_title = ?5 WHERE id = 1",
        params![defaults.province, defaults.city_municipality, defaults.death_place, defaults.preparer_name, defaults.preparer_title],
    ).map_err(|error| error.to_string())?;
    Ok(defaults)
}

#[tauri::command]
fn list_doctors(database: State<'_, Database>) -> CommandResult<Vec<Doctor>> {
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    let mut statement = connection
        .prepare("SELECT id, name FROM doctors ORDER BY name COLLATE NOCASE, id")
        .map_err(|error| error.to_string())?;
    let rows = statement.query_map([], read_doctor).map_err(|error| error.to_string())?;
    rows.collect::<rusqlite::Result<_>>().map_err(|error| error.to_string())
}

#[tauri::command]
fn save_doctor(id: Option<i64>, name: String, database: State<'_, Database>) -> CommandResult<Doctor> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 200 {
        return Err("Enter a doctor name of up to 200 characters.".into());
    }
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    let doctor = match id {
        Some(id) => connection.query_row(
            "UPDATE doctors SET name = ?1 WHERE id = ?2 RETURNING id, name",
            params![name, id],
            read_doctor,
        ),
        None => connection.query_row(
            "INSERT INTO doctors (name, title) VALUES (?1, '') RETURNING id, name",
            [name],
            read_doctor,
        ),
    }.optional().map_err(|error| error.to_string())?;
    doctor.ok_or_else(|| "The doctor could not be found.".into())
}

#[tauri::command]
fn delete_doctor(id: i64, database: State<'_, Database>) -> CommandResult<()> {
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    connection.execute("DELETE FROM doctors WHERE id = ?1", [id])
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn load_print_font() -> CommandResult<Vec<u8>> {
    let directory = std::env::var_os("WINDIR").ok_or("Windows directory not found.")?;
    fs::read(PathBuf::from(directory).join("Fonts").join("courbd.ttf"))
        .map_err(|_| "Courier New Bold is required for the approved print layout.".into())
}

#[tauri::command]
async fn save_pdf(app: tauri::AppHandle, window: tauri::Window, bytes: Vec<u8>) -> CommandResult<bool> {
    if bytes.len() > 10 * 1024 * 1024 || !bytes.starts_with(b"%PDF-") {
        return Err("Invalid print PDF.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let destination = app.dialog().file()
            .set_parent(&window)
            .set_title("Save certificate PDF")
            .add_filter("PDF document", &["pdf"])
            .set_file_name("death-certificate-print.pdf")
            .blocking_save_file();
        let Some(destination) = destination else { return Ok(false); };
        let mut path = destination.into_path().map_err(|error| error.to_string())?;
        if path.extension().is_none() { path.set_extension("pdf"); }
        fs::write(path, bytes).map_err(|error| error.to_string())?;
        Ok(true)
    }).await.map_err(|error| error.to_string())?
}


#[tauri::command]
async fn open_print_window(app: tauri::AppHandle, lines: serde_json::Value) -> CommandResult<()> {
    let entries = lines.as_array().ok_or("Invalid print layout.")?;
    if entries.is_empty() || entries.len() > 200 { return Err("Invalid print layout.".into()); }
    if let Some(window) = app.get_webview_window("certificate-print") {
        window.close().map_err(|error| error.to_string())?;
    }
    let payload = serde_json::to_string(&lines).map_err(|error| error.to_string())?;
    tauri::WebviewWindowBuilder::new(&app, "certificate-print",
        tauri::WebviewUrl::App("index.html?print=1".into()))
        .title("Print certificate — Actual Size (100%)")
        .inner_size(820.0, 720.0)
        .initialization_script(format!("window.printLines = {};", payload))
        .build().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn print_current_window(window: tauri::WebviewWindow) -> CommandResult<()> {
    if window.label() != "certificate-print" { return Err("Invalid print window.".into()); }
    window.print().map_err(|error| error.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let directory = app.path().app_local_data_dir()?;
            fs::create_dir_all(&directory)?;
            let database = directory.join("records.sqlite3");
            let mut connection = connect(&database)?;
            let migration = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            migration.execute_batch(
                "CREATE TABLE IF NOT EXISTS certificates (
                    id INTEGER PRIMARY KEY,
                    template_version TEXT NOT NULL,
                    record_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                );
                CREATE TABLE IF NOT EXISTS certificate_defaults (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    province TEXT NOT NULL DEFAULT '',
                    city_municipality TEXT NOT NULL DEFAULT '',
                    death_place TEXT NOT NULL DEFAULT '',
                    preparer_name TEXT NOT NULL DEFAULT '',
                    preparer_title TEXT NOT NULL DEFAULT ''
                );
                INSERT OR IGNORE INTO certificate_defaults (id) VALUES (1);
                CREATE TABLE IF NOT EXISTS doctors (
                    id INTEGER PRIMARY KEY,
                    name TEXT NOT NULL,
                    title TEXT NOT NULL
                );"
            )?;
            let has_preparer_title: bool = migration.query_row(
                "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificate_defaults') WHERE name = 'preparer_title')",
                [],
                |row| row.get(0),
            )?;
            if !has_preparer_title {
                migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN preparer_title TEXT NOT NULL DEFAULT '';")?;
            }
            let has_deleted_at: bool = migration.query_row(
                "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificates') WHERE name = 'deleted_at')",
                [], |row| row.get(0),
            )?;
            if !has_deleted_at {
                migration.execute_batch("ALTER TABLE certificates ADD COLUMN deleted_at TEXT;")?;
            }
            migration.commit()?;
            app.manage(Database(database));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_certificates, save_certificate, delete_certificate, load_defaults, save_defaults,
            list_doctors, save_doctor, delete_doctor, load_print_font, save_pdf, open_print_window, print_current_window
        ])
        .run(tauri::generate_context!())
        .expect("FormAlign failed to start");
}
