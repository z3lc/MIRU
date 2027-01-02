use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    time::SystemTime,
};

use futures_util::StreamExt;
use reqwest::{StatusCode, header};
use sha2::{Digest, Sha256};
use tauri::{Manager, Runtime, UriSchemeContext, UriSchemeResponder, http};
use uuid::Uuid;

const MAX_MEDIA_BYTES: u64 = 50 * 1024 * 1024;
const MAX_CACHE_BYTES: u64 = 256 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;
const MEDIA_HOSTS: &[&str] = &[
    "files.yande.re",
    "assets.yande.re",
    "cdn.donmai.us",
    "danbooru.donmai.us",
    "iibooru.org",
    "konachan.com",
    "konachan.net",
    "safebooru.org",
    "gelbooru.com",
    "img1.gelbooru.com",
    "img2.gelbooru.com",
    "img3.gelbooru.com",
    "img4.gelbooru.com",
    "img5.gelbooru.com",
    "img6.gelbooru.com",
    "img7.gelbooru.com",
    "img8.gelbooru.com",
    "img9.gelbooru.com",
    "img10.gelbooru.com",
    "tbib.org",
    "xbooru.com",
    "img.xbooru.com",
    "hypnohub.net",
    "cdn.hypnohub.net",
    "img.genshiken-itb.org",
    "www.sakugabooru.com",
    "static1.e621.net",
    "static1.e926.net",
    "w.wallhaven.cc",
    "th.wallhaven.cc",
    "wallhaven.cc",
    "wimg.rule34.xxx",
    "api-cdn.rule34.xxx",
    "rule34.xxx",
    "us.rule34.xxx",
    "img.rule34.xxx",
    "api.rule34.xxx",
    "www.bing.com",
    "images.steamusercontent.com",
    "steamuserimages-a.akamaihd.net",
    "tse1.mm.bing.net",
    "tse2.mm.bing.net",
    "tse3.mm.bing.net",
    "tse4.mm.bing.net",
];

pub fn protocol_handler<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: http::Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();

    tauri::async_runtime::spawn(async move {
        let response = serve(app, request, true).await;

        responder.respond(response);
    });
}

/// Fetch an original media URL through the same validated path used by
/// the WebView protocol. This lets native upload actions reuse its disk cache.
pub async fn fetch_original<R: Runtime>(
    app: tauri::AppHandle<R>,
    url: &reqwest::Url,
) -> Result<(Vec<u8>, String), String> {
    if !permitted_url_for_app(&app, url) {
        return Err("Media URL is not permitted.".into());
    }

    let uri = format!("miru-media://localhost/{}", encode_component(url.as_str()));

    let request = http::Request::builder()
        .method(http::Method::GET)
        .uri(uri)
        .body(Vec::new())
        .map_err(|_| "Could not prepare media retrieval.".to_string())?;

    let response = serve(app, request, true).await;

    if !response.status().is_success() {
        return Err(format!(
            "Image retrieval failed with HTTP {}.",
            response.status()
        ));
    }

    let mime = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();

    if response.body().is_empty() {
        return Err("Image retrieval returned no image data.".into());
    }

    Ok((response.into_body(), mime))
}

pub async fn fetch_original_uncached<R: Runtime>(
    app: tauri::AppHandle<R>,
    url: &reqwest::Url,
) -> Result<(Vec<u8>, String), String> {
    if !permitted_url_for_app(&app, url) {
        return Err("Media URL is not permitted.".into());
    }
    let uri = format!("miru-media://localhost/{}", encode_component(url.as_str()));
    let request = http::Request::builder()
        .method(http::Method::GET)
        .uri(uri)
        .body(Vec::new())
        .map_err(|_| "Could not prepare media retrieval.".to_string())?;
    let response = serve(app, request, false).await;
    if !response.status().is_success() {
        return Err(format!(
            "Image retrieval failed with HTTP {}.",
            response.status()
        ));
    }
    let mime = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();
    if response.body().is_empty() {
        return Err("Media retrieval returned no data.".into());
    }
    Ok((response.into_body(), mime))
}

