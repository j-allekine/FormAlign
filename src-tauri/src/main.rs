#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::{Path, PathBuf}, time::{Duration, SystemTime, UNIX_EPOCH}};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

type Values = BTreeMap<String, String>;
type CommandResult<T> = Result<T, String>;
const DATABASE_SCHEMA_VERSION: i64 = 1;
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

struct Database(PathBuf);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Certificate {
    id: i64,
    values: Values,
    updated_at: String,
}

fn connect(path: &Path) -> rusqlite::Result<Connection> {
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

fn valid_iso_date(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-'
        || !bytes.iter().enumerate().all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return false;
    }
    let Ok(year) = value[0..4].parse::<u32>() else { return false; };
    let Ok(month) = value[5..7].parse::<u32>() else { return false; };
    let Ok(day) = value[8..10].parse::<u32>() else { return false; };
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    year > 0 && day > 0 && day <= days
}

fn validate_certificate_values(values: &Values, template_version: &str) -> CommandResult<()> {
    if template_version != "death-certificate-front-v1"
        || values.len() > 96
        || values.values().any(|value| value.chars().count() > 1000)
    {
        return Err("Invalid certificate data.".into());
    }
    for (key, value) in values {
        if (key == "birth_date" || key.starts_with("date_"))
            && !value.trim().is_empty()
            && !valid_iso_date(value.trim())
        {
            return Err("Dates must use a real calendar date.".into());
        }
    }
    if let Some(time) = values.get("time_death_time").filter(|value| !value.trim().is_empty()) {
        let bytes = time.as_bytes();
        if bytes.len() != 5 || bytes[2] != b':'
            || !bytes.iter().enumerate().all(|(index, byte)| index == 2 || byte.is_ascii_digit())
            || time[0..2].parse::<u32>().map_or(true, |hour| hour > 23)
            || time[3..5].parse::<u32>().map_or(true, |minute| minute > 59)
        {
            return Err("Time of death must be a valid time.".into());
        }
    }
    if values.get("age_band").is_some_and(|band| !["auto", "years", "months", "hours", "recorded"].contains(&band.as_str())) {
        return Err("Choose a valid age entry method.".into());
    }
    let ranges = [
        ("age_years", 999), ("age_months", 11), ("age_days", 31),
        ("age_hours", 23), ("age_minutes_seconds", 59),
    ];
    for (key, maximum) in ranges {
        if let Some(value) = values.get(key).filter(|value| !value.trim().is_empty()) {
            if !value.bytes().all(|byte| byte.is_ascii_digit())
                || value.parse::<u32>().map_or(true, |number| number > maximum)
            {
                return Err("Age values must be whole numbers within their allowed ranges.".into());
            }
        }
    }
    if values.get("age_subhour_unit").is_some_and(|unit| !unit.is_empty() && unit != "M" && unit != "S") {
        return Err("Age sub-hour unit must be minutes or seconds.".into());
    }
    if let (Some(birth), Some(death)) = (values.get("birth_date"), values.get("date_death_date")) {
        if valid_iso_date(birth) && valid_iso_date(death) && birth > death {
            return Err("Date of birth cannot be after date of death.".into());
        }
    }
    Ok(())
}

fn database_schema_version(path: &Path) -> rusqlite::Result<i64> {
    let connection = connect(path)?;
    connection.pragma_query_value(None, "user_version", |row| row.get(0))
}

fn create_database_backup(path: &Path, backup_directory: &Path) -> Result<PathBuf, Box<dyn std::error::Error>> {
    fs::create_dir_all(backup_directory)?;
    let timestamp = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis();
    let file_stem = format!("records-before-{APP_VERSION}-{timestamp}");
    let temporary_path = backup_directory.join(format!("{file_stem}.tmp.sqlite3"));
    let backup_path = backup_directory.join(format!("{file_stem}.sqlite3"));

    let source = connect(path)?;
    let mut destination = Connection::open(&temporary_path)?;
    {
        let backup = rusqlite::backup::Backup::new(&source, &mut destination)?;
        backup.run_to_completion(128, Duration::from_millis(10), None)?;
    }
    let integrity: String = destination.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
    drop(destination);
    drop(source);
    if integrity != "ok" {
        let _ = fs::remove_file(&temporary_path);
        return Err(format!("The database backup did not pass its integrity check: {integrity}").into());
    }
    fs::rename(&temporary_path, &backup_path)?;
    Ok(backup_path)
}

