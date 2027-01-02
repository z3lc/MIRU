use super::{BooruPost, ProviderSearch, SearchPagination, TagSuggestion, credential_entry};
use reqwest::Client;
use scraper::{Html, Selector};
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use url::Url;

const WORKSHOP_APP_ID: &str = "431960";
const WORKSHOP_PAGE_SIZE: usize = 10;

#[derive(Clone, Debug)]
struct SteamTag {
    name: String,
    category: String,
}

#[derive(Clone, Debug, Default)]
struct WorkshopListing {
    id: u64,
    title: String,
    preview_url: String,
}

static TAG_CACHE: OnceLock<tokio::sync::Mutex<Option<(Instant, Vec<SteamTag>)>>> = OnceLock::new();

// reqwest and Steamroom enable both rustls crypto backends; select one before
// SteamKit opens a TLS connection instead of relying on ambiguous auto-detection.
#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
fn ensure_rustls_provider() {
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
fn ensure_rustls_provider() {}

async fn steam_tag_catalog(client: &Client) -> Result<Vec<SteamTag>, String> {
    ensure_rustls_provider();
    let cache = TAG_CACHE.get_or_init(|| tokio::sync::Mutex::new(None));
    {
        let cached = cache.lock().await;
        if let Some((created, tags)) = cached.as_ref() {
            if created.elapsed() < Duration::from_secs(6 * 60 * 60) {
                return Ok(tags.clone());
            }
        }
    }

    let response = client
        .get("https://steamcommunity.com/workshop/browse/")
        .query(&[
            ("appid", WORKSHOP_APP_ID),
            ("section", "readytouseitems"),
            ("browsesort", "trend"),
            ("numperpage", "30"),
            ("requiredtags[]", "Video"),
            ("requiredtags[]", "Wallpaper"),
        ])
        .header(reqwest::header::USER_AGENT, "Mozilla/5.0 MIRU")
        .send()
        .await
        .map_err(|error| format!("Steam Workshop tag request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Steam Workshop tag request returned an error: {error}"))?;

    let body = response
        .text()
        .await
        .map_err(|error| format!("Could not read Steam Workshop tags: {error}"))?;
    let tags = parse_tag_catalog(&body)?;
    *cache.lock().await = Some((Instant::now(), tags.clone()));
    Ok(tags)
}

fn parse_tag_catalog(body: &str) -> Result<Vec<SteamTag>, String> {
    let document = Html::parse_document(body);
    let selector = Selector::parse("script").map_err(|error| error.to_string())?;

    for script in document.select(&selector) {
        let text = script.text().collect::<String>();
        let Ok(root) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let Some(loaders) = root.get("loaderData").and_then(Value::as_array) else {
            continue;
        };

        for loader in loaders {
            let Some(raw_loader) = loader.as_str() else {
                continue;
            };
            let Ok(data) = serde_json::from_str::<Value>(raw_loader) else {
                continue;
            };
            let Some(groups) = data
                .get("declaredTags")
                .and_then(|value| value.get("readytouse_tags"))
                .and_then(Value::as_array)
            else {
                continue;
            };

            let mut tags = Vec::new();
            for group in groups {
                let category = group
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("General")
                    .trim()
                    .to_string();
                let Some(entries) = group.get("tags").and_then(Value::as_array) else {
                    continue;
                };
                for entry in entries {
                    if entry.get("admin_only").and_then(Value::as_bool) == Some(true) {
                        continue;
                    }
                    let Some(name) = entry.get("name").and_then(Value::as_str) else {
                        continue;
                    };
                    let name = name.trim();
                    if !name.is_empty() {
                        tags.push(SteamTag {
                            name: name.to_string(),
                            category: category.clone(),
                        });
                    }
                }
            }
            if !tags.is_empty() {
                return Ok(tags);
            }
        }
    }

    Err("Steam Workshop did not provide its wallpaper tag catalogue.".into())
}

fn normalise_steam_tag(value: &str) -> String {
    value
        .trim()
        .trim_start_matches('#')
        .split_whitespace()
        .collect::<Vec<_>>()
        .join("_")
        .to_lowercase()
}

fn workshop_video_file_type(tags: &[String], filename: &str, file_url: &str) -> Option<String> {
    if !tags.iter().any(|tag| tag.eq_ignore_ascii_case("Video")) {
        return None;
    }

    let extension = |value: &str| {
        let path = value.split('?').next().unwrap_or(value);
        let name = path.rsplit('/').next().unwrap_or(path);
        name.rsplit_once('.')
            .map(|(_, extension)| extension.trim().to_ascii_lowercase())
    };
    let filename_extension = extension(filename);
    let url_extension = extension(file_url);
    let known_extension = |value: &str| {
        matches!(
            value,
            "mp4"
                | "m4v"
                | "webm"
                | "pkg"
                | "html"
                | "htm"
                | "jpg"
                | "jpeg"
                | "png"
                | "webp"
                | "gif"
        )
    };
    let extension = filename_extension
        .as_deref()
        .filter(|value| known_extension(value))
        .or_else(|| url_extension.as_deref())
        .unwrap_or("");

    match extension {
        "mp4" | "m4v" => Some("MP4".into()),
        "webm" => Some("WEBM".into()),
        "" => Some("VIDEO".into()),
        // Known non-video extensions must never leak into the video-only source.
        _ => None,
    }
}

fn parse_workshop_total_count(body: &str) -> Option<u64> {
    let document = Html::parse_document(body);
    let text = document.root_element().text().collect::<Vec<_>>().join(" ");
    let before_count_label = text.split("entries matching filters").next()?;
    let token = before_count_label.split_whitespace().last()?;
    let digits = token
        .chars()
        .filter(char::is_ascii_digit)
        .collect::<String>();
    if digits.is_empty() {
        None
    } else {
        digits.parse().ok()
    }
}

fn classify_search_tags(query: &str, catalogue: &[SteamTag], nsfw: bool) -> (String, Vec<String>) {
    let mut search_terms = Vec::new();
    let mut required_tags = vec!["Video".to_string(), "Wallpaper".to_string()];
    if !nsfw {
        required_tags.push("Everyone".to_string());
    }
    let mut seen: HashSet<String> = required_tags.iter().map(|tag| tag.to_lowercase()).collect();

    for token in query.split_whitespace() {
        let normalised = normalise_steam_tag(token);
        if let Some(tag) = catalogue
            .iter()
            .find(|tag| normalise_steam_tag(&tag.name) == normalised)
        {
            if seen.insert(tag.name.to_lowercase()) {
                required_tags.push(tag.name.clone());
            }
        } else {
            search_terms.push(token.replace('_', " "));
        }
    }

    (search_terms.join(" "), required_tags)
}

fn parse_workshop_listings(body: &str) -> Result<Vec<WorkshopListing>, String> {
    let document = Html::parse_document(body);
    let anchors = Selector::parse("a[href*='/sharedfiles/filedetails/']")
        .map_err(|error| format!("Could not prepare Steam Workshop parser: {error}"))?;
    let images = Selector::parse("img")
        .map_err(|error| format!("Could not prepare Steam Workshop image parser: {error}"))?;
    let mut listings = Vec::<WorkshopListing>::new();
    let mut positions = HashMap::<u64, usize>::new();

    for anchor in document.select(&anchors) {
        let Some(href) = anchor.value().attr("href") else {
            continue;
        };
        let parsed = Url::parse(href)
            .or_else(|_| Url::parse("https://steamcommunity.com").and_then(|base| base.join(href)))
            .map_err(|error| format!("Steam Workshop returned an invalid item link: {error}"))?;
        let Some(id) = parsed
            .query_pairs()
            .find(|(key, _)| key == "id")
            .and_then(|(_, value)| value.parse::<u64>().ok())
        else {
            continue;
        };

        let title = anchor.text().collect::<String>().trim().to_string();
        let preview_url = anchor
            .select(&images)
            .next()
            .and_then(|image| {
                image
                    .value()
                    .attr("src")
                    .or_else(|| image.value().attr("data-src"))
                    .or_else(|| image.value().attr("data-lazy-src"))
            })
            .unwrap_or_default()
            .to_string();
        if let Some(index) = positions.get(&id).copied() {
            let listing = &mut listings[index];
            if listing.title.is_empty() && !title.is_empty() {
                listing.title = title;
            }
            if listing.preview_url.is_empty() && !preview_url.is_empty() {
                listing.preview_url = preview_url;
            }
            continue;
        }

        positions.insert(id, listings.len());
        listings.push(WorkshopListing {
            id,
            title,
            preview_url,
        });
    }

    Ok(listings)
}

async fn fetch_published_file_details(
    client: &Client,
    listings: &[WorkshopListing],
) -> Result<HashMap<u64, Value>, String> {
    let mut form = vec![("itemcount".to_string(), listings.len().to_string())];
    for (index, listing) in listings.iter().enumerate() {
        form.push((format!("publishedfileids[{index}]"), listing.id.to_string()));
    }

    let response = client
        .post("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/")
        .form(&form)
        .header(
            reqwest::header::USER_AGENT,
            "MIRU/2.0 Steam Workshop provider",
        )
        .send()
        .await
        .map_err(|error| format!("Steam Workshop metadata request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Steam Workshop metadata returned an error: {error}"))?;

    let payload: Value = response
        .json()
        .await
        .map_err(|error| format!("Could not read Steam Workshop metadata: {error}"))?;
    let details = payload
        .get("response")
        .and_then(|response| response.get("publishedfiledetails"))
        .and_then(Value::as_array)
        .ok_or_else(|| "Steam returned an unexpected Workshop metadata response.".to_string())?;

    let mut by_id = HashMap::new();
    for detail in details {
        if detail.get("result").and_then(Value::as_i64) != Some(1) {
            continue;
        }
        let Some(parsed_id) = detail.get("publishedfileid").and_then(|value| {
            value
                .as_str()
                .and_then(|raw| raw.parse::<u64>().ok())
                .or_else(|| value.as_u64())
        }) else {
            continue;
        };
        by_id.insert(parsed_id, detail.clone());
    }
    Ok(by_id)
}

fn value_string(value: &Value) -> String {
    value
        .as_str()
        .map(str::to_string)
        .or_else(|| value.as_u64().map(|number| number.to_string()))
        .unwrap_or_default()
}

fn value_u64(value: &Value) -> u64 {
    value
        .as_u64()
        .or_else(|| value.as_str().and_then(|raw| raw.parse::<u64>().ok()))
        .unwrap_or(0)
}

/// Steam's Workshop preview URLs commonly request a small, letterboxed CDN
/// rendition. Remove only those image-transformation parameters so the gallery
/// receives the original uploaded preview instead of Steam's tiny thumbnail.
fn original_steam_preview_url(value: &str) -> String {
    let Ok(mut url) = Url::parse(value) else {
        return value.to_string();
    };
    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    if host != "images.steamusercontent.com"
        && host != "steamuserimages-a.akamaihd.net"
        && host != "steamuserimages.akamaihd.net"
    {
        return value.to_string();
    }

    let retained = url
        .query_pairs()
        .filter(|(key, _)| {
            !matches!(
                key.to_ascii_lowercase().as_str(),
                "imw" | "imh" | "ima" | "impolicy" | "imcolor" | "letterbox"
            )
        })
        .map(|(key, value)| (key.into_owned(), value.into_owned()))
        .collect::<Vec<_>>();
    url.set_query(None);
    if !retained.is_empty() {
        url.query_pairs_mut().extend_pairs(retained);
    }
    url.to_string()
}

fn parse_resolution(tags: &[String]) -> (u32, u32) {
    for tag in tags {
        let lower = tag.to_lowercase();
        let Some((left, right)) = lower.split_once('x') else {
            continue;
        };
        let width = left
            .chars()
            .filter(char::is_ascii_digit)
            .collect::<String>()
            .parse::<u32>()
            .ok();
        let height = right
            .chars()
            .filter(char::is_ascii_digit)
            .collect::<String>()
            .parse::<u32>()
            .ok();
        if let (Some(width), Some(height)) = (width, height) {
            if width > 0 && height > 0 {
                return (width, height);
            }
        }
    }
    (0, 0)
}

fn post_from_details(listing: &WorkshopListing, detail: &Value) -> Option<BooruPost> {
    let id = value_u64(&detail["publishedfileid"]);
    if id == 0 {
        return None;
    }

    let raw_tags = detail["tags"].as_array().cloned().unwrap_or_default();
    let display_tags = raw_tags
        .iter()
        .filter_map(|tag| tag.get("tag").and_then(Value::as_str))
        .map(str::to_string)
        .collect::<Vec<_>>();
    let tags = display_tags
        .iter()
        .map(|tag| normalise_steam_tag(tag))
        .collect::<Vec<_>>();
    let (width, height) = parse_resolution(&display_tags);

    let preview_url = value_string(&detail["preview_url"]);
    let preview_url = if preview_url.is_empty() {
        listing.preview_url.clone()
    } else {
        preview_url
    };
    let preview_url = original_steam_preview_url(&preview_url);
    if preview_url.is_empty() {
        return None;
    }

    let file_url = value_string(&detail["file_url"]);
    let filename = value_string(&detail["filename"]);
    // Steam sometimes omits filename/file_url for valid UGC items. The Video
    // type tag is authoritative in that case; reject only known non-video files.
    let file_type = workshop_video_file_type(&display_tags, &filename, &file_url)?;

    let rating = if tags.iter().any(|tag| tag == "mature") {
        "explicit"
    } else if tags.iter().any(|tag| tag == "questionable") {
        "questionable"
    } else {
        "safe"
    };

    let creator = value_string(&detail["creator"]);
    let artist = if creator.is_empty() {
        "unknown".to_string()
    } else {
        creator
    };
    let file_size = value_u64(&detail["file_size"]);
    let subscriptions = value_u64(&detail["subscriptions"]);
    let created_at = detail
        .get("time_created")
        .filter(|value| !value.is_null())
        .cloned();

    Some(BooruPost {
        id,
        source_id: Some(id.to_string()),
        source: "Wallpaper Engine".into(),
        title: {
            let title = value_string(&detail["title"]);
            let title = if title.is_empty() {
                listing.title.clone()
            } else {
                title
            };
            if title.is_empty() { None } else { Some(title) }
        },
        post_url: format!("https://steamcommunity.com/sharedfiles/filedetails/?id={id}"),
        image_url: preview_url.clone(),
        sample_url: preview_url.clone(),
        preview_url,
        tags,
        rating: rating.into(),
        score: subscriptions.min(i64::MAX as u64) as i64,
        artist,
        width,
        height,
        file_type,
        // Keep the still Workshop image in the gallery; the real video is
        // fetched only when the user opens the fullscreen viewer.
        media_kind: "image".into(),
        tag_categories: None,
        md5: None,
        colors: None,
        created_at,
        file_size: if file_size == 0 {
            None
        } else {
            Some(file_size)
        },
        description: detail
            .get("file_description")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|description| !description.is_empty())
            .map(str::to_string),
        download_url: if file_url.starts_with("https://") || file_url.starts_with("http://") {
            Some(file_url)
        } else {
            None
        },
    })
}

