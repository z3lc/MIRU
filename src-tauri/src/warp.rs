use std::{
    collections::HashMap,
    fs,
    sync::{Arc, Mutex, Weak},
    time::{Duration, Instant},
};

use reqwest::{Client, Proxy, redirect::Policy};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_shell::{
    ShellExt,
    process::{CommandChild, CommandEvent},
};
use tokio::sync::Mutex as AsyncMutex;

const WARP_PROXY: &str = "socks5h://127.0.0.1:1819";
const WARP_TRACE_URL: &str = "https://www.cloudflare.com/cdn-cgi/trace";

const START_TIMEOUT: Duration = Duration::from_secs(150);

#[derive(Default)]
pub struct WarpManager {
    operation: AsyncMutex<()>,
    runtime: Arc<Mutex<WarpRuntime>>,
    booru_client: Mutex<Option<(String, Client)>>,
    search_locks: Mutex<HashMap<String, Weak<AsyncMutex<()>>>>,
}

#[derive(Default)]
struct WarpRuntime {
    child: Option<CommandChild>,
    enabled: bool,
    starting: bool,
    connected: bool,
    message: String,
    last_log: String,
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

        // Remove entries whose searches have completely finished.
        locks.retain(|_, lock| lock.strong_count() > 0);

        if let Some(lock) = locks.get(key).and_then(Weak::upgrade) {
            return Ok(lock);
        }

        let lock = Arc::new(AsyncMutex::new(()));
        locks.insert(key.to_string(), Arc::downgrade(&lock));

        Ok(lock)
    }
    fn snapshot(&self) -> Result<WarpStatus, String> {
        let runtime = self
            .runtime
            .lock()
            .map_err(|_| "WARP state lock failed.".to_string())?;

        Ok(WarpStatus {
            enabled: runtime.enabled,
            starting: runtime.starting,
            connected: runtime.connected,
            message: runtime.message.clone(),
            last_log: runtime.last_log.clone(),
        })
    }

    fn routing_mode(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
    ) -> Result<(String, Option<String>), String> {
        let (warp_enabled, warp_connected) = {
            let runtime = self
                .runtime
                .lock()
                .map_err(|_| "WARP state lock failed.".to_string())?;
            (runtime.enabled, runtime.connected)
        };
        let wireguard_proxy = wireguard.proxy_url()?;
        if warp_enabled && wireguard_proxy.is_some() {
            return Err("Cloudflare WARP and WireGuard cannot be active together. Disconnect one tunnel first.".into());
        }
        if warp_enabled && !warp_connected {
            return Err(
                "Cloudflare WARP is enabled but not connected. MIRU network requests are blocked."
                    .into(),
            );
        }
        if warp_enabled {
            Ok(("warp".into(), Some(WARP_PROXY.into())))
        } else if let Some(proxy) = wireguard_proxy {
            Ok(("wireguard".into(), Some(proxy)))
        } else {
            Ok(("direct".into(), None))
        }
    }

    fn routed_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
        timeout: Duration,
        no_redirects: bool,
    ) -> Result<Client, String> {
        let (_, proxy_url) = self.routing_mode(wireguard)?;
        let mut builder = Client::builder()
            .user_agent(concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (personal booru aggregator)"
            ))
            .connect_timeout(Duration::from_secs(8))
            .timeout(timeout);
        if no_redirects {
            builder = builder.redirect(Policy::none());
        }
        let tunnel_active = proxy_url.is_some();
        if let Some(proxy_url) = proxy_url {
            let proxy = Proxy::all(proxy_url)
                .map_err(|e| format!("Could not configure MIRU tunnel proxy: {e}"))?;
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
        let (mode, proxy_url) = self.routing_mode(wireguard)?;
        // WireGuard binds an ephemeral local port on every start, so the
        // actual proxy URL, not merely the tunnel name, keys this client cache.
        let cache_key = format!(
            "{}|{}",
            proxy_url.clone().unwrap_or_else(|| mode.clone()),
            dns.cache_key()?
        );
        if let Ok(cache) = self.booru_client.lock() {
            if let Some((cached_mode, client)) = &*cache {
                if *cached_mode == cache_key {
                    return Ok(client.clone());
                }
            }
        }
        let mut builder = Client::builder()
            .user_agent(concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (personal booru aggregator)"
            ))
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(20))
            .pool_idle_timeout(Duration::from_secs(90))
            .pool_max_idle_per_host(4);
        let tunnel_active = proxy_url.is_some();
        if let Some(proxy_url) = proxy_url {
            let proxy = Proxy::all(proxy_url)
                .map_err(|e| format!("Could not configure MIRU tunnel proxy: {e}"))?;
            builder = builder.no_proxy().proxy(proxy);
        }
        let client = dns
            .apply(builder, tunnel_active)?
            .build()
            .map_err(|e| format!("Could not create booru HTTP client: {e}"))?;
        if let Ok(mut cache) = self.booru_client.lock() {
            *cache = Some((cache_key, client.clone()));
        }
        Ok(client)
    }

    pub fn build_media_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
    ) -> Result<Client, String> {
        let (_, proxy_url) = self.routing_mode(wireguard)?;
        let mut builder = Client::builder()
            .user_agent(concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (desktop image viewer)"
            ))
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(20))
            .redirect(Policy::none());
        let tunnel_active = proxy_url.is_some();
        if let Some(proxy_url) = proxy_url {
            let proxy = Proxy::all(proxy_url)
                .map_err(|e| format!("Could not configure MIRU tunnel proxy: {e}"))?;
            builder = builder.no_proxy().proxy(proxy);
        }
        dns.apply(builder, tunnel_active)?
            .build()
            .map_err(|e| format!("Could not create media HTTP client: {e}"))
    }

    pub fn build_download_client(
        &self,
        wireguard: &crate::wireguard::WireGuardManager,
        dns: &crate::dns::DnsManager,
        timeout: Duration,
    ) -> Result<Client, String> {
        self.routed_client(wireguard, dns, timeout, false)
    }
}

