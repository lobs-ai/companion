// Task bridge — spawns the Node task daemon, maintains a Unix-socket
// connection, forwards messages bidirectionally between the frontend and the
// daemon. Each runtime→frontend message is emitted as a Tauri event named
// `task:<type>`; each frontend→runtime call is a Tauri command that writes
// a JSON line to the socket.

use once_cell::sync::OnceCell;
use serde_json::Value;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixStream;
use tokio::process::{Child, Command};
use tokio::sync::{mpsc, Mutex};
use tokio::time::sleep;

fn socket_path() -> PathBuf {
    let mut p = dirs::home_dir().expect("home dir");
    p.push(".lobs-companion");
    p.push("run");
    p.push("task.sock");
    p
}

fn runtime_entry() -> Option<PathBuf> {
    // Prefer the built runtime; fall back to the dev path.
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        let mut p = cwd.clone();
        p.push("../packages/app-runtime/dist/index.js");
        candidates.push(p);
        let mut p2 = cwd.clone();
        p2.push("packages/app-runtime/dist/index.js");
        candidates.push(p2);
    }
    if let Some(home) = dirs::home_dir() {
        let mut p = home.clone();
        p.push("other/lobs/companion/packages/app-runtime/dist/index.js");
        candidates.push(p);
    }
    candidates.into_iter().find(|p| p.exists())
}

pub struct TaskBridge {
    child: Mutex<Option<Child>>,
    writer: Mutex<Option<mpsc::Sender<String>>>,
}

pub static BRIDGE: OnceCell<TaskBridge> = OnceCell::new();

impl TaskBridge {
    pub fn new() -> Self {
        Self {
            child: Mutex::new(None),
            writer: Mutex::new(None),
        }
    }

    pub async fn start(&self, app: AppHandle) -> Result<(), String> {
        let entry = runtime_entry().ok_or_else(|| {
            "Could not find app-runtime/dist/index.js. Run `npm run build` in packages/app-runtime.".to_string()
        })?;

        let socket = socket_path();
        if socket.exists() {
            let _ = std::fs::remove_file(&socket);
        }

        let mut cmd = Command::new("node");
        cmd.arg(&entry)
            .arg("--task-daemon")
            .stdout(Stdio::inherit())
            .stderr(Stdio::inherit())
            .kill_on_drop(true);

        let child = cmd
            .spawn()
            .map_err(|e| format!("failed to spawn runtime: {e}"))?;
        *self.child.lock().await = Some(child);

        // Wait for the socket to appear.
        let mut attempts = 0;
        loop {
            if socket.exists() {
                break;
            }
            attempts += 1;
            if attempts > 100 {
                return Err("task-daemon did not open socket within 10s".into());
            }
            sleep(Duration::from_millis(100)).await;
        }

        let stream = UnixStream::connect(&socket)
            .await
            .map_err(|e| format!("connect failed: {e}"))?;
        let (reader, mut writer) = stream.into_split();

        let (tx, mut rx) = mpsc::channel::<String>(64);
        *self.writer.lock().await = Some(tx);

        // Writer task
        tokio::spawn(async move {
            while let Some(line) = rx.recv().await {
                if writer.write_all(line.as_bytes()).await.is_err() {
                    break;
                }
                if writer.write_all(b"\n").await.is_err() {
                    break;
                }
            }
        });

        // Reader task — each line is a runtime→frontend message. Emit on
        // `task:<type>`.
        let app2 = app.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(reader).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                match serde_json::from_str::<Value>(&line) {
                    Ok(v) => {
                        if let Some(t) = v.get("type").and_then(|x| x.as_str()) {
                            let event = format!("task:{}", t);
                            let _ = app2.emit(&event, v.get("params").cloned().unwrap_or(Value::Null));
                        }
                    }
                    Err(err) => {
                        eprintln!("[task-bridge] parse error: {err}");
                    }
                }
            }
            let _ = app2.emit("task:runtime_closed", Value::Null);
        });

        // Kick off an initial hydrate.
        self.send_json(serde_json::json!({"type": "hydrate", "params": {}})).await.ok();

        Ok(())
    }

    pub async fn send_json(&self, v: Value) -> Result<(), String> {
        let guard = self.writer.lock().await;
        let tx = guard.as_ref().ok_or_else(|| "bridge not started".to_string())?;
        let line = serde_json::to_string(&v).map_err(|e| e.to_string())?;
        tx.send(line)
            .await
            .map_err(|e| format!("send failed: {e}"))?;
        Ok(())
    }
}

// Tauri commands

#[tauri::command]
pub async fn task_bridge_send(msg: Value) -> Result<(), String> {
    BRIDGE
        .get()
        .ok_or_else(|| "bridge not initialized".to_string())?
        .send_json(msg)
        .await
}

#[tauri::command]
pub async fn task_bridge_start(app: AppHandle) -> Result<(), String> {
    let bridge = BRIDGE.get_or_init(TaskBridge::new);
    bridge.start(app).await
}