pub fn remove_cached<R: Runtime>(app: &tauri::AppHandle<R>, url: &reqwest::Url) {
    if !permitted_url_for_app(app, url) {
        return;
    }
    if let Ok(directory) = app.path().app_cache_dir() {
        let _ = fs::remove_file(cache_path(&directory.join("media-cache"), url.as_str()));
    }
}

async fn serve<R: Runtime>(
    app: tauri::AppHandle<R>,
    request: http::Request<Vec<u8>>,
    use_cache: bool,
) -> http::Response<Vec<u8>> {
    if request.method() != http::Method::GET && request.method() != http::Method::HEAD {
        return response(StatusCode::METHOD_NOT_ALLOWED, "text/plain", Vec::new());
    }
    if request
        .uri()
        .authority()
        .map(|authority| authority.as_str())
        != Some("localhost")
    {
        return response(StatusCode::BAD_REQUEST, "text/plain", Vec::new());
    }
    let Some(encoded) = request.uri().path().strip_prefix('/') else {
        return response(StatusCode::BAD_REQUEST, "text/plain", Vec::new());
    };
    let Some(decoded) = decode_component(encoded) else {
        return response(StatusCode::BAD_REQUEST, "text/plain", Vec::new());
    };
    let Ok(mut url) = reqwest::Url::parse(&decoded) else {
        return response(StatusCode::BAD_REQUEST, "text/plain", Vec::new());
    };
    if !permitted_url_for_app(&app, &url) {
        return response(StatusCode::FORBIDDEN, "text/plain", Vec::new());
    }

    let cache_dir = if use_cache {
        app.path()
            .app_cache_dir()
            .ok()
            .map(|path| path.join("media-cache"))
    } else {
        None
    };
    let cache_key = url.as_str().to_string();
    if let Some(directory) = cache_dir.as_deref() {
        if let Some((bytes, mime)) = read_cached(directory, url.as_str()) {
            let body = if request.method() == http::Method::HEAD {
                Vec::new()
            } else {
                bytes
            };
            return response(StatusCode::OK, &mime, body);
        }
    }

    let manager = app.state::<crate::warp::WarpManager>();
    let wireguard = app.state::<crate::wireguard::WireGuardManager>();
    let dns = app.state::<crate::dns::DnsManager>();
    let client = match manager.build_media_client(&wireguard, &dns) {
        Ok(client) => client,
        Err(error) => {
            eprintln!(
                "[MIRU media] client setup failed host={}: {error}",
                url.host_str().unwrap_or("<no-host>")
            );
            return response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new());
        }
    };

    for redirect_count in 0..=MAX_REDIRECTS {
        let builder = if request.method() == http::Method::HEAD {
            client.head(url.clone())
        } else {
            client.get(url.clone())
        };
        let builder = builder.header(
            header::ACCEPT,
            "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        );
        // Gelbooru's image CDN rejects hotlinked requests unless they carry
        // the site's own origin as the referrer. Apply this on every redirect
        // hop so imgN.gelbooru.com receives it as well.
        let builder = if is_gelbooru_host(url.host_str().unwrap_or_default()) {
            builder.header(header::REFERER, "https://gelbooru.com/")
        } else {
            builder
        };
        let remote = match builder.send().await {
            Ok(response) => response,
            Err(error) => {
                eprintln!(
                    "[MIRU media] request failed host={} redirect={redirect_count}: {error}",
                    url.host_str().unwrap_or("<no-host>")
                );
                return response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new());
            }
        };
        if remote.status().is_redirection() {
            if redirect_count == MAX_REDIRECTS {
                return response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new());
            }
            let Some(location) = remote
                .headers()
                .get(header::LOCATION)
                .and_then(|value| value.to_str().ok())
            else {
                return response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new());
            };
            let Ok(next) = url.join(location) else {
                return response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new());
            };
            if !permitted_url_for_app(&app, &next) {
                return response(StatusCode::FORBIDDEN, "text/plain", Vec::new());
            }
            url = next;
            continue;
        }
        if remote.status() != StatusCode::OK {
            eprintln!(
                "[MIRU media] upstream returned HTTP {} host={} redirect={redirect_count}",
                remote.status(),
                url.host_str().unwrap_or("<no-host>")
            );
            return response(remote.status(), "text/plain", Vec::new());
        }
        if remote
            .content_length()
            .is_some_and(|length| length > MAX_MEDIA_BYTES)
        {
            return response(StatusCode::PAYLOAD_TOO_LARGE, "text/plain", Vec::new());
        }
        let declared_mime = remote
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if !declared_mime.is_empty() && !is_supported_media_mime(&declared_mime) {
            return response(StatusCode::UNSUPPORTED_MEDIA_TYPE, "text/plain", Vec::new());
        }
        if request.method() == http::Method::HEAD {
            return response(StatusCode::OK, &declared_mime, Vec::new());
        }

        let mut stream = remote.bytes_stream();
        let mut bytes = Vec::new();
        while let Some(chunk) = stream.next().await {
            let chunk = match chunk {
                Ok(chunk) => chunk,
                Err(error) => {
                    eprintln!(
                        "[MIRU media] response body failed host={}: {error}",
                        url.host_str().unwrap_or("<no-host>")
                    );
                    return response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new());
                }
            };
            if bytes.len() as u64 + chunk.len() as u64 > MAX_MEDIA_BYTES {
                return response(StatusCode::PAYLOAD_TOO_LARGE, "text/plain", Vec::new());
            }
            bytes.extend_from_slice(&chunk);
        }
        let Some(detected_mime) = sniff_mime(&bytes) else {
            return response(StatusCode::UNSUPPORTED_MEDIA_TYPE, "text/plain", Vec::new());
        };
        let mime = detected_mime.to_string();
        if let Some(directory) = cache_dir.as_deref() {
            write_cached(directory, &cache_key, &bytes, &mime);
        }
        return response(
            StatusCode::OK,
            &mime,
            if request.method() == http::Method::HEAD {
                Vec::new()
            } else {
                bytes
            },
        );
    }
    response(StatusCode::BAD_GATEWAY, "text/plain", Vec::new())
}