// WARP helpers below this point are module-level functions.

fn make_warp_probe_client() -> Result<Client, String> {
    let proxy =
        Proxy::all(WARP_PROXY).map_err(|e| format!("Could not configure WARP proxy: {e}"))?;

    Client::builder()
        .no_proxy()
        .proxy(proxy)
        .user_agent(concat!(
            "MIRU/",
            env!("CARGO_PKG_VERSION"),
            " WARP connection check"
        ))
        .timeout(Duration::from_secs(6))
        .build()
        .map_err(|e| format!("Could not create WARP test client: {e}"))
}

async fn verify_warp(client: &Client) -> Result<bool, String> {
    let response = client
        .get(WARP_TRACE_URL)
        .send()
        .await
        .map_err(|e| format!("WARP proxy test failed: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "Cloudflare trace returned HTTP {}",
            response.status()
        ));
    }

    let body = response
        .text()
        .await
        .map_err(|e| format!("Could not read Cloudflare trace: {e}"))?;

    Ok(body.lines().any(|line| line.trim() == "warp=on"))
}

fn set_start_failure(manager: &WarpManager, message: String) {
    let child = {
        let Ok(mut runtime) = manager.runtime.lock() else {
            return;
        };

        runtime.enabled = true;
        runtime.starting = false;
        runtime.connected = false;
        runtime.message = message;
        runtime.child.take()
    };

    if let Some(child) = child {
        let _ = child.kill();
    }
}

