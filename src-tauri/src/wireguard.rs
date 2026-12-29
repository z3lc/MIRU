use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, ToSocketAddrs},
    sync::Mutex,
    thread::JoinHandle as ThreadJoinHandle,
    time::Duration,
};

use keyring::Entry;
use reqwest::{Client, Proxy};
use serde::Serialize;
use tauri::State;
use tokio::{net::TcpListener, task::JoinHandle};
use wgproxyrs::{
    config::{self, Config},
    proxy::{self, ProxyCtx},
    stack::{self, EngineConfig, EngineHandle, PeerTunnel},
    tunnel::{UdpTransport, WgTunnel},
};

const CONFIG_ENTRY: &str = "wireguard-config";
const ENABLED_ENTRY: &str = "wireguard-enabled";
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(45);

#[derive(Default)]
pub struct WireGuardManager {
    operation: tokio::sync::Mutex<()>,
    runtime: Mutex<Option<WireGuardRuntime>>,
}

struct WireGuardRuntime {
    engine: EngineHandle,
    proxy_task: JoinHandle<std::io::Result<()>>,
    engine_thread: ThreadJoinHandle<()>,
    proxy_address: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WireGuardStatus {
    pub configured: bool,
    pub enabled: bool,
    pub connected: bool,
    pub starting: bool,
    pub message: String,
    pub proxy_address: Option<String>,
    pub handshake_age_seconds: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WireGuardConfigInfo {
    pub peer_count: usize,
    pub endpoints: Vec<String>,
    pub dns_servers: Vec<String>,
    pub has_ipv4_default_route: bool,
    pub has_ipv6_default_route: bool,
}

fn enabled_entry() -> Result<Entry, String> {
    Entry::new("miru", ENABLED_ENTRY)
        .map_err(|e| format!("Secure WireGuard state is unavailable: {e}"))
}

fn is_enabled() -> bool {
    enabled_entry()
        .and_then(|entry| entry.get_password().map_err(|e| e.to_string()))
        .is_ok_and(|value| value == "true")
}

fn set_enabled(enabled: bool) -> Result<(), String> {
    enabled_entry()?
        .set_password(if enabled { "true" } else { "false" })
        .map_err(|e| format!("Could not save WireGuard state securely: {e}"))
}

fn config_entry() -> Result<Entry, String> {
    Entry::new("miru", CONFIG_ENTRY)
        .map_err(|e| format!("Secure WireGuard storage is unavailable: {e}"))
}

fn parse_config(text: &str) -> Result<Config, String> {
    if text.trim().is_empty() {
        return Err("WireGuard configuration is empty.".into());
    }
    if text.len() > 64 * 1024 {
        return Err("WireGuard configuration is too large (maximum 64 KiB).".into());
    }
    let config =
        Config::parse(text).map_err(|e| format!("Invalid WireGuard configuration: {e}"))?;
    if config.peers.is_empty() {
        return Err("WireGuard configuration has no [Peer] section.".into());
    }
    if config.peers.len() != 1 {
        return Err("MIRU currently supports one WireGuard peer per imported configuration. Export a single-server .conf file from your provider.".into());
    }
    if config.interface.addresses.is_empty() {
        return Err("WireGuard configuration has no interface Address.".into());
    }
    let info = config_info(&config);
    if !info.has_ipv4_default_route && !info.has_ipv6_default_route {
        return Err("This configuration has no default AllowedIPs route. MIRU requires a full-tunnel provider configuration.".into());
    }
    if config.interface.dns.is_empty() {
        return Err("This configuration has no DNS server. Add a DNS entry so MIRU can resolve destinations inside the tunnel without leaking DNS requests.".into());
    }
    for (index, peer) in config.peers.iter().enumerate() {
        if peer.allowed_ips.is_empty() {
            return Err(format!("WireGuard peer {} has no AllowedIPs.", index + 1));
        }
    }
    Ok(config)
}

fn config_info(config: &Config) -> WireGuardConfigInfo {
    let has_ipv4_default_route = config.peers.iter().any(|peer| {
        peer.allowed_ips
            .iter()
            .any(|cidr| cidr.addr == IpAddr::V4(Ipv4Addr::UNSPECIFIED) && cidr.prefix == 0)
    });
    let has_ipv6_default_route = config.peers.iter().any(|peer| {
        peer.allowed_ips
            .iter()
            .any(|cidr| cidr.addr == IpAddr::V6(Ipv6Addr::UNSPECIFIED) && cidr.prefix == 0)
    });
    WireGuardConfigInfo {
        peer_count: config.peers.len(),
        endpoints: config
            .peers
            .iter()
            .map(|peer| peer.endpoint.clone())
            .collect(),
        dns_servers: config
            .interface
            .dns
            .iter()
            .map(ToString::to_string)
            .collect(),
        has_ipv4_default_route,
        has_ipv6_default_route,
    }
}

impl WireGuardManager {
    fn status(&self) -> Result<WireGuardStatus, String> {
        let runtime = self
            .runtime
            .lock()
            .map_err(|_| "WireGuard state lock failed.".to_string())?;
        let Some(runtime) = runtime.as_ref() else {
            let configured = config_entry()
                .and_then(|entry| entry.get_password().map_err(|e| e.to_string()))
                .is_ok();
            let enabled = is_enabled();
            return Ok(WireGuardStatus {
                configured,
                enabled,
                connected: false,
                starting: false,
                message: if enabled {
                    "WireGuard is enabled but not connected. MIRU network requests are blocked."
                        .into()
                } else if configured {
                    "Configuration imported. WireGuard is disconnected.".into()
                } else {
                    "Import a WireGuard configuration to get started.".into()
                },
                proxy_address: None,
                handshake_age_seconds: None,
            });
        };
        let tunnel = runtime.engine.status();
        Ok(WireGuardStatus {
            configured: true,
            enabled: true,
            connected: runtime.engine.is_up(),
            starting: !runtime.engine.is_up(),
            message: if tunnel.up {
                "WireGuard tunnel connected.".into()
            } else {
                "Waiting for the WireGuard handshake.".into()
            },
            proxy_address: Some(runtime.proxy_address.clone()),
            handshake_age_seconds: tunnel.handshake_age.map(|age| age.as_secs()),
        })
    }

    async fn stop_inner(&self) -> Result<WireGuardStatus, String> {
        let runtime = self
            .runtime
            .lock()
            .map_err(|_| "WireGuard state lock failed.".to_string())?
            .take();
        if let Some(runtime) = runtime {
            runtime.engine.stop();
            runtime.proxy_task.abort();
            let _ = runtime.engine_thread.join();
        }
        self.status()
    }

    async fn start_inner(&self, text: &str) -> Result<WireGuardStatus, String> {
        let config = parse_config(text)?;
        {
            let guard = self
                .runtime
                .lock()
                .map_err(|_| "WireGuard state lock failed.".to_string())?;
            if guard.as_ref().is_some_and(|runtime| runtime.engine.is_up()) {
                drop(guard);
                return self.status();
            }
        }
        let _ = self.stop_inner().await?;

        let mut peers = Vec::with_capacity(config.peers.len());
        for peer in &config.peers {
            // Endpoint hostnames are resolved before the tunnel exists. All
            // destination DNS after startup is handled by the tunnel DNS socket.
            let endpoint = peer
                .endpoint
                .as_str()
                .to_socket_addrs()
                .map_err(|e| {
                    format!(
                        "Could not resolve WireGuard endpoint {}: {e}",
                        peer.endpoint
                    )
                })?
                .next()
                .ok_or_else(|| {
                    format!(
                        "WireGuard endpoint {} resolved to no addresses.",
                        peer.endpoint
                    )
                })?;
            let bind = match endpoint.ip() {
                IpAddr::V4(_) => SocketAddr::new(IpAddr::V4(Ipv4Addr::UNSPECIFIED), 0),
                IpAddr::V6(_) => SocketAddr::new(IpAddr::V6(Ipv6Addr::UNSPECIFIED), 0),
            };
            let transport = UdpTransport::new(bind, endpoint)
                .map_err(|e| format!("Could not open WireGuard UDP transport: {e}"))?;
            let tunnel = WgTunnel::new(
                config.interface.private_key,
                peer.public_key,
                peer.preshared_key,
                peer.persistent_keepalive,
                Box::new(transport),
            );
            peers.push(PeerTunnel {
                tunnel,
                allowed_ips: peer.allowed_ips.clone(),
                endpoint: peer.endpoint.clone(),
            });
        }

        let engine_config = EngineConfig {
            addresses: config.interface.addresses.clone(),
            dns_servers: config.interface.dns.clone(),
            mtu: config::resolve_mtu(None, config.interface.mtu) as usize,
        };
        let (engine, engine_thread) = stack::spawn_engine(peers, engine_config);
        let listener = match TcpListener::bind("127.0.0.1:0").await {
            Ok(listener) => listener,
            Err(error) => {
                engine.stop();
                let _ = engine_thread.join();
                return Err(format!(
                    "Could not start the local WireGuard proxy: {error}"
                ));
            }
        };
        let proxy_address = listener
            .local_addr()
            .map_err(|e| format!("Could not inspect the local WireGuard proxy: {e}"))?
            .to_string();
        let proxy_task = tokio::spawn(proxy::run_socks5_listener(
            listener,
            ProxyCtx::new(engine.clone()),
        ));

        let deadline = tokio::time::Instant::now() + HANDSHAKE_TIMEOUT;
        while tokio::time::Instant::now() < deadline {
            if engine.is_up() {
                let mut runtime = self
                    .runtime
                    .lock()
                    .map_err(|_| "WireGuard state lock failed.".to_string())?;
                *runtime = Some(WireGuardRuntime {
                    engine,
                    proxy_task,
                    engine_thread,
                    proxy_address,
                });
                drop(runtime);
                return self.status();
            }
            if proxy_task.is_finished() {
                engine.stop();
                proxy_task.abort();
                let _ = engine_thread.join();
                return Err("The local WireGuard proxy stopped unexpectedly.".into());
            }
            tokio::time::sleep(Duration::from_millis(250)).await;
        }

        engine.stop();
        proxy_task.abort();
        let _ = engine_thread.join();
        Err(format!(
            "WireGuard did not complete a handshake within {} seconds. Check the endpoint, keys, and UDP connectivity.",
            HANDSHAKE_TIMEOUT.as_secs()
        ))
    }

    async fn start_saved(&self) -> Result<WireGuardStatus, String> {
        set_enabled(true)?;
        let text = config_entry()?
            .get_password()
            .map_err(|e| format!("No saved WireGuard configuration is available: {e}"))?;
        self.start_inner(&text).await
    }
}

fn save_config(config_text: &str) -> Result<WireGuardConfigInfo, String> {
    let config = parse_config(config_text)?;
    let info = config_info(&config);
    let entry = config_entry()?;
    entry
        .set_password(config_text)
        .map_err(|e| format!("Could not save the WireGuard configuration securely: {e}"))?;
    let saved = entry
        .get_password()
        .map_err(|e| format!("Could not verify the saved WireGuard configuration: {e}"))?;
    if saved != config_text {
        return Err("WireGuard configuration verification failed.".into());
    }
    Ok(info)
}

#[tauri::command]
pub fn wireguard_import(config_text: String) -> Result<WireGuardConfigInfo, String> {
    save_config(&config_text)
}

#[tauri::command]
pub fn wireguard_import_file(path: String) -> Result<WireGuardConfigInfo, String> {
    // The iOS document picker can return a file:// URL rather than a raw
    // filesystem path. Convert it before using std::fs; treating the URL as
    // a PathBuf produces ENOENT even when the picker copied the file locally.
    let path = match url::Url::parse(&path) {
        Ok(url) if url.scheme() == "file" => url
            .to_file_path()
            .map_err(|_| "The selected configuration returned an invalid file URL.".to_string())?,
        Ok(_) => return Err("The selected configuration is not a local file.".into()),
        Err(_) => std::path::PathBuf::from(path),
    };
    let metadata = std::fs::metadata(&path)
        .map_err(|e| format!("Could not access the selected configuration: {e}"))?;
    if metadata.len() > 64 * 1024 {
        return Err("WireGuard configuration is too large (maximum 64 KiB).".into());
    }
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("Could not read the selected configuration: {e}"))?;
    save_config(&text)
}

#[tauri::command]
pub async fn wireguard_start(
    manager: State<'_, WireGuardManager>,
) -> Result<WireGuardStatus, String> {
    let manager = manager.inner();
    let _operation = manager.operation.lock().await;
    manager.start_saved().await
}

#[tauri::command]
pub async fn wireguard_stop(
    manager: State<'_, WireGuardManager>,
) -> Result<WireGuardStatus, String> {
    let manager = manager.inner();
    let _operation = manager.operation.lock().await;
    let _ = manager.stop_inner().await?;
    set_enabled(false)?;
    manager.status()
}

#[tauri::command]
pub async fn wireguard_test(manager: State<'_, WireGuardManager>) -> Result<String, String> {
    let proxy_url = manager
        .proxy_url()?
        .ok_or_else(|| "WireGuard is not enabled.".to_string())?;
    let proxy = Proxy::all(proxy_url)
        .map_err(|e| format!("Could not configure the WireGuard test proxy: {e}"))?;
    let client = Client::builder()
        .no_proxy()
        .proxy(proxy)
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .user_agent(concat!(
            "MIRU/",
            env!("CARGO_PKG_VERSION"),
            " WireGuard test"
        ))
        .build()
        .map_err(|e| format!("Could not create the WireGuard test client: {e}"))?;
    let response = client
        .get("https://api.ipify.org")
        .send()
        .await
        .map_err(|e| format!("WireGuard tunnel test failed: {e}"))?;
    if !response.status().is_success() {
        return Err(format!(
            "WireGuard IP check returned HTTP {}.",
            response.status()
        ));
    }
    let body = response
        .text()
        .await
        .map_err(|e| format!("Could not read the WireGuard IP check: {e}"))?;
    body.trim()
        .parse::<IpAddr>()
        .map(|ip| ip.to_string())
        .map_err(|_| "The IP check returned an unexpected response.".into())
}

#[tauri::command]
pub fn wireguard_status(manager: State<'_, WireGuardManager>) -> Result<WireGuardStatus, String> {
    manager.status()
}

impl WireGuardManager {
    pub fn proxy_url(&self) -> Result<Option<String>, String> {
        if !is_enabled() {
            return Ok(None);
        }
        let runtime = self
            .runtime
            .lock()
            .map_err(|_| "WireGuard state lock failed.".to_string())?;
        let Some(runtime) = runtime.as_ref() else {
            return Err(
                "WireGuard is enabled but disconnected. MIRU network requests are blocked.".into(),
            );
        };
        if !runtime.engine.is_up() {
            return Err(
                "WireGuard tunnel is not connected. MIRU network requests are blocked.".into(),
            );
        }
        Ok(Some(format!("socks5h://{}", runtime.proxy_address)))
    }
}

#[tauri::command]
pub async fn wireguard_clear(
    manager: State<'_, WireGuardManager>,
) -> Result<WireGuardStatus, String> {
    let manager = manager.inner();
    let _operation = manager.operation.lock().await;
    let _ = manager.stop_inner().await?;
    set_enabled(false)?;
    match config_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => manager.status(),
        Err(error) => Err(format!(
            "Could not remove the saved WireGuard configuration: {error}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

    fn sample_config(dns: &str, allowed_ips: &str) -> String {
        format!(
            "[Interface]\nPrivateKey = {KEY}\nAddress = 10.2.0.2/32\nDNS = {dns}\nMTU = 1420\n\n[Peer]\nPublicKey = {KEY}\nEndpoint = 198.51.100.10:51820\nAllowedIPs = {allowed_ips}\nPersistentKeepalive = 25\n"
        )
    }

    #[test]
    fn parses_standard_provider_config_without_exposing_keys() {
        let text = sample_config("10.2.0.1, 10.2.0.2", "0.0.0.0/0, ::/0");
        let config = parse_config(&text).unwrap();
        let info = config_info(&config);
        assert_eq!(info.peer_count, 1);
        assert_eq!(info.endpoints, vec!["198.51.100.10:51820"]);
        assert_eq!(info.dns_servers, vec!["10.2.0.1", "10.2.0.2"]);
        assert!(info.has_ipv4_default_route);
        assert!(info.has_ipv6_default_route);
        assert!(!format!("{info:?}").contains(KEY));
    }

    #[test]
    fn rejects_configs_without_tunnel_dns() {
        let text = sample_config("", "0.0.0.0/0");
        assert!(parse_config(&text).is_err());
    }

    #[test]
    fn rejects_peers_without_allowed_ips() {
        let text = sample_config("10.2.0.1", "");
        assert!(parse_config(&text).is_err());
    }
}