pub(super) async fn fetch_source(
    client: &Client,
    query: &str,
    page: u32,
    nsfw: bool,
) -> Result<ProviderSearch, String> {
    let page = page.max(1);
    let catalogue = steam_tag_catalog(client).await.unwrap_or_default();
    let (search_text, required_tags) = classify_search_tags(query, &catalogue, nsfw);

    let mut params = vec![
        ("appid".to_string(), WORKSHOP_APP_ID.to_string()),
        ("section".to_string(), "readytouseitems".to_string()),
        ("browsesort".to_string(), "trend".to_string()),
        ("p".to_string(), page.to_string()),
        ("numperpage".to_string(), WORKSHOP_PAGE_SIZE.to_string()),
        ("searchtext".to_string(), search_text),
    ];
    for tag in required_tags {
        params.push(("requiredtags[]".to_string(), tag));
    }

    let response = client
        .get("https://steamcommunity.com/workshop/browse/")
        .query(&params)
        .header(reqwest::header::USER_AGENT, "Mozilla/5.0 MIRU")
        .send()
        .await
        .map_err(|error| format!("Steam Workshop search failed: {error}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            403 => "Steam Workshop denied the search request (HTTP 403).".into(),
            429 => "Steam Workshop is rate-limiting searches. Try again shortly.".into(),
            _ => format!("Steam Workshop search returned HTTP {status}."),
        });
    }

    let body = response
        .text()
        .await
        .map_err(|error| format!("Could not read Steam Workshop search results: {error}"))?;
    let listings = parse_workshop_listings(&body)?;
    let total_count = parse_workshop_total_count(&body);
    let total_pages = total_count.map(|count| count.div_ceil(WORKSHOP_PAGE_SIZE as u64) as u32);
    if listings.is_empty() {
        let has_more = total_pages.is_some_and(|total| page < total);
        return Ok(ProviderSearch {
            posts: Vec::new(),
            pagination: SearchPagination {
                page,
                total_pages,
                has_more,
                has_results: false,
                end_reached: !has_more,
            },
        });
    }

    let details = fetch_published_file_details(client, &listings).await?;
    let posts = listings
        .iter()
        .filter_map(|listing| {
            details
                .get(&listing.id)
                .and_then(|detail| post_from_details(listing, detail))
        })
        .collect::<Vec<_>>();
    let has_more = total_pages
        .map(|total| page < total)
        .unwrap_or_else(|| listings.len() >= WORKSHOP_PAGE_SIZE.saturating_sub(1));

    let has_results = !posts.is_empty();
    Ok(ProviderSearch {
        posts,
        pagination: SearchPagination {
            page,
            total_pages,
            has_more,
            has_results,
            end_reached: !has_more,
        },
    })
}