async fn start_warp_inner(app: &AppHandle, manager: &WarpManager) -> Result<WarpStatus, String> {
    // Avoid starting a second Aether process if one is already verified.
    {
        let runtime = manager
            .runtime
            .lock()
            .map_err(|_| "WARP state lock failed.".to_string())?;

        if runtime.enabled && runtime.connected && runtime.child.is_some() {
            drop(runtime);
            return manager.snapshot();
        }
    }

    // Mark WARP as desired before doing any work.
    // Searches are blocked until a tunnel is verified.
    let old_child = {
        let mut runtime = manager
            .runtime
            .lock()
            .map_err(|_| "WARP state lock failed.".to_string())?;

        runtime.enabled = true;
        runtime.starting = true;
        runtime.connected = false;
        runtime.message = "Starting Cloudflare WARP...".to_string();
        runtime.last_log.clear();
        runtime.child.take()
    };

    if let Some(child) = old_child {
        let _ = child.kill();
    }

    // Keep WARP identity files in persistent application data.
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not find MIRU app data directory: {e}"))?;

    let warp_dir = app_data.join("warp");

    fs::create_dir_all(&warp_dir)
        .map_err(|e| format!("Could not create WARP data directory: {e}"))?;

    // Keep private identity material inaccessible to other local users.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        fs::set_permissions(&warp_dir, fs::Permissions::from_mode(0o700))
            .map_err(|e| format!("Could not secure WARP data directory: {e}"))?;
    }

    let base_config = warp_dir.join("aether.toml");
    let masque_config = warp_dir.join("aether-masque.toml");

    let args = vec![
        "--masque".to_string(),
        "--balanced".to_string(),
        "-4".to_string(),
        "--bind".to_string(),
        "127.0.0.1:1819".to_string(),
        "--config".to_string(),
        base_config.to_string_lossy().into_owned(),
        "--masque-config".to_string(),
        masque_config.to_string_lossy().into_owned(),
        "--log-level".to_string(),
        "info".to_string(),
    ];

    // The sidecar name is "aether", not "binaries/aether".
    let command = app
        .shell()
        .sidecar("aether")
        .map_err(|e| format!("Could not locate bundled Aether: {e}"))?
        .args(args)
        .current_dir(&warp_dir)
        .set_process_group(true)
        .kill_on_drop(true);

    let (mut events, child) = command
        .spawn()
        .map_err(|e| format!("Could not start Aether: {e}"))?;

    {
        let mut runtime = manager
            .runtime
            .lock()
            .map_err(|_| "WARP state lock failed.".to_string())?;

        runtime.child = Some(child);
    }

    // Drain Aether's output so its process cannot block on full pipes.
    // Track unexpected process exits without disabling the user's WARP setting.
    let event_runtime = Arc::clone(&manager.runtime);

    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                    let line = String::from_utf8_lossy(&line).trim().to_string();

                    if !line.is_empty() {
                        if let Ok(mut runtime) = event_runtime.lock() {
                            runtime.last_log = line;
                        }
                    }
                }

                CommandEvent::Error(error) => {
                    if let Ok(mut runtime) = event_runtime.lock() {
                        runtime.last_log = error;
                    }
                }

                CommandEvent::Terminated(payload) => {
                    if let Ok(mut runtime) = event_runtime.lock() {
                        runtime.child.take();
                        runtime.connected = false;
                        runtime.starting = false;

                        if runtime.enabled {
                            runtime.message = format!(
                                "Aether exited unexpectedly (code: {:?}). \
                                Searches remain blocked until WARP reconnects.",
                                payload.code
                            );
                        }
                    }

                    break;
                }

                _ => {}
            }
        }
    });

    let probe_client = make_warp_probe_client()?;
    let deadline = Instant::now() + START_TIMEOUT;

    loop {
        if let Ok(true) = verify_warp(&probe_client).await {
            let mut runtime = manager
                .runtime
                .lock()
                .map_err(|_| "WARP state lock failed.".to_string())?;

            runtime.enabled = true;
            runtime.starting = false;
            runtime.connected = true;
            runtime.message = "Connected to Cloudflare WARP.".to_string();

            return Ok(WarpStatus {
                enabled: runtime.enabled,
                starting: runtime.starting,
                connected: runtime.connected,
                message: runtime.message.clone(),
                last_log: runtime.last_log.clone(),
            });
        }

        let (process_alive, last_log) = {
            let runtime = manager
                .runtime
                .lock()
                .map_err(|_| "WARP state lock failed.".to_string())?;

            (runtime.child.is_some(), runtime.last_log.clone())
        };

        if !process_alive {
            return Err(format!(
                "Aether exited before establishing a verified WARP tunnel. {}",
                last_log
            ));
        }

        if Instant::now() >= deadline {
            return Err(format!(
                "WARP did not connect within {} seconds. {}",
                START_TIMEOUT.as_secs(),
                last_log
            ));
        }

        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

#[tauri::command]
pub async fn warp_start(
    app: AppHandle,
    manager: State<'_, WarpManager>,
) -> Result<WarpStatus, String> {
    let manager = manager.inner();
    let _operation = manager.operation.lock().await;
    if let Ok(mut cache) = manager.booru_client.lock() {
        *cache = None;
    }

    match start_warp_inner(&app, manager).await {
        Ok(status) => Ok(status),
        Err(error) => {
            set_start_failure(manager, error.clone());
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn warp_stop(manager: State<'_, WarpManager>) -> Result<WarpStatus, String> {
    let manager = manager.inner();
    let _operation = manager.operation.lock().await;

    let child = {
        let mut runtime = manager
            .runtime
            .lock()
            .map_err(|_| "WARP state lock failed.".to_string())?;

        runtime.enabled = false;
        runtime.starting = false;
        runtime.connected = false;
        runtime.message = "Disconnected.".to_string();

        runtime.child.take()
    };

    if let Some(child) = child {
        let _ = child.kill();
    }

    manager.snapshot()
}

#[tauri::command]
pub async fn warp_status(manager: State<'_, WarpManager>) -> Result<WarpStatus, String> {
    let manager = manager.inner();

    let should_probe = {
        let runtime = manager
            .runtime
            .lock()
            .map_err(|_| "WARP state lock failed.".to_string())?;

        runtime.enabled && runtime.child.is_some()
    };

    if should_probe {
        let result = match make_warp_probe_client() {
            Ok(client) => verify_warp(&client).await,
            Err(error) => Err(error),
        };

        if let Ok(mut runtime) = manager.runtime.lock() {
            match result {
                Ok(true) => {
                    runtime.connected = true;
                    runtime.starting = false;
                    runtime.message = "Connected to Cloudflare WARP.".to_string();
                }

                Ok(false) | Err(_) => {
                    if !runtime.starting {
                        runtime.connected = false;
                        runtime.message =
                            "WARP is not responding. Booru searches are blocked.".to_string();
                    }
                }
            }
        }
    }

    manager.snapshot()
}