fn is_gelbooru_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("gelbooru.com")
        || host.to_ascii_lowercase().ends_with(".gelbooru.com")
}

pub fn permitted_url(url: &reqwest::Url) -> bool {
    permitted_url_with_hosts(url, &[])
}

fn permitted_url_for_app<R: Runtime>(app: &tauri::AppHandle<R>, url: &reqwest::Url) -> bool {
    static CUSTOM_HOSTS: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
    let hosts = CUSTOM_HOSTS.get_or_init(|| {
        let directory = app
            .path()
            .app_config_dir()
            .ok()
            .map(|path| path.join("boorus"));
        crate::booru_config::list(directory.as_deref())
            .unwrap_or_default()
            .into_iter()
            .flat_map(|config| {
                let mut hosts = config.media_hosts;
                if let Ok(base) = reqwest::Url::parse(&config.base_url) {
                    if let Some(host) = base.host_str() {
                        hosts.push(host.to_string());
                    }
                }
                hosts
            })
            .collect()
    });
    permitted_url_with_hosts(url, hosts)
}

fn permitted_url_with_hosts(url: &reqwest::Url, extra_hosts: &[String]) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|host| {
            MEDIA_HOSTS
                .iter()
                .any(|allowed| host.eq_ignore_ascii_case(allowed))
                || extra_hosts
                    .iter()
                    .any(|allowed| host.eq_ignore_ascii_case(allowed))
        })
        && url.username().is_empty()
        && url.password().is_none()
        && url.port_or_known_default() == Some(443)
}