fn prepare_database_for_app_version(directory: &Path, path: &Path) -> Result<(), Box<dyn std::error::Error>> {
    let has_existing_database = path.is_file() && fs::metadata(path)?.len() > 0;
    let previous_app_version = fs::read_to_string(directory.join("last_successful_app_version"))
        .unwrap_or_default();
    let schema_version = if has_existing_database { database_schema_version(path)? } else { 0 };
    if schema_version > DATABASE_SCHEMA_VERSION {
        return Err(format!(
            "This database was created by a newer FormAlign version (schema {schema_version}). Update FormAlign before opening it."
        ).into());
    }
    let needs_backup = has_existing_database
        && (previous_app_version.trim() != APP_VERSION || schema_version < DATABASE_SCHEMA_VERSION);
    if needs_backup {
        create_database_backup(path, &directory.join("backups"))?;
    }

    initialize_database(path)?;
    fs::write(directory.join("last_successful_app_version"), APP_VERSION)?;
    Ok(())
}

fn initialize_database(path: &Path) -> rusqlite::Result<()> {
    let mut connection = connect(path)?;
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
            preparer_title TEXT NOT NULL DEFAULT '',
            registrar_name TEXT NOT NULL DEFAULT '',
            registrar_title TEXT NOT NULL DEFAULT '',
            attendant_name TEXT NOT NULL DEFAULT '',
            attendant_address TEXT NOT NULL DEFAULT '',
            certifier_title TEXT NOT NULL DEFAULT 'Attending Physician'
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
        [], |row| row.get(0),
    )?;
    if !has_preparer_title {
        migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN preparer_title TEXT NOT NULL DEFAULT '';")?;
    }
    let has_registrar_name: bool = migration.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificate_defaults') WHERE name = 'registrar_name')",
        [], |row| row.get(0),
    )?;
    if !has_registrar_name {
        migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN registrar_name TEXT NOT NULL DEFAULT '';")?;
    }
    let has_registrar_title: bool = migration.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificate_defaults') WHERE name = 'registrar_title')",
        [], |row| row.get(0),
    )?;
    if !has_registrar_title {
        migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN registrar_title TEXT NOT NULL DEFAULT '';")?;
    }
    let has_certifier_title: bool = migration.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificate_defaults') WHERE name = 'certifier_title')",
        [], |row| row.get(0),
    )?;
    if !has_certifier_title {
        migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN certifier_title TEXT NOT NULL DEFAULT 'Attending Physician';")?;
    }
    let has_attendant_name: bool = migration.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificate_defaults') WHERE name = 'attendant_name')",
        [], |row| row.get(0),
    )?;
    if !has_attendant_name {
        migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN attendant_name TEXT NOT NULL DEFAULT '';")?;
    }
    let has_attendant_address: bool = migration.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificate_defaults') WHERE name = 'attendant_address')",
        [], |row| row.get(0),
    )?;
    if !has_attendant_address {
        migration.execute_batch("ALTER TABLE certificate_defaults ADD COLUMN attendant_address TEXT NOT NULL DEFAULT '';")?;
    }
    let has_deleted_at: bool = migration.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('certificates') WHERE name = 'deleted_at')",
        [], |row| row.get(0),
    )?;
    if !has_deleted_at {
        migration.execute_batch("ALTER TABLE certificates ADD COLUMN deleted_at TEXT;")?;
    }
    migration.pragma_update(None, "user_version", DATABASE_SCHEMA_VERSION)?;
    migration.commit()
}

fn persist_certificate(
    connection: &mut Connection,
    id: Option<i64>,
    values: Values,
    template_version: String,
) -> CommandResult<Certificate> {
    validate_certificate_values(&values, &template_version)?;
    let json = serde_json::to_string(&values).map_err(|error| error.to_string())?;
    let transaction = connection.transaction().map_err(|error| error.to_string())?;
    let record_id = match id {
        Some(record_id) => {
            let updated = transaction.execute(
                "UPDATE certificates SET record_json = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                 WHERE id = ?2 AND template_version = ?3 AND deleted_at IS NULL",
                params![json, record_id, template_version],
            ).map_err(|error| error.to_string())?;
            if updated == 0 { return Err("The saved certificate could not be found.".into()); }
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
        [record_id], read_certificate,
    ).optional().map_err(|error| error.to_string())?
        .ok_or_else(|| "The saved certificate could not be found.".to_owned())?;
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(record)
}

fn soft_delete_certificate(connection: &Connection, id: i64) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE certificates SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?1 AND deleted_at IS NULL",
        [id],
    )?;
    Ok(())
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
    let mut connection = connect(&database.0).map_err(|error| error.to_string())?;
    persist_certificate(&mut connection, id, values, template_version)
}


