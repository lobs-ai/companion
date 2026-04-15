mod task_bridge;

use std::fs;
use std::path::PathBuf;

fn companion_home() -> PathBuf {
    let mut p = dirs::home_dir().expect("home dir");
    p.push(".lobs-companion");
    p
}

fn keys_path() -> PathBuf {
    let mut p = companion_home();
    p.push("keys.json");
    p
}

fn config_path() -> PathBuf {
    let mut p = companion_home();
    p.push("config.json");
    p
}

#[tauri::command]
fn save_keys(keys: String) -> Result<(), String> {
    let home = companion_home();
    fs::create_dir_all(&home).map_err(|e| e.to_string())?;
    let path = keys_path();
    fs::write(&path, keys).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = fs::Permissions::from_mode(0o600);
        fs::set_permissions(&path, perms).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn load_keys() -> Result<String, String> {
    let path = keys_path();
    if !path.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_config(config: String) -> Result<(), String> {
    let home = companion_home();
    fs::create_dir_all(&home).map_err(|e| e.to_string())?;
    fs::write(config_path(), config).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn load_config() -> Result<String, String> {
    let path = config_path();
    if !path.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let expanded = if let Some(stripped) = path.strip_prefix("~") {
        let mut p = dirs::home_dir().ok_or_else(|| "no home dir".to_string())?;
        let rest = stripped.trim_start_matches('/');
        if !rest.is_empty() {
            p.push(rest);
        }
        p.to_string_lossy().to_string()
    } else {
        path.clone()
    };
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&expanded)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
        Err("reveal_path only supported on macOS".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            save_keys,
            load_keys,
            save_config,
            load_config,
            reveal_path,
            task_bridge::task_bridge_start,
            task_bridge::task_bridge_send,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
