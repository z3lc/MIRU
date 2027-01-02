use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use futures_util::future::join;
use reqwest::{
    Client, ClientBuilder,
    dns::{Addrs, Name, Resolve, Resolving},
    header::ACCEPT,
    redirect::Policy,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    error::Error,
    io,
    net::{IpAddr, SocketAddr},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU16, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::State;
use url::Url;

const DOH_ACCEPT: &str = "application/dns-message";
static QUERY_ID: AtomicU16 = AtomicU16::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsConfig {
    pub provider: String,
    #[serde(default)]
    pub custom_endpoint: String,
}
impl Default for DnsConfig {
    fn default() -> Self {
        Self {
            provider: "system".into(),
            custom_endpoint: String::new(),
        }
    }
}

#[derive(Default)]
pub struct DnsManager {
    config: Mutex<DnsConfig>,
    resolver: Mutex<Option<Arc<DohResolver>>>,
}

impl DnsManager {
    pub fn set_config(&self, mut config: DnsConfig) -> Result<(), String> {
        let endpoint: Option<(String, Option<Vec<String>>)> = match config.provider.as_str() {
            "system" => None,
            "cloudflare" => Some((
                "https://cloudflare-dns.com/dns-query".into(),
                Some(vec![
                    "1.1.1.1".into(),
                    "1.0.0.1".into(),
                    "2606:4700:4700::1111".into(),
                    "2606:4700:4700::1001".into(),
                ]),
            )),
            "quad9" => Some((
                "https://dns.quad9.net/dns-query".into(),
                Some(vec![
                    "9.9.9.9".into(),
                    "149.112.112.112".into(),
                    "2620:fe::fe".into(),
                    "2620:fe::9".into(),
                ]),
            )),
            "adguard" => Some((
                "https://dns.adguard-dns.com/dns-query".into(),
                Some(vec![
                    "94.140.14.14".into(),
                    "94.140.15.15".into(),
                    "2a10:50c0::ad1:ff".into(),
                    "2a10:50c0::ad2:ff".into(),
                ]),
            )),
            "uncensored" => Some((
                "https://anycast.uncensoreddns.org/dns-query".into(),
                Some(vec!["91.239.100.100".into(), "2001:67c:28a4::".into()]),
            )),
            "custom" => match Url::parse(config.custom_endpoint.trim()) {
                Ok(url)
                    if url.scheme() == "https"
                        && url.host_str().is_some()
                        && url.username().is_empty()
                        && url.password().is_none()
                        && url.fragment().is_none() =>
                {
                    Some((url.to_string(), None))
                }
                _ => {
                    config.provider = "system".into();
                    None
                }
            },
            _ => {
                config.provider = "system".into();
                None
            }
        };
        let mut resolver_slot = self
            .resolver
            .lock()
            .map_err(|_| "DNS resolver state lock failed.".to_string())?;
        *resolver_slot = None;
        if let Some((endpoint, bootstrap)) = endpoint {
            let parsed = Url::parse(&endpoint)
                .map_err(|error| format!("Invalid DNS-over-HTTPS endpoint: {error}"))?;
            let resolver = DohResolver::new(parsed, bootstrap.as_deref())?;
            *resolver_slot = Some(Arc::new(resolver));
        }
        *self
            .config
            .lock()
            .map_err(|_| "DNS settings lock failed.".to_string())? = config;
        Ok(())
    }

    pub fn cache_key(&self) -> Result<String, String> {
        let config = self
            .config
            .lock()
            .map_err(|_| "DNS settings lock failed.".to_string())?;
        Ok(format!("{}|{}", config.provider, config.custom_endpoint))
    }

    pub fn apply(
        &self,
        builder: ClientBuilder,
        tunnel_active: bool,
    ) -> Result<ClientBuilder, String> {
        if tunnel_active {
            return Ok(builder);
        }
        let resolver = self
            .resolver
            .lock()
            .map_err(|_| "DNS resolver state lock failed.".to_string())?
            .as_ref()
            .map(Arc::clone);
        Ok(match resolver {
            Some(resolver) => builder.dns_resolver(resolver),
            None => builder,
        })
    }
}

#[derive(Clone)]
struct DohResolver {
    endpoint: Url,
    client: Client,
    cache: Arc<Mutex<HashMap<String, (Vec<IpAddr>, Instant)>>>,
}
impl DohResolver {
    fn new(endpoint: Url, bootstrap: Option<&[String]>) -> Result<Self, String> {
        let mut builder = Client::builder()
            .no_proxy()
            .user_agent(concat!("MIRU/", env!("CARGO_PKG_VERSION"), " DNS resolver"))
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(8))
            .redirect(Policy::none());
        if let (Some(host), Some(addresses)) = (endpoint.host_str(), bootstrap) {
            let sockets: Vec<SocketAddr> = addresses
                .iter()
                .filter_map(|address| address.parse::<IpAddr>().ok())
                .map(|address| SocketAddr::new(address, 443))
                .collect();
            if !sockets.is_empty() {
                builder = builder.resolve_to_addrs(host, &sockets);
            }
        }
        let client = builder
            .build()
            .map_err(|error| format!("Could not create DoH client: {error}"))?;
        Ok(Self {
            endpoint,
            client,
            cache: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    async fn resolve_host(&self, host: &str) -> Result<Vec<IpAddr>, String> {
        let local_name = !host.contains('.')
            || ["localhost", "local", "lan", "home", "home.arpa", "internal"]
                .iter()
                .any(|suffix| host == *suffix || host.ends_with(&format!(".{suffix}")));
        if local_name {
            let addresses: Vec<IpAddr> = tokio::net::lookup_host((host, 0))
                .await
                .map_err(|error| {
                    format!("System DNS could not resolve local name {host}: {error}")
                })?
                .map(|address| address.ip())
                .collect();
            if !addresses.is_empty() {
                return Ok(addresses);
            }
        }
        if let Ok(mut cache) = self.cache.lock() {
            cache.retain(|_, (_, expires)| *expires > Instant::now());
            if let Some((addresses, _)) = cache.get(host) {
                return Ok(addresses.clone());
            }
        }
        let (a, aaaa) = join(self.query(host, 1), self.query(host, 28)).await;
        let mut addresses = Vec::new();
        let mut ttl = Duration::from_secs(300);
        let mut failures = Vec::new();
        match a {
            Ok((found, lifetime)) => {
                addresses.extend(found);
                ttl = ttl.min(lifetime);
            }
            Err(error) => failures.push(error),
        }
        match aaaa {
            Ok((found, lifetime)) => {
                addresses.extend(found);
                ttl = ttl.min(lifetime);
            }
            Err(error) => failures.push(error),
        }
        addresses.sort();
        addresses.dedup();
        if addresses.is_empty() {
            return Err(if failures.is_empty() {
                format!("The selected DNS-over-HTTPS resolver returned no addresses for {host}.")
            } else {
                format!(
                    "The selected DNS-over-HTTPS resolver could not resolve {host}: {}",
                    failures.join("; ")
                )
            });
        }
        if !ttl.is_zero() {
            if let Ok(mut cache) = self.cache.lock() {
                cache.insert(
                    host.to_string(),
                    (
                        addresses.clone(),
                        Instant::now() + ttl.min(Duration::from_secs(3600)),
                    ),
                );
            }
        }
        Ok(addresses)
    }

    async fn query(&self, host: &str, record_type: u16) -> Result<(Vec<IpAddr>, Duration), String> {
        let id = QUERY_ID.fetch_add(1, Ordering::Relaxed);
        let packet = build_query(host, record_type, id)?;
        let encoded = URL_SAFE_NO_PAD.encode(packet);
        let mut endpoint = self.endpoint.clone();
        endpoint.query_pairs_mut().append_pair("dns", &encoded);
        let response = self
            .client
            .get(endpoint)
            .header(ACCEPT, DOH_ACCEPT)
            .send()
            .await
            .map_err(|error| format!("DoH request failed: {error}"))?;
        if !response.status().is_success() {
            return Err(format!("DoH resolver returned HTTP {}.", response.status()));
        }
        if response
            .content_length()
            .is_some_and(|length| length > 65_535)
        {
            return Err("The DoH resolver returned an oversized DNS response.".into());
        }
        let body = response
            .bytes()
            .await
            .map_err(|error| format!("Could not read DoH response: {error}"))?;
        if body.len() > 65_535 {
            return Err("The DoH resolver returned an oversized DNS response.".into());
        }
        parse_response(&body, id)
    }
}

impl Resolve for DohResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let resolver = self.clone();
        let host = name.as_str().trim_end_matches('.').to_string();
        Box::pin(async move {
            let addresses = resolver.resolve_host(&host).await.map_err(
                |error| -> Box<dyn Error + Send + Sync> { Box::new(io::Error::other(error)) },
            )?;
            let sockets: Vec<SocketAddr> = addresses
                .into_iter()
                .map(|address| SocketAddr::new(address, 0))
                .collect();
            Ok(Box::new(sockets.into_iter()) as Addrs)
        })
    }
}

fn build_query(host: &str, record_type: u16, id: u16) -> Result<Vec<u8>, String> {
    let mut packet = Vec::with_capacity(host.len() + 18);
    packet.extend_from_slice(&id.to_be_bytes());
    packet.extend_from_slice(&[0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    for label in host.split('.') {
        if label.is_empty() || label.len() > 63 || !label.is_ascii() {
            return Err("The requested DNS name is invalid.".into());
        }
        packet.push(label.len() as u8);
        packet.extend_from_slice(label.as_bytes());
    }
    packet.push(0);
    packet.extend_from_slice(&record_type.to_be_bytes());
    packet.extend_from_slice(&1u16.to_be_bytes());
    Ok(packet)
}

fn skip_name(packet: &[u8], start: usize) -> Result<usize, String> {
    let mut offset = start;
    let mut resume = None;
    let mut jumps = 0;
    loop {
        let length = *packet.get(offset).ok_or("Malformed DNS response name.")?;
        if length & 0xc0 == 0xc0 {
            let next = *packet
                .get(offset + 1)
                .ok_or("Malformed DNS compression pointer.")?;
            if resume.is_none() {
                resume = Some(offset + 2);
            }
            let pointer = (((length & 0x3f) as usize) << 8) | next as usize;
            if pointer >= packet.len() || jumps > 16 {
                return Err("Invalid DNS compression pointer.".into());
            }
            offset = pointer;
            jumps += 1;
        } else if length == 0 {
            return Ok(resume.unwrap_or(offset + 1));
        } else if length & 0xc0 != 0 || length > 63 {
            return Err("Invalid DNS response label.".into());
        } else {
            offset = offset
                .checked_add(1 + length as usize)
                .ok_or("DNS response offset overflow.")?;
            if offset > packet.len() {
                return Err("Truncated DNS response name.".into());
            }
        }
    }
}

fn parse_response(packet: &[u8], expected_id: u16) -> Result<(Vec<IpAddr>, Duration), String> {
    if packet.len() < 12 || u16::from_be_bytes([packet[0], packet[1]]) != expected_id {
        return Err("The DoH resolver returned an invalid DNS response.".into());
    }
    let flags = u16::from_be_bytes([packet[2], packet[3]]);
    if flags & 0x8000 == 0 || flags & 0x000f != 0 {
        return Err(format!(
            "The DoH resolver returned DNS error code {}.",
            flags & 0x000f
        ));
    }
    let questions = u16::from_be_bytes([packet[4], packet[5]]) as usize;
    let answers = u16::from_be_bytes([packet[6], packet[7]]) as usize;
    let mut offset = 12;
    for _ in 0..questions {
        offset = skip_name(packet, offset)?
            .checked_add(4)
            .ok_or("DNS response offset overflow.")?;
        if offset > packet.len() {
            return Err("Truncated DNS question.".into());
        }
    }
    let mut addresses = Vec::new();
    let mut ttl = 3600u32;
    for _ in 0..answers {
        offset = skip_name(packet, offset)?;
        if offset + 10 > packet.len() {
            return Err("Truncated DNS answer.".into());
        }
        let record_type = u16::from_be_bytes([packet[offset], packet[offset + 1]]);
        let class = u16::from_be_bytes([packet[offset + 2], packet[offset + 3]]);
        let lifetime = u32::from_be_bytes([
            packet[offset + 4],
            packet[offset + 5],
            packet[offset + 6],
            packet[offset + 7],
        ]);
        let length = u16::from_be_bytes([packet[offset + 8], packet[offset + 9]]) as usize;
        offset += 10;
        if offset + length > packet.len() {
            return Err("Truncated DNS record data.".into());
        }
        if class == 1 {
            match (record_type, length) {
                (1, 4) => addresses.push(IpAddr::from([
                    packet[offset],
                    packet[offset + 1],
                    packet[offset + 2],
                    packet[offset + 3],
                ])),
                (28, 16) => {
                    let mut bytes = [0u8; 16];
                    bytes.copy_from_slice(&packet[offset..offset + 16]);
                    addresses.push(IpAddr::from(bytes));
                }
                _ => {}
            }
            ttl = ttl.min(lifetime);
        }
        offset += length;
    }
    Ok((addresses, Duration::from_secs(ttl as u64)))
}

#[tauri::command]
pub fn dns_set_config(config: DnsConfig, manager: State<'_, DnsManager>) -> Result<(), String> {
    manager.set_config(config)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn builds_standard_a_and_aaaa_queries() {
        let a = build_query("example.com", 1, 7).unwrap();
        assert_eq!(&a[..2], &[0, 7]);
        assert_eq!(&a[a.len() - 4..], &[0, 1, 0, 1]);
        let aaaa = build_query("example.com", 28, 8).unwrap();
        assert_eq!(&aaaa[aaaa.len() - 4..], &[0, 28, 0, 1]);
    }
    #[test]
    fn rejects_invalid_dns_names() {
        assert!(build_query("bad..name", 1, 1).is_err());
        assert!(build_query(&"a".repeat(64), 1, 1).is_err());
    }
    #[test]
    fn parses_compressed_ipv4_answers() {
        let mut packet = vec![0, 9, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0];
        packet.extend_from_slice(&[
            7, b'e', b'x', b'a', b'm', b'p', b'l', b'e', 3, b'c', b'o', b'm', 0, 0, 1, 0, 1,
        ]);
        packet.extend_from_slice(&[0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 1, 2, 3, 4]);
        let (addresses, ttl) = parse_response(&packet, 9).unwrap();
        assert_eq!(addresses, vec!["1.2.3.4".parse::<IpAddr>().unwrap()]);
        assert_eq!(ttl, Duration::from_secs(60));
    }
    #[test]
    fn parses_compressed_ipv6_answers() {
        let mut packet = vec![0, 10, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0];
        packet.extend_from_slice(&[
            7, b'e', b'x', b'a', b'm', b'p', b'l', b'e', 3, b'c', b'o', b'm', 0, 0, 28, 0, 1,
        ]);
        packet.extend_from_slice(&[
            0xc0, 0x0c, 0, 28, 0, 1, 0, 0, 0, 60, 0, 16, 0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 1,
        ]);
        let (addresses, _) = parse_response(&packet, 10).unwrap();
        assert_eq!(addresses, vec!["2001:db8::1".parse::<IpAddr>().unwrap()]);
    }

    #[test]
    fn invalid_custom_endpoint_falls_back_to_system_dns() {
        let manager = DnsManager::default();
        manager
            .set_config(DnsConfig {
                provider: "custom".into(),
                custom_endpoint: "http://not-encrypted.example/dns-query".into(),
            })
            .unwrap();
        assert!(manager.cache_key().unwrap().starts_with("system|"));
    }

    #[test]
    #[ignore = "live DoH smoke test; requires internet access"]
    fn built_in_resolvers_resolve_http_requests_over_doh() {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let providers = [
            (
                "https://cloudflare-dns.com/dns-query",
                vec!["1.1.1.1", "1.0.0.1"],
            ),
            (
                "https://dns.quad9.net/dns-query",
                vec!["9.9.9.9", "149.112.112.112"],
            ),
            (
                "https://dns.adguard-dns.com/dns-query",
                vec!["94.140.14.14", "94.140.15.15"],
            ),
            (
                "https://anycast.uncensoreddns.org/dns-query",
                vec!["91.239.100.100"],
            ),
        ];
        for (endpoint, bootstrap) in providers {
            let result = runtime.block_on(async {
                let endpoint = Url::parse(endpoint).unwrap();
                let bootstrap: Vec<String> = bootstrap.into_iter().map(str::to_string).collect();
                let resolver =
                    Arc::new(DohResolver::new(endpoint.clone(), Some(&bootstrap)).unwrap());
                let client = Client::builder()
                    .dns_resolver(resolver)
                    .timeout(Duration::from_secs(12))
                    .build()
                    .unwrap();
                client
                    .get("https://example.com")
                    .send()
                    .await
                    .map(|response| response.status().is_success())
                    .map_err(|error| format!("{endpoint}: {error:?}"))
            });
            assert!(result.unwrap_or_else(|error| panic!("DoH request failed: {error}")));
        }
    }
}
