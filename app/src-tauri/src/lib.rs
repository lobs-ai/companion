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

#[derive(serde::Deserialize)]
struct ListModelsArgs {
    provider: String,
    api_key: Option<String>,
    base_url: Option<String>,
}

#[derive(serde::Serialize)]
struct ModelInfo {
    id: String,
    label: Option<String>,
}

#[tauri::command]
async fn list_provider_models(args: ListModelsArgs) -> Result<Vec<ModelInfo>, String> {
    let key = args.api_key.unwrap_or_default();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    let (url, auth) = match args.provider.as_str() {
        "anthropic" => (
            "https://api.anthropic.com/v1/models".to_string(),
            AuthStyle::Anthropic(key.clone()),
        ),
        "openai" => (
            "https://api.openai.com/v1/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        "openrouter" => (
            "https://openrouter.ai/api/v1/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        "lmstudio" => {
            let base = args
                .base_url
                .clone()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "http://localhost:1234/v1".to_string());
            (format!("{}/models", base.trim_end_matches('/')), AuthStyle::None)
        }
        "openai-compatible" => {
            let base = args
                .base_url
                .clone()
                .ok_or_else(|| "base_url required for openai-compatible".to_string())?;
            (
                format!("{}/models", base.trim_end_matches('/')),
                if key.is_empty() { AuthStyle::None } else { AuthStyle::Bearer(key.clone()) },
            )
        }
        "kimi" => (
            "https://api.moonshot.cn/v1/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        "minimax" => (
            "https://api.minimaxi.chat/v1/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        "z-ai" => (
            "https://open.bigmodel.cn/api/paas/v4/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        "opencode-zen" => (
            "https://opencode.ai/zen/v1/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        "opencode-go" => (
            "https://opencode.ai/zen/go/v1/models".to_string(),
            AuthStyle::Bearer(key.clone()),
        ),
        other => return Err(format!("model discovery not supported for '{}'", other)),
    };

    let mut req = client.get(&url);
    match auth {
        AuthStyle::Bearer(k) => {
            if k.is_empty() {
                return Err("API key missing".into());
            }
            req = req.bearer_auth(k);
        }
        AuthStyle::Anthropic(k) => {
            if k.is_empty() {
                return Err("API key missing".into());
            }
            req = req
                .header("x-api-key", k)
                .header("anthropic-version", "2023-06-01");
        }
        AuthStyle::None => {}
    }

    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let msg = body
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
            .unwrap_or("request failed");
        return Err(format!("{}: {}", status, msg));
    }

    // Normalize: most providers return { data: [{id, ...}] }; Anthropic returns
    // { data: [{id, display_name, ...}] } too. A few return a bare array.
    let items: Vec<serde_json::Value> = match body.get("data") {
        Some(serde_json::Value::Array(arr)) => arr.clone(),
        _ => match body.as_array() {
            Some(arr) => arr.clone(),
            None => return Err("unexpected response shape".into()),
        },
    };

    let mut out: Vec<ModelInfo> = items
        .into_iter()
        .filter_map(|v| {
            let id = v.get("id").and_then(|x| x.as_str()).map(String::from)?;
            let label = v
                .get("display_name")
                .or_else(|| v.get("name"))
                .and_then(|x| x.as_str())
                .map(String::from);
            Some(ModelInfo { id, label })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

enum AuthStyle {
    Bearer(String),
    Anthropic(String),
    None,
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
            list_provider_models,
            task_bridge::task_bridge_start,
            task_bridge::task_bridge_send,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