pub(super) async fn autocomplete_tags(
    client: &Client,
    query: &str,
) -> Result<Vec<TagSuggestion>, String> {
    let catalogue = steam_tag_catalog(client).await?;
    let query = normalise_steam_tag(query);
    let mut suggestions = Vec::new();

    for tag in catalogue {
        if normalise_steam_tag(&tag.name).starts_with(&query) {
            suggestions.push(TagSuggestion {
                name: normalise_steam_tag(&tag.name),
                category: Some(tag.category),
                count: None,
            });
        }
        if suggestions.len() >= 10 {
            break;
        }
    }
    Ok(suggestions)
}

#[derive(Default)]
pub(super) struct SteamWorkshopState {
    login_in_progress: std::sync::atomic::AtomicBool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct SteamAuthStatus {
    connected: bool,
    account_name: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct SteamQrLogin {
    qr_data_url: String,
    challenge_url: String,
}

#[derive(Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct SteamCredentials {
    account_name: String,
    refresh_token: String,
}

fn read_steam_credentials() -> Result<Option<SteamCredentials>, String> {
    let entry = credential_entry("steam-workshop")
        .map_err(|error| format!("Secure Steam credential storage is unavailable: {error}"))?;
    match entry.get_password() {
        Ok(value) => serde_json::from_str(&value)
            .map(Some)
            .map_err(|_| "Saved Steam credentials could not be read. Reconnect Steam in Sources → Wallpaper Engine.".into()),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("Could not read saved Steam credentials: {error}")),
    }
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
mod desktop {
    use super::*;
    use base64::Engine;
    use prost::Message;
    use std::io::Read;
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use steamroom::cdn::{CdnClient, CdnServerPool};
    use steamroom::depot::manifest::DepotManifest;
    use steamroom::depot::{AppId, CellId, DepotId, ManifestId};
    use steamroom::generated::{CPublishedFileGetDetailsRequest, CPublishedFileGetDetailsResponse};
    use steamroom_client::download::{CdnChunkFetcher, DepotJob};
    use steamroom_client::event::DownloadEvent;
    use steamroom_client::login::LoginBuilder;
    use tauri::{Manager, State};
    use uuid::Uuid;

