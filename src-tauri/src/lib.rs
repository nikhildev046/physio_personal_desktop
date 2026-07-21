// PhysioApp Desktop — Tauri entry. SQLite lives on-device; schema is created
// from the JS side (src/db/database.ts). Backup read/write use small commands
// so we can write to any user-chosen path returned by the dialog plugin.
use std::fs;

#[tauri::command]
fn write_file_bytes(path: String, contents: Vec<u8>) -> Result<(), String> {
    fs::write(&path, &contents).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_file_bytes(path: String) -> Result<Vec<u8>, String> {
    fs::read(&path).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_sql::Builder::new().build())
        .invoke_handler(tauri::generate_handler![write_file_bytes, read_file_bytes])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