#[tauri::command]
fn delete_certificate(id: i64, database: State<'_, Database>) -> CommandResult<()> {
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    soft_delete_certificate(&connection, id).map_err(|error| error.to_string())
}

#[derive(Deserialize, Serialize)]
struct CertificateDefaults {
    province: String,
    city_municipality: String,
    death_place: String,
    preparer_name: String,
    preparer_title: String,
    registrar_name: String,
    registrar_title: String,
    attendant_name: String,
    attendant_address: String,
    certifier_title: String,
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
        "SELECT province, city_municipality, death_place, preparer_name, preparer_title, registrar_name, registrar_title, attendant_name, attendant_address, certifier_title FROM certificate_defaults WHERE id = 1",
        [],
        |row| Ok(CertificateDefaults {
            province: row.get(0)?,
            city_municipality: row.get(1)?,
            death_place: row.get(2)?,
            preparer_name: row.get(3)?,
            preparer_title: row.get(4)?,
            registrar_name: row.get(5)?,
            registrar_title: row.get(6)?,
            attendant_name: row.get(7)?,
            attendant_address: row.get(8)?,
            certifier_title: row.get(9)?,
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
        registrar_name: defaults.registrar_name.trim().to_owned(),
        registrar_title: defaults.registrar_title.trim().to_owned(),
        attendant_name: defaults.attendant_name.trim().to_owned(),
        attendant_address: defaults.attendant_address.trim().to_owned(),
        certifier_title: defaults.certifier_title.trim().to_owned(),
    };
    let values = [&defaults.province, &defaults.city_municipality, &defaults.death_place, &defaults.preparer_name, &defaults.preparer_title, &defaults.registrar_name, &defaults.registrar_title, &defaults.attendant_name, &defaults.attendant_address, &defaults.certifier_title];
    if values.iter().any(|value| value.chars().count() > 1000) {
        return Err("A certificate default is too long.".into());
    }
    let connection = connect(&database.0).map_err(|error| error.to_string())?;
    connection.execute(
        "UPDATE certificate_defaults SET province = ?1, city_municipality = ?2,
            death_place = ?3, preparer_name = ?4, preparer_title = ?5,
            registrar_name = ?6, registrar_title = ?7,
            attendant_name = ?8, attendant_address = ?9, certifier_title = ?10 WHERE id = 1",
        params![defaults.province, defaults.city_municipality, defaults.death_place, defaults.preparer_name, defaults.preparer_title, defaults.registrar_name, defaults.registrar_title, defaults.attendant_name, defaults.attendant_address, defaults.certifier_title],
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
            if let Err(error) = prepare_database_for_app_version(&directory, &database) {
                let _ = app.dialog()
                    .message(format!(
                        "FormAlign could not safely prepare its database, so it has not opened. Your existing database was left in place.\n\n{error}"
                    ))
                    .title("FormAlign could not start")
                    .blocking_show();
                return Err(error.into());
            }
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temporary_database() -> PathBuf {
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        std::env::temp_dir().join(format!("formalign-test-{}-{nonce}.sqlite3", std::process::id()))
    }

    #[test]
    fn date_and_time_validation_rejects_impossible_values() {
        assert!(valid_iso_date("2000-02-29"));
        assert!(valid_iso_date("2024-04-30"));
        assert!(!valid_iso_date("1900-02-29"));
        assert!(!valid_iso_date("2026-04-31"));
        assert!(!valid_iso_date("0000-01-01"));

        let values = BTreeMap::from([
            ("date_death_date".to_owned(), "2026-02-30".to_owned()),
            ("time_death_time".to_owned(), "24:00".to_owned()),
        ]);
        assert!(validate_certificate_values(&values, "death-certificate-front-v1").is_err());
        let values = BTreeMap::from([
            ("birth_date".to_owned(), "2026-12-17".to_owned()),
            ("date_death_date".to_owned(), "2026-12-16".to_owned()),
        ]);
        assert!(validate_certificate_values(&values, "death-certificate-front-v1").is_err());
        let values = BTreeMap::from([("age_band".to_owned(), "unknown".to_owned())]);
        assert!(validate_certificate_values(&values, "death-certificate-front-v1").is_err());
    }

    #[test]
    fn upgrade_migrations_preserve_existing_records_and_defaults() {
        let path = temporary_database();
        {
            let connection = Connection::open(&path).unwrap();
            connection.execute_batch(
                "CREATE TABLE certificates (
                    id INTEGER PRIMARY KEY, template_version TEXT NOT NULL, record_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT '2026-01-01T00:00:00.000Z'
                );
                INSERT INTO certificates (id, template_version, record_json) VALUES (7, 'death-certificate-front-v1', '{\"first_name\":\"Saved\"}');
                CREATE TABLE certificate_defaults (
                    id INTEGER PRIMARY KEY CHECK (id = 1), province TEXT NOT NULL DEFAULT '',
                    city_municipality TEXT NOT NULL DEFAULT '', death_place TEXT NOT NULL DEFAULT '',
                    preparer_name TEXT NOT NULL DEFAULT ''
                );
                INSERT INTO certificate_defaults (id, province, city_municipality) VALUES (1, 'Existing Province', 'Existing City');
                CREATE TABLE doctors (id INTEGER PRIMARY KEY, name TEXT NOT NULL, title TEXT NOT NULL);
                INSERT INTO doctors (id, name, title) VALUES (3, 'Existing Doctor', '');"
            ).unwrap();
        }

        initialize_database(&path).unwrap();
        initialize_database(&path).unwrap();
        let connection = Connection::open(&path).unwrap();
        let record: (String, Option<String>) = connection.query_row(
            "SELECT record_json, deleted_at FROM certificates WHERE id = 7", [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        ).unwrap();
        assert_eq!(record, ("{\"first_name\":\"Saved\"}".into(), None));
        let defaults: (String, String, String, String) = connection.query_row(
            "SELECT province, city_municipality, preparer_title, certifier_title FROM certificate_defaults WHERE id = 1",
            [], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        ).unwrap();
        assert_eq!(defaults, ("Existing Province".into(), "Existing City".into(), "".into(), "Attending Physician".into()));
        let doctor: String = connection.query_row("SELECT name FROM doctors WHERE id = 3", [], |row| row.get(0)).unwrap();
        assert_eq!(doctor, "Existing Doctor");
        drop(connection);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn certificate_save_update_and_soft_delete_round_trip() {
        let path = temporary_database();
        initialize_database(&path).unwrap();
        let mut connection = Connection::open(&path).unwrap();
        let invalid = BTreeMap::from([("date_death_date".to_owned(), "2026-02-30".to_owned())]);
        assert!(persist_certificate(&mut connection, None, invalid, "death-certificate-front-v1".into()).is_err());

        let initial = BTreeMap::from([
            ("first_name".to_owned(), "Alex".to_owned()),
            ("date_death_date".to_owned(), "2024-02-29".to_owned()),
        ]);
        let saved = persist_certificate(&mut connection, None, initial, "death-certificate-front-v1".into()).unwrap();
        let updated_values = BTreeMap::from([("first_name".to_owned(), "Alex Updated".to_owned())]);
        let updated = persist_certificate(&mut connection, Some(saved.id), updated_values, "death-certificate-front-v1".into()).unwrap();
        assert_eq!(updated.id, saved.id);
        assert_eq!(updated.values.get("first_name").map(String::as_str), Some("Alex Updated"));

        soft_delete_certificate(&connection, saved.id).unwrap();
        let active_count: i64 = connection.query_row("SELECT COUNT(*) FROM certificates WHERE deleted_at IS NULL", [], |row| row.get(0)).unwrap();
        let retained_count: i64 = connection.query_row("SELECT COUNT(*) FROM certificates WHERE deleted_at IS NOT NULL", [], |row| row.get(0)).unwrap();
        assert_eq!(active_count, 0);
        assert_eq!(retained_count, 1);
        drop(connection);
        fs::remove_file(path).unwrap();
    }
}

