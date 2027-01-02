use std::{
    collections::HashMap,
    sync::{Arc, Mutex, Weak},
};

use reqwest::{Client, Proxy, redirect::Policy};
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

    fn routed_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
        timeout: std::time::Duration,
        no_redirects: bool,
    ) -> Result<Client, String> {
        let proxy_url = wireguard.proxy_url()?;
        let mut builder = Client::builder()
            .user_agent(concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (Android client)"
            ))
            .connect_timeout(std::time::Duration::from_secs(8))
            .timeout(timeout);
        if no_redirects {
            builder = builder.redirect(Policy::none());
        }
        let tunnel_active = proxy_url.is_some();
        if let Some(proxy_url) = proxy_url {
            let proxy = Proxy::all(proxy_url)
                .map_err(|e| format!("Could not configure WireGuard proxy: {e}"))?;
            builder = builder.no_proxy().proxy(proxy);
        }
        dns.apply(builder, tunnel_active)?
            .build()
            .map_err(|e| format!("Could not create routed HTTP client: {e}"))
    }

    pub fn build_booru_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
    ) -> Result<Client, String> {
        self.routed_client(wireguard, dns, std::time::Duration::from_secs(20), false)
    }

    pub fn build_media_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
    ) -> Result<Client, String> {
        self.routed_client(wireguard, dns, std::time::Duration::from_secs(20), true)
    }

    pub fn build_download_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
        timeout: std::time::Duration,
    ) -> Result<Client, String> {
        self.routed_client(wireguard, dns, timeout, false)
    }
}

fn unavailable_status() -> WarpStatus {
    WarpStatus {
        enabled: false,
        starting: false,
        connected: false,
        message: "Cloudflare WARP is unavailable on Android.".into(),
        last_log: String::new(),
    }
}

#[tauri::command]
pub async fn warp_start(
    _app: AppHandle,
    _manager: State<'_, WarpManager>,
) -> Result<WarpStatus, String> {
    Err("Cloudflare WARP is unavailable on Android.".into())
}

#[tauri::command]
pub async fn warp_stop(_manager: State<'_, WarpManager>) -> Result<WarpStatus, String> {
    Ok(unavailable_status())
}

#[tauri::command]
pub async fn warp_status(_manager: State<'_, WarpManager>) -> Result<WarpStatus, String> {
    Ok(unavailable_status())
}
