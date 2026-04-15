mod task_bridge;

use std::fs;
use std::path::PathBuf;

fn companion_home() -> PathBuf {
    let mut p = dirs::home_dir().expect("home dir");
    p.push(".lobs-companion");
    p
}

#[tauri::command]
fn save_keys(keys: String) -> Result<(), String> {
    let home = companion_home();
    fs::create_dir_all(&home).map_err(|e| e.to_string())?;
    let mut path = home.clone();
    path.push("keys.json");
    fs::write(&path, keys).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o600);
        fs::set_permissions(&path, perms).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            save_keys,
            task_bridge::task_bridge_start,
            task_bridge::task_bridge_send,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