    fn save_steam_credentials(account_name: &str, refresh_token: &str) -> Result<(), String> {
        let entry = credential_entry("steam-workshop")
            .map_err(|error| format!("Secure Steam credential storage is unavailable: {error}"))?;
        let value = serde_json::to_string(&SteamCredentials {
            account_name: account_name.to_string(),
            refresh_token: refresh_token.to_string(),
        })
        .map_err(|_| "Could not prepare Steam credentials for secure storage.".to_string())?;
        entry.set_password(&value).map_err(|error| {
            format!("Could not save Steam credentials in the system keyring: {error}")
        })?;
        if entry.get_password().map_err(|error| {
            format!("Could not verify Steam credentials in the system keyring: {error}")
        })? != value
        {
            return Err("Steam keyring verification failed.".into());
        }
        Ok(())
    }

    pub(super) async fn steam_workshop_login_start_impl(
        app: AppHandle,
        state: State<'_, SteamWorkshopState>,
    ) -> Result<SteamQrLogin, String> {
        ensure_rustls_provider();
        if read_steam_credentials()?.is_some() {
            return Err(
                "Steam is already connected. Disconnect it first to link another account.".into(),
            );
        }
        if state
            .login_in_progress
            .swap(true, std::sync::atomic::Ordering::SeqCst)
        {
            return Err("A Steam login is already waiting for approval.".into());
        }

        let flow = match LoginBuilder::new()
            .device_name("MIRU")
            .with_qr()
            .begin()
            .await
        {
            Ok(flow) => flow,
            Err(error) => {
                state
                    .login_in_progress
                    .store(false, std::sync::atomic::Ordering::SeqCst);
                return Err(format!("Could not start Steam QR login: {error}"));
            }
        };

        let challenge_url = flow.challenge_url().to_string();
        let qr = match qrcode::QrCode::new(challenge_url.as_bytes()) {
            Ok(qr) => qr,
            Err(error) => {
                state
                    .login_in_progress
                    .store(false, std::sync::atomic::Ordering::SeqCst);
                return Err(format!("Could not create Steam QR code: {error}"));
            }
        };
        let svg = qr
            .render::<qrcode::render::svg::Color>()
            .min_dimensions(280, 280)
            .build();
        let qr_data_url = format!(
            "data:image/svg+xml;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(svg.as_bytes())
        );

        let app_for_login = app.clone();
        tauri::async_runtime::spawn(async move {
            let result = tokio::time::timeout(Duration::from_secs(300), flow.wait_for_scan()).await;
            let event = match result {
                Ok(Ok(approved)) => {
                    let account_name = approved.tokens().account_name.clone().unwrap_or_default();
                    let refresh_token = approved.tokens().refresh_token.clone();
                    if account_name.trim().is_empty() || refresh_token.is_empty() {
                        serde_json::json!({
                            "status": "error",
                            "message": "Steam did not return a usable account session."
                        })
                    } else {
                        match approved.finish().await {
                            Ok(client) => {
                                drop(client);
                                match save_steam_credentials(&account_name, &refresh_token) {
                                    Ok(()) => serde_json::json!({
                                        "status": "connected",
                                        "accountName": account_name
                                    }),
                                    Err(error) => serde_json::json!({
                                        "status": "error",
                                        "message": error
                                    }),
                                }
                            }
                            Err(error) => serde_json::json!({
                                "status": "error",
                                "message": format!("Steam could not complete the login: {error}")
                            }),
                        }
                    }
                }
                Ok(Err(error)) => serde_json::json!({
                    "status": "error",
                    "message": format!("Steam QR login failed: {error}")
                }),
                Err(_) => serde_json::json!({
                    "status": "error",
                    "message": "Steam QR login expired. Start a new connection and scan the code within five minutes."
                }),
            };

            app_for_login
                .state::<SteamWorkshopState>()
                .login_in_progress
                .store(false, std::sync::atomic::Ordering::SeqCst);
            let _ = app_for_login.emit("steam-workshop-auth", event);
        });

        Ok(SteamQrLogin {
            qr_data_url,
            challenge_url,
        })
    }

