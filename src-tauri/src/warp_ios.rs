use std::{
    collections::HashMap,
    sync::{Arc, Mutex, Weak},
};

use reqwest::{Client, redirect::Policy};
use serde::Serialize;
use tauri::{AppHandle, State};
use tokio::sync::Mutex as AsyncMutex;

#[derive(Default)]
pub struct WarpManager {
    search_locks: Mutex<HashMap<String, Weak<AsyncMutex<()>>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WarpStatus {
    pub enabled: bool,
    pub starting: bool,
    pub connected: bool,
    pub message: String,
    pub last_log: String,
}

impl WarpManager {
    pub fn search_lock(&self, key: &str) -> Result<Arc<AsyncMutex<()>>, String> {
        let mut locks = self
            .search_locks
            .lock()
            .map_err(|_| "Search lock state failed.".to_string())?;
        locks.retain(|_, lock| lock.strong_count() > 0);
        if let Some(lock) = locks.get(key).and_then(Weak::upgrade) {
            return Ok(lock);
        }
        let lock = Arc::new(AsyncMutex::new(()));
        locks.insert(key.to_string(), Arc::downgrade(&lock));
        Ok(lock)
    }

    pub fn build_booru_client(&self) -> Result<Client, String> {
        Client::builder()
            .user_agent(concat!("MIRU/", env!("CARGO_PKG_VERSION"), " (personal booru aggregator)"))
            .connect_timeout(std::time::Duration::from_secs(8))
            .timeout(std::time::Duration::from_secs(20))
            .build()
            .map_err(|e| format!("Could not create booru HTTP client: {e}"))
    }

    pub fn build_yande_media_client(&self) -> Result<Client, String> {
        Client::builder()
            .user_agent(concat!("MIRU/", env!("CARGO_PKG_VERSION"), " (iOS image viewer)"))
            .connect_timeout(std::time::Duration::from_secs(8))
            .timeout(std::time::Duration::from_secs(20))
            .redirect(Policy::none())
            .build()
            .map_err(|e| format!("Could not create Yande media client: {e}"))
    }
}

fn unavailable_status() -> WarpStatus {
    WarpStatus {
        enabled: false,
        starting: false,
        connected: false,
        message: "Cloudflare WARP is unavailable on iOS.".into(),
        last_log: String::new(),
    }
}

#[tauri::command]
pub async fn warp_start(
    _app: AppHandle,
    _manager: State<'_, WarpManager>,
) -> Result<WarpStatus, String> {
    Err("Cloudflare WARP is unavailable on iOS.".into())
}

#[tauri::command]
pub async fn warp_stop(_manager: State<'_, WarpManager>) -> Result<WarpStatus, String> {
    Ok(unavailable_status())
}

#[tauri::command]
pub async fn warp_status(_manager: State<'_, WarpManager>) -> Result<WarpStatus, String> {
    Ok(unavailable_status())
}