fn decode_component(value: &str) -> Option<String> {
    let input = value.as_bytes();
    let mut output = Vec::with_capacity(input.len());
    let mut index = 0;
    while index < input.len() {
        if input[index] == b'%' {
            if index + 2 >= input.len() {
                return None;
            }
            let high = (input[index + 1] as char).to_digit(16)? as u8;
            let low = (input[index + 2] as char).to_digit(16)? as u8;
            output.push((high << 4) | low);
            index += 3;
        } else {
            output.push(input[index]);
            index += 1;
        }
    }
    String::from_utf8(output).ok()
}

fn encode_component(value: &str) -> String {
    let mut encoded = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

fn is_supported_media_mime(mime: &str) -> bool {
    matches!(
        mime,
        "image/jpeg"
            | "image/png"
            | "image/gif"
            | "image/webp"
            | "image/avif"
            | "image/bmp"
            | "image/tiff"
            | "video/mp4"
            | "video/webm"
            | "video/ogg"
    )
}

fn sniff_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("image/webp")
    } else if bytes.starts_with(b"BM") {
        Some("image/bmp")
    } else if bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*") {
        Some("image/tiff")
    } else if bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        Some("video/webm")
    } else if bytes.get(4..8) == Some(b"ftyp")
        && matches!(bytes.get(8..12), Some(b"avif") | Some(b"avis"))
    {
        Some("image/avif")
    } else if bytes.get(4..8) == Some(b"ftyp")
        && matches!(
            bytes.get(8..12),
            Some(b"isom") | Some(b"iso2") | Some(b"mp41") | Some(b"mp42") | Some(b"M4V ")
        )
    {
        Some("video/mp4")
    } else {
        None
    }
}

fn cache_path(directory: &Path, url: &str) -> PathBuf {
    let digest = Sha256::digest(url.as_bytes());
    directory.join(format!(
        "{}.bin",
        digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>()
    ))
}

fn read_cached(directory: &Path, url: &str) -> Option<(Vec<u8>, String)> {
    let path = cache_path(directory, url);
    let metadata = fs::metadata(&path).ok()?;
    if metadata.len() < 2 || metadata.len() > MAX_MEDIA_BYTES + 32 {
        return None;
    }
    let encoded = fs::read(path).ok()?;
    let mime_len = *encoded.first()? as usize;
    let body_start = mime_len.checked_add(1)?;
    if mime_len == 0 || body_start >= encoded.len() {
        return None;
    }
    let mime = std::str::from_utf8(encoded.get(1..body_start)?)
        .ok()?
        .to_string();
    if !is_supported_media_mime(&mime) {
        return None;
    }
    Some((encoded[body_start..].to_vec(), mime))
}

fn write_cached(directory: &Path, url: &str, bytes: &[u8], mime: &str) {
    if bytes.is_empty()
        || bytes.len() as u64 > MAX_MEDIA_BYTES
        || mime.len() > 31
        || fs::create_dir_all(directory).is_err()
    {
        return;
    }
    let path = cache_path(directory, url);
    let temporary = path.with_extension(format!("tmp-{}-{}", std::process::id(), Uuid::new_v4()));
    if let Ok(mut file) = fs::File::create(&temporary) {
        let written = file
            .write_all(&[mime.len() as u8])
            .and_then(|_| file.write_all(mime.as_bytes()))
            .and_then(|_| file.write_all(bytes));
        if written.is_ok() && fs::rename(&temporary, &path).is_ok() {
            prune_cache(directory);
        } else {
            let _ = fs::remove_file(temporary);
        }
    }
}

fn prune_cache(directory: &Path) {
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    let mut files = entries
        .flatten()
        .filter_map(|entry| {
            let metadata = entry.metadata().ok()?;
            if !metadata.is_file() || entry.path().extension().is_some_and(|ext| ext != "bin") {
                return None;
            }
            Some((
                entry.path(),
                metadata.len(),
                metadata.modified().unwrap_or(SystemTime::UNIX_EPOCH),
            ))
        })
        .collect::<Vec<_>>();
    let mut total = files.iter().map(|(_, size, _)| *size).sum::<u64>();
    if total <= MAX_CACHE_BYTES {
        return;
    }
    files.sort_by_key(|(_, _, modified)| *modified);
    for (path, size, _) in files {
        if total <= MAX_CACHE_BYTES {
            break;
        }
        if fs::remove_file(path).is_ok() {
            total = total.saturating_sub(size);
        }
    }
}