    pub(super) fn steam_workshop_auth_status_impl() -> Result<SteamAuthStatus, String> {
        Ok(match read_steam_credentials()? {
            Some(credentials) => SteamAuthStatus {
                connected: true,
                account_name: Some(credentials.account_name),
            },
            None => SteamAuthStatus {
                connected: false,
                account_name: None,
            },
        })
    }

    pub(super) fn steam_workshop_disconnect_impl(
        state: State<'_, SteamWorkshopState>,
    ) -> Result<(), String> {
        if state
            .login_in_progress
            .load(std::sync::atomic::Ordering::SeqCst)
        {
            return Err("Wait for the current Steam login to finish before disconnecting.".into());
        }
        let entry = credential_entry("steam-workshop")
            .map_err(|error| format!("Secure Steam credential storage is unavailable: {error}"))?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(format!("Could not disconnect Steam: {error}")),
        }
    }

    fn decompress_manifest(data: &[u8]) -> Result<Vec<u8>, String> {
        if data.len() > 2 && data[0] == 0x50 && data[1] == 0x4B {
            let cursor = std::io::Cursor::new(data);
            let mut archive = zip::ZipArchive::new(cursor)
                .map_err(|error| format!("Could not open Steam Workshop manifest: {error}"))?;
            if archive.is_empty() {
                return Err("Steam returned an empty Workshop manifest.".into());
            }
            let mut file = archive
                .by_index(0)
                .map_err(|error| format!("Could not read Steam Workshop manifest: {error}"))?;
            let mut bytes = Vec::new();
            file.read_to_end(&mut bytes).map_err(|error| {
                format!("Could not decompress Steam Workshop manifest: {error}")
            })?;
            Ok(bytes)
        } else {
            Ok(data.to_vec())
        }
    }

    fn find_video_file(directory: &Path) -> Result<Option<(PathBuf, u64)>, String> {
        let entries = std::fs::read_dir(directory)
            .map_err(|error| format!("Could not inspect downloaded Workshop files: {error}"))?;
        let mut best: Option<(PathBuf, u64)> = None;

        for entry in entries {
            let entry =
                entry.map_err(|error| format!("Could not inspect Workshop file: {error}"))?;
            let file_type = entry
                .file_type()
                .map_err(|error| format!("Could not inspect Workshop file type: {error}"))?;
            let path = entry.path();
            if file_type.is_dir() {
                if let Some(candidate) = find_video_file(&path)? {
                    if best.as_ref().is_none_or(|current| candidate.1 > current.1) {
                        best = Some(candidate);
                    }
                }
            } else if file_type.is_file() {
                let extension = path
                    .extension()
                    .and_then(|value| value.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if extension == "mp4" || extension == "webm" {
                    let size = entry
                        .metadata()
                        .map_err(|error| format!("Could not read Workshop video size: {error}"))?
                        .len();
                    if best.as_ref().is_none_or(|current| size > current.1) {
                        best = Some((path, size));
                    }
                }
            }
        }
        Ok(best)
    }

    pub(super) async fn download_steam_workshop_item_impl(
        app: AppHandle,
        published_file_id: String,
        path: String,
    ) -> Result<String, String> {
        ensure_rustls_provider();
        let item_id = published_file_id
            .parse::<u64>()
            .map_err(|_| "This Steam Workshop item has an invalid ID.".to_string())?;
        let credentials = read_steam_credentials()?.ok_or_else(|| {
            "Connect Steam in Sources → Wallpaper Engine before downloading Workshop videos."
                .to_string()
        })?;

        let client = LoginBuilder::new()
            .device_name("MIRU")
            .with_refresh_token(credentials.account_name, credentials.refresh_token)
            .login()
            .await
            .map_err(|error| format!("Steam authentication failed. Reconnect in Sources → Wallpaper Engine if needed. ({error})"))?;

        let request = CPublishedFileGetDetailsRequest {
            publishedfileids: vec![item_id],
            includechildren: Some(true),
            ..Default::default()
        };
        let response = client
            .call_service_method("PublishedFile.GetDetails#1", &request.encode_to_vec())
            .await
            .map_err(|error| format!("Steam could not retrieve this Workshop item: {error}"))?;
        let details: CPublishedFileGetDetailsResponse = response
            .decode()
            .map_err(|error| format!("Steam returned invalid Workshop details: {error}"))?;
        let item = details
            .publishedfiledetails
            .first()
            .ok_or_else(|| "Steam could not find this Workshop item.".to_string())?;

        let hcontent = item.hcontent_file.unwrap_or(0);
        if hcontent == 0 {
            return Err("This Workshop item does not expose downloadable content.".into());
        }
        let consumer_app = item.consumer_appid.unwrap_or(431960);
        let app_id = AppId(consumer_app);
        let depot_id = DepotId(consumer_app);
        let manifest_id = ManifestId(hcontent);

        let depot_key = client
            .get_depot_decryption_key(depot_id, app_id)
            .await
            .map_err(|error| {
                format!(
                    "Steam denied access to this Workshop download. Make sure the connected account owns Wallpaper Engine. ({error})"
                )
            })?;
        let cdn_servers = client
            .get_cdn_servers(CellId(0), Some(5))
            .await
            .map_err(|error| format!("Could not find Steam download servers: {error}"))?;
        if cdn_servers.is_empty() {
            return Err("Steam did not provide any Workshop download servers.".into());
        }

        let cdn_pool = CdnServerPool::new(cdn_servers);
        let cdn = CdnClient::new()
            .map_err(|error| format!("Could not prepare the Steam download client: {error}"))?;
        let request_code = client
            .get_manifest_request_code(app_id, depot_id, manifest_id, None, None)
            .await
            .map_err(|error| format!("Steam could not authorise the Workshop manifest: {error}"))?
            .unwrap_or(0);
        let manifest_data = cdn
            .download_manifest_pooled(&cdn_pool, depot_id, manifest_id, request_code, None)
            .await
            .map_err(|error| format!("Could not retrieve the Workshop manifest: {error}"))?;
        let manifest_bytes = decompress_manifest(&manifest_data)?;
        let mut manifest = DepotManifest::parse(&manifest_bytes)
            .map_err(|error| format!("Could not parse the Workshop manifest: {error}"))?;
        if manifest.filenames_encrypted {
            let _ = manifest.decrypt_filenames(&depot_key);
        }

        let cache_root = app
            .path()
            .app_cache_dir()
            .unwrap_or_else(|_| std::env::temp_dir().join("miru"));
        let temp_dir = cache_root
            .join("steam-workshop")
            .join(format!("{item_id}-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&temp_dir)
            .map_err(|error| format!("Could not prepare a temporary Workshop folder: {error}"))?;

        let destination_path = PathBuf::from(&path);
        let progress_path = destination_path.to_string_lossy().into_owned();
        let (event_tx, mut event_rx) = tokio::sync::mpsc::unbounded_channel();
        let fetcher = CdnChunkFetcher::new(cdn, cdn_pool, None);
        let job = match DepotJob::builder()
            .depot_id(depot_id)
            .depot_key(depot_key)
            .install_dir(temp_dir.clone())
            .event_sender(event_tx)
            .build()
        {
            Ok(job) => job,
            Err(error) => {
                let _ = std::fs::remove_dir_all(&temp_dir);
                return Err(format!("Could not prepare the Workshop download: {error}"));
            }
        };

        let app_for_progress = app.clone();
        let progress_handle = tauri::async_runtime::spawn(async move {
            while let Some(event) = event_rx.recv().await {
                match event {
                    DownloadEvent::DownloadStarted { total_bytes, .. } => {
                        let _ = app_for_progress.emit(
                            "download-progress",
                            serde_json::json!({
                                "path": progress_path,
                                "downloaded": 0,
                                "total": total_bytes,
                            }),
                        );
                    }
                    DownloadEvent::DepotProgress {
                        completed_bytes,
                        total_bytes,
                    } => {
                        let _ = app_for_progress.emit(
                            "download-progress",
                            serde_json::json!({
                                "path": progress_path,
                                "downloaded": completed_bytes,
                                "total": total_bytes,
                            }),
                        );
                    }
                    _ => {}
                }
            }
        });

        let stats = job
            .download(&manifest, Arc::new(fetcher))
            .await
            .map_err(|error| format!("Steam Workshop download failed: {error}"));
        drop(job);
        let _ = progress_handle.await;

        let stats = match stats {
            Ok(stats) => stats,
            Err(error) => {
                let _ = std::fs::remove_dir_all(&temp_dir);
                return Err(error);
            }
        };

        let video = match find_video_file(&temp_dir) {
            Ok(Some(video)) => video,
            Ok(None) => {
                let _ = std::fs::remove_dir_all(&temp_dir);
                return Err("This Workshop item is tagged Video, but Steam did not provide an MP4 or WebM file.".into());
            }
            Err(error) => {
                let _ = std::fs::remove_dir_all(&temp_dir);
                return Err(error);
            }
        };

        let (video_path, _) = video;
        let extension = video_path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("mp4")
            .to_ascii_lowercase();
        let original_destination = destination_path.clone();
        let mut destination = destination_path;
        if destination
            .extension()
            .and_then(|value| value.to_str())
            .is_none_or(|current| !current.eq_ignore_ascii_case(&extension))
        {
            destination.set_extension(&extension);
        }
        if destination != original_destination && destination.exists() {
            let _ = std::fs::remove_dir_all(&temp_dir);
            return Err(format!(
                "A file named {} already exists. Choose a different filename.",
                destination.display()
            ));
        }
        if let Some(parent) = destination.parent() {
            if let Err(error) = std::fs::create_dir_all(parent) {
                let _ = std::fs::remove_dir_all(&temp_dir);
                return Err(format!("Could not prepare the save location: {error}"));
            }
        }
        if let Err(error) = std::fs::copy(&video_path, &destination) {
            let _ = std::fs::remove_dir_all(&temp_dir);
            return Err(format!("Could not save the downloaded video: {error}"));
        }
        let _ = std::fs::remove_dir_all(&temp_dir);

        let _ = app.emit(
            "download-progress",
            serde_json::json!({
                "path": path,
                "downloaded": stats.bytes_downloaded,
                "total": stats.bytes_downloaded,
            }),
        );
        Ok(destination.to_string_lossy().into_owned())
    }

    pub(super) async fn preview_steam_workshop_item_impl(
        app: AppHandle,
        published_file_id: String,
    ) -> Result<String, String> {
        let cache_root = app
            .path()
            .app_cache_dir()
            .map_err(|error| format!("Could not locate the temporary preview cache: {error}"))?
            .join("steam-workshop-preview");
        std::fs::create_dir_all(&cache_root)
            .map_err(|error| format!("Could not prepare the preview cache: {error}"))?;
        let destination = cache_root.join(format!("{}-{}.mp4", published_file_id, Uuid::new_v4()));
        download_steam_workshop_item_impl(
            app,
            published_file_id,
            destination.to_string_lossy().into_owned(),
        )
        .await
    }

    pub(super) fn cleanup_steam_workshop_preview_impl(
        app: AppHandle,
        path: String,
    ) -> Result<(), String> {
        let cache_root = app
            .path()
            .app_cache_dir()
            .map_err(|error| format!("Could not locate the temporary preview cache: {error}"))?
            .join("steam-workshop-preview");
        let path = PathBuf::from(path);
        let canonical_root = std::fs::canonicalize(&cache_root)
            .map_err(|error| format!("Could not verify the temporary preview cache: {error}"))?;
        let parent = path
            .parent()
            .ok_or_else(|| "The temporary preview path is invalid.".to_string())?;
        let canonical_parent = std::fs::canonicalize(parent)
            .map_err(|error| format!("Could not verify the temporary preview path: {error}"))?;
        if canonical_parent != canonical_root {
            return Err("Refusing to remove a file outside MIRU's temporary preview cache.".into());
        }
        match std::fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(format!(
                "Could not remove the temporary Workshop preview: {error}"
            )),
        }
    }
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub(super) async fn steam_workshop_login_start(
    app: AppHandle,
    state: tauri::State<'_, SteamWorkshopState>,
) -> Result<SteamQrLogin, String> {
    desktop::steam_workshop_login_start_impl(app, state).await
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub(super) fn steam_workshop_auth_status() -> Result<SteamAuthStatus, String> {
    desktop::steam_workshop_auth_status_impl()
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub(super) fn steam_workshop_disconnect(
    state: tauri::State<'_, SteamWorkshopState>,
) -> Result<(), String> {
    desktop::steam_workshop_disconnect_impl(state)
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub(super) async fn download_steam_workshop_item(
    app: AppHandle,
    published_file_id: String,
    path: String,
) -> Result<String, String> {
    desktop::download_steam_workshop_item_impl(app, published_file_id, path).await
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub(super) async fn steam_workshop_preview(
    app: AppHandle,
    published_file_id: String,
) -> Result<String, String> {
    desktop::preview_steam_workshop_item_impl(app, published_file_id).await
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub(super) fn steam_workshop_preview_cleanup(app: AppHandle, path: String) -> Result<(), String> {
    desktop::cleanup_steam_workshop_preview_impl(app, path)
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub(super) async fn steam_workshop_preview(
    _app: AppHandle,
    _published_file_id: String,
) -> Result<String, String> {
    Err("Steam Workshop previews are currently available in MIRU desktop builds.".into())
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub(super) fn steam_workshop_preview_cleanup(_app: AppHandle, _path: String) -> Result<(), String> {
    Ok(())
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub(super) fn steam_workshop_auth_status() -> Result<SteamAuthStatus, String> {
    Ok(SteamAuthStatus {
        connected: false,
        account_name: None,
    })
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub(super) async fn steam_workshop_login_start(_app: AppHandle) -> Result<SteamQrLogin, String> {
    Err("Steam QR login is currently available in MIRU desktop builds.".into())
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub(super) fn steam_workshop_disconnect() -> Result<(), String> {
    Err("Steam account management is currently available in MIRU desktop builds.".into())
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub(super) async fn download_steam_workshop_item(
    _app: AppHandle,
    _published_file_id: String,
    _path: String,
) -> Result<String, String> {
    Err("Steam Workshop video downloads are currently available in MIRU desktop builds.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_steam_cdn_thumbnail_scaling_parameters() {
        let url = original_steam_preview_url(
            "https://images.steamusercontent.com/ugc/example/?imw=300&imh=300&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false&token=keep",
        );
        assert_eq!(
            url,
            "https://images.steamusercontent.com/ugc/example/?token=keep"
        );
        let unrelated = "https://example.com/image.jpg?imw=300";
        assert_eq!(original_steam_preview_url(unrelated), unrelated);
    }

    #[test]
    fn recognises_hash_prefixed_steam_tags() {
        assert_eq!(normalise_steam_tag("#Anime"), "anime");
        let catalogue = vec![SteamTag {
            name: "Anime".into(),
            category: "Genre".into(),
        }];
        assert_eq!(
            classify_search_tags("#anime", &catalogue, false),
            (
                "".into(),
                vec![
                    "Video".into(),
                    "Wallpaper".into(),
                    "Everyone".into(),
                    "Anime".into()
                ]
            )
        );
    }

    #[test]
    fn keeps_video_items_when_steam_omits_filename_metadata() {
        let tags = vec!["Video".into(), "Wallpaper".into()];
        assert_eq!(
            workshop_video_file_type(&tags, "", ""),
            Some("VIDEO".into())
        );
        assert_eq!(
            workshop_video_file_type(&tags, "wallpaper.mp4", ""),
            Some("MP4".into())
        );
        assert_eq!(
            workshop_video_file_type(&tags, "", "https://cdn.example/video.webm?x=1"),
            Some("WEBM".into())
        );
        assert_eq!(
            workshop_video_file_type(&tags, "workshop-item", "https://cdn.example/video.webm"),
            Some("WEBM".into())
        );
        assert_eq!(workshop_video_file_type(&tags, "scene.pkg", ""), None);
        assert_eq!(workshop_video_file_type(&tags, "wallpaper.html", ""), None);
        assert_eq!(workshop_video_file_type(&tags, "still.jpg", ""), None);
    }

    #[test]
    fn parses_steam_result_count_for_pagination() {
        let html = "<div>2,987,334 entries matching filters</div>";
        assert_eq!(parse_workshop_total_count(html), Some(2_987_334));
        assert_eq!(parse_workshop_total_count("<div>No results</div>"), None);
    }

    #[test]
    fn parses_duplicate_workshop_links_into_unique_items() {
        let html = r#"
            <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=1234567890">
              <img src="https://images.steamusercontent.com/ugc/preview.jpg" alt="Preview">
            </a>
            <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=1234567890">Anime wallpaper</a>
            <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=1234567891">Second wallpaper</a>
        "#;
        let listings = parse_workshop_listings(html).unwrap();
        assert_eq!(listings.len(), 2);
        assert_eq!(listings[0].title, "Anime wallpaper");
        assert_eq!(
            listings[0].preview_url,
            "https://images.steamusercontent.com/ugc/preview.jpg"
        );
        assert_eq!(listings[1].id, 1234567891);
    }

    #[test]
    fn classifies_known_workshop_tags_as_filters() {
        let catalogue = vec![
            SteamTag {
                name: "Anime".into(),
                category: "Genre".into(),
            },
            SteamTag {
                name: "Pixel art".into(),
                category: "Genre".into(),
            },
        ];
        let (search, filters) = classify_search_tags("anime zero_two pixel_art", &catalogue, true);
        assert_eq!(search, "zero two");
        assert_eq!(filters, vec!["Video", "Wallpaper", "Anime", "Pixel art"]);
        let (_, safe_filters) = classify_search_tags("anime", &catalogue, false);
        assert_eq!(
            safe_filters,
            vec!["Video", "Wallpaper", "Everyone", "Anime"]
        );
    }

    #[test]
    fn steam_qr_code_renders_as_svg() {
        let qr = qrcode::QrCode::new("https://s.team/q/miru-test").unwrap();
        let svg = qr
            .render::<qrcode::render::svg::Color>()
            .min_dimensions(200, 200)
            .build();
        assert!(svg.contains("<svg"));
    }

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
    #[tokio::test]
    #[ignore = "live Steam QR handshake smoke test; no scan is performed"]
    async fn live_steam_qr_login_can_start() {
        use steamroom_client::login::LoginBuilder;

        ensure_rustls_provider();
        let flow = LoginBuilder::new()
            .device_name("MIRU smoke test")
            .with_qr()
            .begin()
            .await
            .unwrap();
        assert!(flow.challenge_url().starts_with("https://"));
    }

    #[tokio::test]
    #[ignore = "live Steam Workshop smoke test; requires network access"]
    async fn live_steam_workshop_search_and_tag_autocomplete() {
        let warp = crate::warp::WarpManager::default();
        let wireguard = crate::wireguard::WireGuardManager::default();
        let dns = crate::dns::DnsManager::default();
        let client = warp.build_booru_client(&wireguard, &dns).unwrap();
        let catalogue = steam_tag_catalog(&client).await.unwrap();
        assert!(
            catalogue
                .iter()
                .any(|tag| tag.name.eq_ignore_ascii_case("Anime"))
        );
        let suggestions = autocomplete_tags(&client, "ani").await.unwrap();
        assert!(suggestions.iter().any(|tag| tag.name == "anime"));

        let result = fetch_source(&client, "anime", 1, false).await.unwrap();
        assert!(!result.posts.is_empty());
        assert!(result.posts.iter().all(|post| {
            post.tags.iter().any(|tag| tag == "video")
                && post.tags.iter().any(|tag| tag == "wallpaper")
                && post.tags.iter().any(|tag| tag == "everyone")
                && post.title.as_ref().is_some_and(|title| !title.is_empty())
                && post.file_size.is_some()
                && post.media_kind == "image"
        }));

        let second_page = fetch_source(&client, "anime", 2, false).await.unwrap();
        assert!(!second_page.posts.is_empty());
        let first_ids = result
            .posts
            .iter()
            .map(|post| post.id)
            .collect::<HashSet<_>>();
        assert!(
            second_page
                .posts
                .iter()
                .all(|post| !first_ids.contains(&post.id))
        );
    }

    #[test]
    fn extracts_resolution_from_workshop_tags() {
        assert_eq!(
            parse_resolution(&["Ultrawide 3440 x 1440".into()]),
            (3440, 1440)
        );
        assert_eq!(parse_resolution(&["1920 x 1080".into()]), (1920, 1080));
        assert_eq!(parse_resolution(&["Anime".into()]), (0, 0));
    }
}