fn response(status: StatusCode, mime: &str, body: Vec<u8>) -> http::Response<Vec<u8>> {
    http::Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "no-store")
        // The renderer samples this image for Material 3 dynamic colour extraction.
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(body)
        .unwrap_or_else(|_| http::Response::new(Vec::new()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permits_only_https_allowlisted_media_hosts() {
        assert!(permitted_url(
            &reqwest::Url::parse("https://files.yande.re/image/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://assets.yande.re/image/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://cdn.donmai.us/original/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://iibooru.org/data/image/test.jpg").unwrap()
        ));
        let custom_hosts = vec!["media.custom-booru.example".to_string()];
        assert!(permitted_url_with_hosts(
            &reqwest::Url::parse("https://media.custom-booru.example/image.jpg").unwrap(),
            &custom_hosts
        ));
        assert!(!permitted_url_with_hosts(
            &reqwest::Url::parse("http://media.custom-booru.example/image.jpg").unwrap(),
            &custom_hosts
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://wimg.rule34.xxx/images/1/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://img.genshiken-itb.org/images/1/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://img3.gelbooru.com/images/1/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://xbooru.com/images/1/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://hypnohub.net/images/1/abc.jpg").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://tse1.mm.bing.net/th?id=abc").unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://images.steamusercontent.com/ugc/123/preview.jpg")
                .unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://steamuserimages-a.akamaihd.net/ugc/123/preview.jpg")
                .unwrap()
        ));
        assert!(permitted_url(
            &reqwest::Url::parse("https://api-cdn.rule34.xxx/images/1/abc.jpg").unwrap()
        ));
        assert!(!permitted_url(
            &reqwest::Url::parse("http://files.yande.re/image/abc.jpg").unwrap()
        ));
        assert!(!permitted_url(
            &reqwest::Url::parse("https://evil.example/image/abc.jpg").unwrap()
        ));
        assert!(!permitted_url(
            &reqwest::Url::parse("https://127.0.0.1/image.jpg").unwrap()
        ));
        assert!(!permitted_url(
            &reqwest::Url::parse("https://files.yande.re:444/image.jpg").unwrap()
        ));
    }

    #[test]
    fn gelbooru_hosts_receive_the_required_site_referrer() {
        assert!(is_gelbooru_host("gelbooru.com"));
        assert!(is_gelbooru_host("img1.gelbooru.com"));
        assert!(is_gelbooru_host("img10.gelbooru.com"));
        assert!(!is_gelbooru_host("notgelbooru.com"));
        assert!(!is_gelbooru_host("gelbooru.com.example.org"));
        assert!(!is_gelbooru_host("example.org"));
    }

    #[test]
    fn decodes_only_valid_percent_encoded_urls_and_sniffs_image_types() {
        assert_eq!(
            decode_component("https%3A%2F%2Ffiles.yande.re%2Fa.jpg"),
            Some("https://files.yande.re/a.jpg".into())
        );
        assert_eq!(
            decode_component(&encode_component("https://files.yande.re/a.jpg?x=1&y=2")),
            Some("https://files.yande.re/a.jpg?x=1&y=2".into())
        );
        assert_eq!(decode_component("bad%2"), None);
        assert_eq!(sniff_mime(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(
            sniff_mime(&[0x1a, 0x45, 0xdf, 0xa3, 0x00]),
            Some("video/webm")
        );
        assert_eq!(sniff_mime(b"\0\0\0\x18ftypisom0000"), Some("video/mp4"));
        assert!(is_supported_media_mime("video/mp4"));
        assert!(is_supported_media_mime("video/webm"));
        assert_eq!(sniff_mime(b"<html>"), None);
    }
}
