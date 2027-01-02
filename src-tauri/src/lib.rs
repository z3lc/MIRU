use base64::Engine;
use keyring::Entry;
use reqwest::Client;
use reqwest::multipart::{Form, Part};
use ring::rand::SecureRandom;
use rusqlite::{Connection, OpenFlags};
use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::hash::{Hash, Hasher};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;
mod booru_adapters;
mod booru_config;
mod dns;
mod favourites;
mod media_proxy;
mod photoprism_filename;
mod steam_workshop;
#[cfg(target_os = "windows")]
#[path = "warp_windows.rs"]
mod warp;
#[cfg(all(
    not(target_os = "ios"),
    not(target_os = "windows"),
    not(target_os = "android")
))]
mod warp;
#[cfg(target_os = "ios")]
#[path = "warp_ios.rs"]
mod warp;
#[cfg(target_os = "android")]
#[path = "warp_android.rs"]
mod warp;
mod wireguard;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(crate) struct BooruPost {
    id: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    source_id: Option<String>,
    source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<String>,
    post_url: String,
    image_url: String,

    #[serde(default)]
    sample_url: String,

    preview_url: String,
    tags: Vec<String>,
    rating: String,
    score: i64,
    artist: String,
    width: u32,
    height: u32,
    file_type: String,
    media_kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    tag_categories: Option<std::collections::HashMap<String, Vec<String>>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    md5: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    colors: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    created_at: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    file_size: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    download_url: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchResult {
    posts: Vec<BooruPost>,
    errors: Vec<String>,
    pagination: SearchPagination,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct SearchPagination {
    page: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    total_pages: Option<u32>,
    has_more: bool,
    has_results: bool,
    end_reached: bool,
}

struct ProviderSearch {
    posts: Vec<BooruPost>,
    pagination: SearchPagination,
}

fn string_value(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

#[tauri::command]
fn inspect_legacy_local_storage() -> Result<Value, String> {
    let base = application_data_base()?;
    let old_directory = base.join("com.tauri.dev").join("localstorage");
    let dev_database = base
        .join("com.z3lc.miru")
        .join("localstorage/http_localhost_1420.localstorage");
    let mut old_data = serde_json::Map::new();
    let old_detected = read_legacy_directory(&old_directory, &mut old_data)?;
    let dev_available = dev_database.is_file();
    let mut dev_data = serde_json::Map::new();
    if dev_available {
        read_legacy_database(&dev_database, &mut dev_data)?;
    }
    Ok(serde_json::json!({
        "location": base.to_string_lossy(),
        "sources": [
            {"id": "previous", "name": "Previous installation", "detail": "com.tauri.dev", "location": old_directory.to_string_lossy(), "detected": old_detected, "data": old_data},
            {"id": "development", "name": "Development build", "detail": "com.z3lc.miru/http_localhost_1420", "location": dev_database.to_string_lossy(), "detected": dev_available, "data": dev_data}
        ]
    }))
}

#[cfg(test)]
mod provider_rate_limit_tests {
    use super::*;
    #[test]
    fn retry_after_header_is_parsed() {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(reqwest::header::RETRY_AFTER, "45".parse().unwrap());
        assert_eq!(retry_after_seconds(&headers), Some(45));
    }
}

#[cfg(test)]
fn selected_legacy_data(
    sources: &[(&str, &serde_json::Map<String, Value>)],
    selected: &[String],
) -> serde_json::Map<String, Value> {
    let mut data = serde_json::Map::new();
    for (id, source_data) in sources {
        if selected.iter().any(|choice| choice == id) {
            for (key, value) in *source_data {
                data.insert(key.clone(), value.clone());
            }
        }
    }
    data
}

fn application_data_base() -> Result<std::path::PathBuf, String> {
    if cfg!(target_os = "windows") {
        std::env::var_os("APPDATA")
            .map(std::path::PathBuf::from)
            .ok_or_else(|| "APPDATA is unavailable".into())
    } else if cfg!(target_os = "macos") {
        std::env::var_os("HOME")
            .map(std::path::PathBuf::from)
            .ok_or_else(|| "HOME is unavailable".into())
            .map(|home| home.join("Library/Application Support"))
    } else {
        Ok(std::env::var_os("XDG_DATA_HOME")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| {
                std::env::var_os("HOME")
                    .map(std::path::PathBuf::from)
                    .unwrap_or_default()
                    .join(".local/share")
            }))
    }
}

fn read_legacy_directory(
    directory: &std::path::Path,
    merged: &mut serde_json::Map<String, Value>,
) -> Result<bool, String> {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return Ok(false);
    };
    let mut available = false;
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !(name.starts_with("tauri_localhost_") || name.starts_with("http_localhost_"))
            || !name.ends_with(".localstorage")
        {
            continue;
        }
        available = true;
        read_legacy_database(&path, merged)?;
    }
    Ok(available)
}

fn read_legacy_database(
    path: &std::path::Path,
    merged: &mut serde_json::Map<String, Value>,
) -> Result<(), String> {
    // READ_ONLY lets SQLite read a consistent WAL snapshot without checkpointing or changing the source.
    let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("{}: {e}", path.display()))?;
    let Ok(mut statement) = connection.prepare("SELECT key, value FROM ItemTable") else {
        return Ok(());
    };
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Vec<u8>>(1)?))
        })
        .map_err(|e| e.to_string())?;
    for row in rows.flatten() {
        let (key, bytes) = row;
        if ![
            "miru-settings",
            "miru-favourites",
            "miru-favourite-posts",
            "miru-saved-posts",
            "miru-recent-searches",
            "miru-search-counts",
        ]
        .contains(&key.as_str())
        {
            continue;
        }
        let decoded = if bytes.len() % 2 == 0
            && bytes.iter().skip(1).step_by(2).filter(|b| **b == 0).count() > bytes.len() / 4
        {
            String::from_utf16_lossy(
                &bytes
                    .chunks_exact(2)
                    .map(|b| u16::from_le_bytes([b[0], b[1]]))
                    .collect::<Vec<_>>(),
            )
        } else {
            String::from_utf8_lossy(&bytes).into_owned()
        };
        if let Ok(value) = serde_json::from_str::<Value>(&decoded) {
            let expected = match key.as_str() {
                "miru-settings" | "miru-search-counts" => value.is_object(),
                "miru-favourites"
                | "miru-favourite-posts"
                | "miru-saved-posts"
                | "miru-recent-searches" => value.is_array(),
                _ => false,
            };
            if expected {
                merged.insert(key, value);
            }
        }
    }
    Ok(())
}

fn first_string(post: &Value, keys: &[&str]) -> String {
    keys.iter()
        .map(|key| string_value(&post[*key]))
        .find(|value| !value.is_empty())
        .unwrap_or_default()
}

trait IfEmptyThen {
    fn if_empty_then(self, fallback: String) -> String;
}
impl IfEmptyThen for String {
    fn if_empty_then(self, fallback: String) -> String {
        if self.is_empty() { fallback } else { self }
    }
}

fn number_value(value: &Value) -> u64 {
    value
        .as_u64()
        .or_else(|| value.as_str()?.parse::<u64>().ok())
        .unwrap_or(0)
}

fn number_u32(post: &Value, keys: &[&str]) -> u32 {
    keys.iter()
        .find_map(|key| {
            let value = post.get(*key)?;

            value
                .as_u64()
                .or_else(|| value.as_str()?.parse::<u64>().ok())
                .and_then(|n| u32::try_from(n).ok())
        })
        .unwrap_or(0)
}

fn media_extension(url: &str) -> String {
    let path = url
        .split('?')
        .next()
        .unwrap_or(url)
        .split('#')
        .next()
        .unwrap_or(url);

    let extension = path
        .rsplit('/')
        .next()
        .unwrap_or("")
        .rsplit('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_lowercase();

    match extension.as_str() {
        "jpg" | "jpeg" => "JPG",
        "png" => "PNG",
        "webp" => "WEBP",
        "gif" => "GIF",
        "mp4" | "m4v" => "MP4",
        "webm" => "WEBM",
        "avif" => "AVIF",
        "jxl" => "JXL",
        "swf" => "SWF",
        _ => "IMAGE",
    }
    .to_string()
}

fn media_kind(extension: &str) -> String {
    match extension {
        "GIF" => "gif",
        "MP4" | "WEBM" => "video",
        _ => "image",
    }
    .to_string()
}

fn extract_tags(post: &Value) -> Vec<String> {
    // Danbooru and Moebooru commonly provide tags as a space-separated string.
    let tag_string = first_string(post, &["tag_string", "tags", "tag_string_general"]);

    if !tag_string.is_empty() {
        return tag_string.split_whitespace().map(String::from).collect();
    }

    // Some APIs provide tags as an array.
    match &post["tags"] {
        Value::Array(items) => items
            .iter()
            .map(|item| {
                if item.is_object() {
                    string_value(&item["name"])
                } else {
                    string_value(item)
                }
            })
            .filter(|tag| !tag.is_empty())
            .collect(),

        _ => Vec::new(),
    }
}

fn extract_categories(post: &Value) -> Option<std::collections::HashMap<String, Vec<String>>> {
    let object = post.get("tags")?.as_object()?;
    let mut categories = std::collections::HashMap::new();
    for (category, values) in object {
        let names: Vec<String> = values
            .as_array()?
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_string)
            .collect();
        if !names.is_empty() {
            categories.insert(category.clone(), names);
        }
    }
    if categories.is_empty() {
        None
    } else {
        Some(categories)
    }
}

fn normalize_rating(post: &Value, source: &str) -> String {
    normalize_rating_with_adapter(post, source, "")
}

fn normalize_rating_with_adapter(post: &Value, source: &str, adapter: &str) -> String {
    normalize_rating_with_map(post, source, adapter, None)
}

fn normalize_rating_with_map(
    post: &Value,
    source: &str,
    adapter: &str,
    rating_map: Option<&std::collections::HashMap<String, String>>,
) -> String {
    let mut raw = first_string(post, &["rating", "purity"])
        .trim()
        .to_lowercase();
    if adapter == "anime_pictures" {
        raw = number_value(&post["erotics"]).to_string();
    }
    if let Some(map) = rating_map.filter(|map| !map.is_empty()) {
        if let Some(level) = map.get(&raw) {
            return level.clone();
        }
        fn rating_rank(level: &str) -> u8 {
            match level {
                "general" => 0,
                "sensitive" => 1,
                "questionable" => 2,
                "explicit" => 3,
                _ => 4,
            }
        }
        fn find_tag_rating(
            value: &Value,
            map: &std::collections::HashMap<String, String>,
        ) -> Option<String> {
            match value {
                Value::String(tag) => map.get(&tag.to_lowercase()).cloned(),
                Value::Array(values) => values
                    .iter()
                    .filter_map(|value| find_tag_rating(value, map))
                    .max_by_key(|level| rating_rank(level)),
                Value::Object(values) => values
                    .values()
                    .filter_map(|value| find_tag_rating(value, map))
                    .max_by_key(|level| rating_rank(level)),
                _ => None,
            }
        }
        if let Some(level) = find_tag_rating(&post["tags"], map)
            .or_else(|| find_tag_rating(&post["tag_string"], map))
        {
            return level;
        }
        return "unknown".into();
    }
    if source == "Wallhaven" || adapter == "wallhaven" {
        return match raw.as_str() {
            "sfw" => "safe",
            "sketchy" => "questionable",
            "nsfw" => "explicit",
            _ => "unknown",
        }
        .into();
    }
    if adapter == "danbooru" || source == "Danbooru" {
        return match raw.as_str() {
            "g" => "general",
            "s" => "sensitive",
            "q" => "questionable",
            "e" => "explicit",
            _ => "unknown",
        }
        .into();
    }
    if adapter == "philomena" || adapter == "booru_on_rails" {
        let tags = extract_tags(post);
        if tags.iter().any(|tag| tag.eq_ignore_ascii_case("explicit")) {
            return "explicit".into();
        }
        if tags.iter().any(|tag| {
            tag.eq_ignore_ascii_case("suggestive") || tag.eq_ignore_ascii_case("questionable")
        }) {
            return "questionable".into();
        }
        if tags.iter().any(|tag| tag.eq_ignore_ascii_case("safe")) {
            return "safe".into();
        }
    }
    if adapter == "anime_pictures" {
        return if number_value(&post["erotics"]) == 0 {
            "safe".into()
        } else {
            "questionable".into()
        };
    }
    match raw.as_str() {
        "g" | "safe" | "general" => "general".into(),
        "s" | "sensitive" | "suggestive" => "sensitive".into(),
        "q" | "questionable" => "questionable".into(),
        "e" | "explicit" | "nsfw" => "explicit".into(),
        _ => "unknown".into(),
    }
}

fn post_url(source: &str, base: &str, id: u64, adapter: &str) -> String {
    if adapter == "moebooru" {
        return format!("{}/post/show/{}", base, id);
    }
    match source {
        "Yande.re" | "Konachan" | "Sakugabooru" | "IIBooru" => {
            format!("{}/post/show/{}", base, id)
        }
        "Rule34" => format!("https://rule34.xxx/index.php?page=post&s=view&id={}", id),
        "Wallhaven" => format!("{}/w/{}", base, id),
        "Safebooru" => {
            format!("{}/index.php?page=post&s=view&id={}", base, id)
        }
        "Gelbooru" | "TBIB" | "Xbooru" | "HypnoHub" => {
            format!("{}/index.php?page=post&s=view&id={}", base, id)
        }
        "3dbooru" | "Genboard" => format!("{}/post/show/{}", base, id),

        "E-Shuushuu" => format!("{}/image/{}", base, id),
        _ => format!("{}/posts/{}", base, id),
    }
}

fn normalize(post: &Value, source: &str, base: &str) -> Option<BooruPost> {
    normalize_with_adapter(post, source, base, "")
}

fn normalize_with_config(
    post: &Value,
    source: &str,
    base: &str,
    config: &booru_config::BooruConfig,
) -> Option<BooruPost> {
    let mut normalized = normalize_with_adapter(post, source, base, &config.adapter)?;
    normalized.rating =
        normalize_rating_with_map(post, source, &config.adapter, Some(&config.rating_map));
    Some(normalized)
}

fn normalize_with_adapter(
    post: &Value,
    source: &str,
    base: &str,
    adapter: &str,
) -> Option<BooruPost> {
    let provider_id = string_value(&post["id"]);
    let numeric_id = number_value(&post["id"]);
    let id = if numeric_id == 0 && !provider_id.is_empty() {
        let mut h = std::collections::hash_map::DefaultHasher::new();
        provider_id.hash(&mut h);
        h.finish()
    } else {
        numeric_id
    };

    let nested_url = |key: &str| {
        post.get(key)
            .and_then(|value| value.get("url"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let representation = |key: &str| {
        post.get("representations")
            .and_then(|value| value.get(key))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let anime_picture_preview = |suffix: &str| {
        let hash = string_value(&post["md5"]);
        if adapter == "anime_pictures" && hash.len() >= 3 {
            format!(
                "https://opreviews.anime-pictures.net/{}/{}_{}.avif",
                &hash[..3],
                hash,
                suffix
            )
        } else {
            String::new()
        }
    };
    let e621_file = |section: &str, field: &str| {
        post.get("files")
            .and_then(|files| files.get(section))
            .and_then(|value| value.get(field))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let wallhaven_thumb = |key: &str| {
        post.get("thumbs")
            .and_then(|value| value.get(key))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };

    let mut image_url = first_string(
        post,
        &["file_url", "path", "jpeg_url", "sample_url", "path"],
    )
    .if_empty_then(nested_url("file"))
    .if_empty_then(e621_file("original", "url"))
    .if_empty_then(representation("full"))
    .if_empty_then(first_string(post, &["preview_url"]))
    .if_empty_then(anime_picture_preview("bp"));

    if source == "TBIB" && image_url.is_empty() {
        let directory = string_value(&post["directory"]);
        let image = string_value(&post["image"]);
        if !directory.is_empty() && !image.is_empty() {
            image_url = format!("{base}/images/{directory}/{image}");
        }
    }

    if image_url.is_empty() {
        return None;
    }

    let sample_url = first_string(post, &["sample_url", "jpeg_url", "file_url"])
        .if_empty_then(nested_url("sample"))
        .if_empty_then(e621_file("sample", "jpg"))
        .if_empty_then(e621_file("sample", "webp"))
        .if_empty_then(wallhaven_thumb("large"))
        .if_empty_then(representation("large"))
        .if_empty_then(representation("medium"))
        .if_empty_then(first_string(post, &["preview_url"]))
        .if_empty_then(anime_picture_preview("cp"));

    let preview_url = first_string(
        post,
        &[
            "preview_url",
            "thumbs",
            "preview_file_url",
            "sample_url",
            "jpeg_url",
            "file_url",
        ],
    )
    .if_empty_then(nested_url("preview"))
    .if_empty_then(e621_file("preview", "jpg"))
    .if_empty_then(e621_file("preview", "webp"))
    .if_empty_then(wallhaven_thumb("small"))
    .if_empty_then(representation("thumb"))
    .if_empty_then(representation("small"))
    .if_empty_then(anime_picture_preview("sp"));

    let absolute_url = |url: String| {
        if url.is_empty() || url.starts_with("https://") || url.starts_with("http://") {
            url
        } else if url.starts_with("//") {
            format!("https:{url}")
        } else {
            format!(
                "{}/{}",
                base.trim_end_matches('/'),
                url.trim_start_matches('/')
            )
        }
    };
    let sample_url = absolute_url(sample_url);
    let preview_url = absolute_url(preview_url);

    let tag_categories = extract_categories(post);
    let mut tags = extract_tags(post);
    if tags.is_empty() {
        tags = tag_categories
            .as_ref()
            .into_iter()
            .flat_map(|c| c.values())
            .flatten()
            .cloned()
            .collect();
    }

    let artist = {
        let direct = first_string(post, &["tag_string_artist", "artist", "author"]);

        if !direct.is_empty() {
            direct
        } else if !first_string(&post["author"], &["name", "display_name"]).is_empty() {
            first_string(&post["author"], &["name", "display_name"])
        } else if let Some(artists) = tag_categories
            .as_ref()
            .and_then(|categories| categories.get("artist"))
        {
            artists.join(", ")
        } else {
            tags.iter()
                .filter(|tag| tag.starts_with("artist:"))
                .map(|tag| tag.trim_start_matches("artist:").to_string())
                .collect::<Vec<_>>()
                .join(", ")
        }
    };

    let artist = if artist.is_empty() {
        "unknown".to_string()
    } else {
        artist
    };

    // Prefer the API's explicit file extension.
    let api_extension = first_string(post, &["file_ext", "file_extension", "format", "ext"])
        .if_empty_then(first_string(&post["files"]["meta"], &["ext"]));

    let api_file_type = if !api_extension.is_empty() {
        media_extension(&format!("file.{}", api_extension.trim_start_matches('.')))
    } else {
        "IMAGE".to_string()
    };

    let url_file_type = media_extension(&image_url);

    let file_type = if adapter == "anime_pictures" {
        // These adapters currently expose preview media in search results. Keep the
        // advertised extension aligned with the AVIF bytes rather than the original file.
        url_file_type
    } else if api_file_type != "IMAGE" {
        api_file_type
    } else {
        url_file_type
    };

    let media_kind = media_kind(&file_type);

    Some(BooruPost {
        id,
        source_id: if provider_id.is_empty() {
            None
        } else {
            Some(provider_id.clone())
        },
        source: source.to_string(),
        title: None,
        post_url: if source == "Wallhaven" || adapter == "wallhaven" {
            format!("{}/w/{}", base, provider_id)
        } else if adapter == "anime_pictures" {
            format!("https://anime-pictures.net/posts/{}", provider_id)
        } else if adapter == "philomena" {
            format!("{}/images/{}", base, provider_id)
        } else if adapter == "booru_on_rails" {
            format!("{}/posts/{}", base, provider_id)
        } else {
            post_url(source, base, id, adapter)
        },
        image_url: image_url.clone(),
        sample_url: if sample_url.is_empty() {
            image_url.clone()
        } else {
            sample_url
        },
        preview_url: if preview_url.is_empty() {
            image_url.clone()
        } else {
            preview_url
        },
        tags,
        rating: normalize_rating_with_adapter(post, source, adapter),
        score: post["score"]
            .as_i64()
            .or_else(|| post["score"].as_f64().map(|value| value as i64))
            .or_else(|| post["stats"]["score"]["total"].as_i64())
            .or_else(|| post["total_score"].as_i64())
            .or_else(|| post["upvotes"].as_i64())
            .or_else(|| post["fav_count"].as_i64())
            .or_else(|| post["favorites"].as_i64())
            .unwrap_or(0),
        artist,
        width: number_u32(post, &["image_width", "width", "dimension_x"])
            .max(number_u32(&post["file"], &["width"]))
            .max(number_u32(&post["files"]["original"], &["width"])),
        height: number_u32(post, &["image_height", "height", "dimension_y"])
            .max(number_u32(&post["file"], &["height"]))
            .max(number_u32(&post["files"]["original"], &["height"])),
        file_type,
        media_kind,
        tag_categories,
        md5: {
            let value = first_string(post, &["md5", "hash"])
                .if_empty_then(first_string(&post["file"], &["md5"]))
                .if_empty_then(first_string(&post["files"]["meta"], &["md5"]));
            if value.is_empty() { None } else { Some(value) }
        },
        colors: post
            .get("colors")
            .and_then(Value::as_array)
            .map(|values| {
                values
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect()
            })
            .filter(|values: &Vec<String>| !values.is_empty()),
        created_at: post
            .get("created_at")
            .and_then(|value| value.get("s"))
            .cloned()
            .or_else(|| {
                ["created_at", "created_at_i", "posted_at", "pubtime"]
                    .iter()
                    .find_map(|key| post.get(*key).filter(|value| !value.is_null()).cloned())
            }),
        file_size: {
            let size = number_value(&post["file_size"])
                .max(number_value(&post["size"]))
                .max(number_value(&post["files"]["meta"]["size"]));
            if size == 0 { None } else { Some(size) }
        },
        description: {
            let value = first_string(post, &["description"]);
            if value.is_empty() { None } else { Some(value) }
        },
        download_url: None,
    })
}

fn extract_posts(data: Value) -> Vec<Value> {
    match data {
        Value::Array(posts) => posts,
        Value::Object(object) => match object
            .get("post")
            .or_else(|| object.get("data"))
            .or_else(|| object.get("posts"))
            .or_else(|| object.get("images"))
        {
            Some(Value::Array(posts)) => posts.clone(),
            Some(Value::Object(post)) => vec![Value::Object(post.clone())],
            _ => Vec::new(),
        },
        _ => Vec::new(),
    }
}

fn parse_provider_json(body: &str, source: &str) -> Result<Value, String> {
    // Some compatible APIs return HTTP 200 with an empty body for no matches.
    if body.trim().is_empty() {
        return Ok(Value::Array(Vec::new()));
    }
    serde_json::from_str(body).map_err(|error| {
        let preview: String = body.chars().take(500).collect();
        format!(
            "{source}: Invalid JSON: {error}. Response preview: {}",
            preview.replace('\n', " ").replace('\r', "")
        )
    })
}

fn parse_dapi_tag_suggestions(body: &str, query: &str) -> Result<Vec<TagSuggestion>, String> {
    // Gelbooru-compatible DAPI endpoints may return XML even when json=1 is requested.
    let mut reader = quick_xml::Reader::from_str(body);
    reader.config_mut().trim_text(true);
    let mut suggestions = Vec::new();

    loop {
        let event = reader
            .read_event()
            .map_err(|error| format!("Could not parse Xbooru tag XML: {error}"))?;
        let is_tag = match &event {
            quick_xml::events::Event::Start(element) | quick_xml::events::Event::Empty(element) => {
                element.name().as_ref() == "tag"
            }
            quick_xml::events::Event::Eof => break,
            _ => false,
        };
        if !is_tag {
            continue;
        }

        let element = match &event {
            quick_xml::events::Event::Start(element) | quick_xml::events::Event::Empty(element) => {
                element
            }
            _ => continue,
        };
        let mut name = None;
        let mut tag_type = None;
        let mut count = None;
        for attribute in element.attributes() {
            let attribute =
                attribute.map_err(|error| format!("Invalid Xbooru tag attribute: {error}"))?;
            let value = attribute
                .normalized_value(quick_xml::XmlVersion::Implicit1_0)
                .map_err(|error| format!("Invalid Xbooru tag attribute value: {error}"))?
                .into_owned();
            match attribute.key.as_ref() {
                "name" => name = Some(value),
                "type" => tag_type = Some(value),
                "count" => count = value.parse::<u64>().ok(),
                _ => {}
            }
        }

        let Some(name) = name
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty() && value.to_lowercase().starts_with(query))
        else {
            continue;
        };
        let category = tag_type.map(|raw| match raw.as_str() {
            "0" => "general".to_string(),
            "1" => "artist".to_string(),
            "3" => "copyright".to_string(),
            "4" => "character".to_string(),
            "5" => "metadata".to_string(),
            _ => raw,
        });
        suggestions.push(TagSuggestion {
            name,
            category,
            count,
        });
        if suggestions.len() == 10 {
            break;
        }
    }

    Ok(suggestions)
}

#[cfg(debug_assertions)]
fn trace_raw_duplicate_ids(stage: &str, source: &str, tags: &str, page: u32, posts: &[Value]) {
    let mut counts = std::collections::BTreeMap::new();
    for post in posts {
        let id = number_value(&post["id"]);
        if id != 0 {
            *counts.entry(id).or_insert(0usize) += 1;
        }
    }
    for (id, count) in counts.into_iter().filter(|(_, count)| *count > 1) {
        eprintln!(
            "[MIRU duplicate trace] stage={stage} source={source} page={page} tags={tags:?} key={source}:{id} count={count}"
        );
    }
}

#[cfg(not(debug_assertions))]
fn trace_raw_duplicate_ids(_: &str, _: &str, _: &str, _: u32, _: &[Value]) {}

#[cfg(debug_assertions)]
fn trace_duplicate_posts(stage: &str, source: &str, tags: &str, page: u32, posts: &[BooruPost]) {
    let mut counts = std::collections::BTreeMap::new();
    for post in posts {
        if post.id != 0 {
            *counts
                .entry((post.source.as_str(), post.id))
                .or_insert(0usize) += 1;
        }
    }
    for ((provider, id), count) in counts.into_iter().filter(|(_, count)| *count > 1) {
        eprintln!(
            "[MIRU duplicate trace] stage={stage} request_source={source} page={page} tags={tags:?} key={provider}:{id} count={count}"
        );
    }
}

#[cfg(not(debug_assertions))]
fn trace_duplicate_posts(_: &str, _: &str, _: &str, _: u32, _: &[BooruPost]) {}

fn normalize_tag_query(input: &str) -> String {
    let mut seen = std::collections::HashSet::new();
    let mut tokens = Vec::new();
    let mut token = String::new();
    let mut quote = false;
    for character in input.chars() {
        if character == '"' {
            quote = !quote;
            token.push(character);
        } else if !quote && (character.is_whitespace() || character == ',') {
            if !token.is_empty() {
                if seen.insert(token.to_lowercase()) {
                    tokens.push(std::mem::take(&mut token));
                } else {
                    token.clear();
                }
            }
        } else {
            token.push(character);
        }
    }
    if !token.is_empty() && seen.insert(token.to_lowercase()) {
        tokens.push(token);
    }
    tokens.join(" ")
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TagSuggestion {
    name: String,
    category: Option<String>,
    count: Option<u64>,
}

async fn count_tag_query(
    client: &Client,
    config: &booru_config::BooruConfig,
    source: &str,
    tags: &str,
) -> Option<u64> {
    static COUNT_CACHE: std::sync::OnceLock<
        tokio::sync::Mutex<std::collections::HashMap<String, (std::time::Instant, Option<u64>)>>,
    > = std::sync::OnceLock::new();
    let cache =
        COUNT_CACHE.get_or_init(|| tokio::sync::Mutex::new(std::collections::HashMap::new()));
    let cache_key = format!("{source}:{tags}");
    {
        let cache = cache.lock().await;
        if let Some((created, value)) = cache.get(&cache_key) {
            let ttl = if value.is_some() { 600 } else { 60 };
            if created.elapsed() < std::time::Duration::from_secs(ttl) {
                return *value;
            }
        }
    }

    let base = config.base_url.as_str();
    let mut request = match config.adapter.as_str() {
        "danbooru" => client
            .get(format!("{base}/counts/posts.json"))
            .query(&[("tags", tags)]),
        "moebooru" => client
            .get(format!("{base}/post.xml"))
            .query(&[("tags", tags), ("limit", "1")]),
        "gelbooru" => client.get(format!("{base}/index.php")).query(&[
            ("page", "dapi"),
            ("s", "post"),
            ("q", "index"),
            ("limit", "1"),
            ("tags", tags),
        ]),
        "philomena" => client
            .get(format!("{base}/api/v1/json/search/images"))
            .query(&[("q", tags), ("per_page", "1"), ("page", "1")]),
        "booru_on_rails" => client.get(format!("{base}/api/v3/search/posts")).query(&[
            ("q", tags),
            ("per_page", "1"),
            ("page", "1"),
        ]),
        "anime_pictures" => client.get(format!("{base}/api/v3/posts")).query(&[
            ("search_tag", tags),
            ("page", "0"),
            ("posts_per_page", "1"),
            ("lang", "en"),
            ("ldate", "0"),
        ]),
        _ => return None,
    };
    if config.adapter == "gelbooru" && config.auth == "query" {
        // Counts use the same secure credentials as ordinary DAPI searches.
        if let Ok(credentials) = load_source_credentials(source) {
            let user_id = credentials["userId"].as_str().unwrap_or("");
            let api_key = credentials["apiKey"].as_str().unwrap_or("");
            if !user_id.is_empty() {
                request = request.query(&[("user_id", user_id)]);
            }
            if !api_key.is_empty() {
                request = request.query(&[("api_key", api_key)]);
            }
        }
    }

    let provider_key = provider_rate_limit_key(&config);
    let request_key = provider_request_key(&config);
    let provider_lock = provider_request_lock(&request_key).await;
    let _provider_guard = provider_lock.lock().await;
    pace_provider(
        &request_key,
        provider_min_interval_ms(&config),
        &provider_key,
    )
    .await;
    let response = match request.send().await {
        Ok(response) if response.status().is_success() => {
            clear_provider_rate_limit_strikes(&provider_key).await;
            response
        }
        Ok(response) => {
            if response.status().as_u16() == 429 {
                let delay = provider_rate_limit_delay(
                    &provider_key,
                    retry_after_seconds(response.headers()),
                )
                .await;
                set_provider_cooldown(&provider_key, std::time::Duration::from_secs(delay)).await;
                log::warn!(
                    "[MIRU rate limit] source={} group={} cooldown={}s endpoint=tag-count",
                    source,
                    provider_key,
                    delay
                );
            }
            #[cfg(debug_assertions)]
            eprintln!(
                "[MIRU tag count] source={source} HTTP {}",
                response.status()
            );
            cache
                .lock()
                .await
                .insert(cache_key, (std::time::Instant::now(), None));
            return None;
        }
        Err(error) => {
            #[cfg(debug_assertions)]
            eprintln!("[MIRU tag count] source={source} request failed: {error}");
            cache
                .lock()
                .await
                .insert(cache_key, (std::time::Instant::now(), None));
            return None;
        }
    };

    let count = match config.adapter.as_str() {
        "danbooru" => response.json::<Value>().await.ok().and_then(|payload| {
            payload
                .get("counts")
                .and_then(|value| value.get("posts"))
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
        }),
        "philomena" | "booru_on_rails" => response.json::<Value>().await.ok().and_then(|payload| {
            payload
                .get("total")
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
        }),
        "anime_pictures" => response.json::<Value>().await.ok().and_then(|payload| {
            payload
                .get("posts_count")
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
        }),
        "moebooru" | "gelbooru" => response.text().await.ok().and_then(|body| {
            let root_start = body.find("<posts")?;
            let root_end = body[root_start..].find('>')? + root_start;
            let root = &body[root_start..root_end];
            let count_start = root.find("count=")? + "count=".len();
            let quote = root.as_bytes().get(count_start).copied()?;
            if quote != b'"' {
                return None;
            }
            let value_start = count_start + 1;
            let value_end = root[value_start..].find('"')? + value_start;
            root[value_start..value_end].parse().ok()
        }),
        _ => None,
    };

    #[cfg(debug_assertions)]
    if count.is_none() {
        eprintln!("[MIRU tag count] source={source} could not parse count for tags={tags:?}");
    }
    cache
        .lock()
        .await
        .insert(cache_key, (std::time::Instant::now(), count));
    count
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct UserSuggestion {
    name: String,
}

#[tauri::command]
async fn autocomplete_users(
    app: AppHandle,
    source: String,
    query: String,
) -> Result<Vec<UserSuggestion>, String> {
    if source != "All" && source != "Danbooru" {
        return Ok(Vec::new());
    }
    let query = query.trim();
    if query.chars().count() < 2
        || query.len() > 64
        || !query
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '-')
    {
        return Ok(Vec::new());
    }

    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = manager.build_booru_client(&wireguard, &app.state::<dns::DnsManager>())?;
    let pattern = format!("{query}*");
    let response = client
        .get("https://danbooru.donmai.us/users.json")
        .query(&[
            ("search[name_matches]", pattern.as_str()),
            ("limit", "10"),
            ("search[order]", "name"),
        ])
        .header(reqwest::header::ACCEPT, "application/json")
        .send()
        .await
        .map_err(|error| format!("Danbooru user autocomplete request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Danbooru user autocomplete returned an error: {error}"))?;
    let users: Vec<Value> = response
        .json()
        .await
        .map_err(|error| format!("Could not read Danbooru user suggestions: {error}"))?;
    Ok(users
        .into_iter()
        .filter_map(|user| {
            let name = user.get("name").and_then(Value::as_str)?.trim();
            if name.is_empty() {
                None
            } else {
                Some(UserSuggestion {
                    name: name.to_string(),
                })
            }
        })
        .collect())
}

fn parse_gelbooru_tag_suggestions(body: &str, query: &str) -> Result<Vec<TagSuggestion>, String> {
    if let Ok(payload) = serde_json::from_str::<Value>(body) {
        let entries = payload
            .as_array()
            .or_else(|| payload.get("tag").and_then(Value::as_array));
        if let Some(entries) = entries {
            let mut suggestions = Vec::new();
            for entry in entries.iter().take(10) {
                let name = entry
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .trim();
                if name.is_empty() || !name.to_lowercase().starts_with(query) {
                    continue;
                }
                let category = entry
                    .get("type")
                    .or_else(|| entry.get("category"))
                    .map(|value| {
                        value
                            .as_str()
                            .map(str::to_string)
                            .unwrap_or_else(|| value.to_string())
                    });
                let count = entry
                    .get("count")
                    .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()));
                suggestions.push(TagSuggestion {
                    name: name.to_string(),
                    category,
                    count,
                });
            }
            return Ok(suggestions);
        }
    }
    parse_dapi_tag_suggestions(body, query)
}

#[tauri::command]
async fn autocomplete_tags(
    app: AppHandle,
    source: String,
    query: String,
    context_tags: Vec<String>,
) -> Result<Vec<TagSuggestion>, String> {
    let query = query.trim().to_lowercase();
    if query.chars().count() < 2 {
        return Ok(Vec::new());
    }
    if query.len() > 64
        || !query
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '-')
    {
        return Ok(Vec::new());
    }

    static TAG_AUTOCOMPLETE_CACHE: std::sync::OnceLock<
        tokio::sync::Mutex<
            std::collections::HashMap<String, (std::time::Instant, Vec<TagSuggestion>)>,
        >,
    > = std::sync::OnceLock::new();
    let tag_cache = TAG_AUTOCOMPLETE_CACHE
        .get_or_init(|| tokio::sync::Mutex::new(std::collections::HashMap::new()));
    let cache_key = format!("{}:{}:{}", source, query, context_tags.join("\u{1f}"));
    {
        let cache = tag_cache.lock().await;
        if let Some((created, suggestions)) = cache.get(&cache_key) {
            if created.elapsed() < std::time::Duration::from_secs(120) {
                return Ok(suggestions.clone());
            }
        }
    }

    let config_dir = app
        .path()
        .app_config_dir()
        .ok()
        .map(|path| path.join("boorus"));
    let config = match booru_config::load(&source, config_dir.as_deref()) {
        Ok(config) => config,
        Err(_) => return Ok(Vec::new()),
    };
    if !config
        .capabilities
        .iter()
        .any(|capability| capability == "Tag Autocomplete")
    {
        return Ok(Vec::new());
    }
    let credentials = if config.credentials.is_empty() {
        serde_json::json!({})
    } else {
        load_source_credentials(&source).unwrap_or_else(|_| serde_json::json!({}))
    };
    for field in &config.required_credentials {
        if credentials
            .get(field)
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty()
        {
            return Err(format!(
                "{} requires {}. Configure it in Sources.",
                source, field
            ));
        }
    }
    let base = config.base_url.as_str();
    let is_danbooru = config.adapter == "danbooru";
    let is_safebooru = source == "Safebooru";
    let is_xbooru = source == "Xbooru";

    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = manager.build_booru_client(&wireguard, &app.state::<dns::DnsManager>())?;
    let mut suggestions = Vec::new();
    let provider_key = provider_rate_limit_key(&config);
    let request_key = provider_request_key(&config);
    let provider_lock = provider_request_lock(&request_key).await;
    let _provider_guard = provider_lock.lock().await;
    pace_provider(
        &request_key,
        if config.adapter == "booru_on_rails" {
            1000
        } else {
            config.rate_limit_ms
        },
        &provider_key,
    )
    .await;
    static AUTOCOMPLETE_REQUESTS: std::sync::OnceLock<tokio::sync::Semaphore> =
        std::sync::OnceLock::new();
    let permits = AUTOCOMPLETE_REQUESTS.get_or_init(|| tokio::sync::Semaphore::new(4));
    let _permit = permits
        .acquire()
        .await
        .map_err(|_| "Autocomplete request queue is unavailable.".to_string())?;

    if source == "Wallpaper Engine" {
        return steam_workshop::autocomplete_tags(&client, &query).await;
    }

    if config.adapter == "anime_pictures" {
        // The public Anime-Pictures API currently exposes tag listing but no confirmed
        // prefix-search endpoint. Keep search counts working without inventing suggestions.
        return Ok(Vec::new());
    } else if config.adapter == "philomena" || config.adapter == "booru_on_rails" {
        let pattern = format!("{query}*");
        let endpoint = if config.adapter == "philomena" {
            "/api/v1/json/search/tags"
        } else {
            "/api/v3/search/tags"
        };
        let response = client
            .get(format!("{base}{endpoint}"))
            .query(&[("q", pattern.as_str()), ("per_page", "10")])
            .header(reqwest::header::ACCEPT, "application/json")
            .send()
            .await
            .map_err(|error| format!("{} tag autocomplete request failed: {error}", source))?
            .error_for_status()
            .map_err(|error| format!("{} tag autocomplete returned an error: {error}", source))?;
        let payload: Value = response
            .json()
            .await
            .map_err(|error| format!("Could not read {} tag suggestions: {error}", source))?;
        let entries = payload
            .get("tags")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for entry in entries {
            let name = first_string(&entry, &["name", "value"]).trim().to_string();
            if name.is_empty() || !name.to_lowercase().starts_with(&query) {
                continue;
            }
            let category = entry
                .get("category")
                .and_then(Value::as_str)
                .map(str::to_string);
            let count = ["images", "posts"].iter().find_map(|key| {
                entry
                    .get(*key)
                    .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
            });
            suggestions.push(TagSuggestion {
                name,
                category,
                count,
            });
            if suggestions.len() == 10 {
                break;
            }
        }
    } else if is_xbooru {
        // Use Xbooru's Gelbooru-compatible DAPI tag list, including post counts.
        let pattern = format!("{query}%");
        let response = client
            .get(format!("{base}/index.php"))
            .query(&[
                ("page", "dapi"),
                ("s", "tag"),
                ("q", "index"),
                ("limit", "10"),
                ("name_pattern", pattern.as_str()),
                ("orderby", "count"),
                ("order", "DESC"),
            ])
            .send()
            .await
            .map_err(|error| format!("Xbooru tag autocomplete request failed: {error}"))?
            .error_for_status()
            .map_err(|error| format!("Xbooru tag autocomplete returned an error: {error}"))?;
        let body = response
            .text()
            .await
            .map_err(|error| format!("Could not read Xbooru tag suggestions: {error}"))?;
        suggestions = parse_dapi_tag_suggestions(&body, &query)?;
    } else if config.adapter == "gelbooru" && !is_safebooru {
        let pattern = format!("{query}%");
        let mut request = client.get(format!("{base}/index.php")).query(&[
            ("page", "dapi"),
            ("s", "tag"),
            ("q", "index"),
            ("json", "1"),
            ("limit", "10"),
            ("name_pattern", pattern.as_str()),
            ("orderby", "count"),
            ("order", "DESC"),
        ]);
        if config.auth == "query" {
            let user_id = credentials["userId"].as_str().unwrap_or("");
            let api_key = credentials["apiKey"].as_str().unwrap_or("");
            if !user_id.is_empty() {
                request = request.query(&[("user_id", user_id)]);
            }
            if !api_key.is_empty() {
                request = request.query(&[("api_key", api_key)]);
            }
        }
        let response = request
            .send()
            .await
            .map_err(|error| format!("Gelbooru tag autocomplete request failed: {error}"))?
            .error_for_status()
            .map_err(|error| format!("Gelbooru tag autocomplete returned an error: {error}"))?;
        let body = response
            .text()
            .await
            .map_err(|error| format!("Could not read Gelbooru tag suggestions: {error}"))?;
        suggestions = parse_gelbooru_tag_suggestions(&body, &query)?;
    } else if is_safebooru {
        // Safebooru's Gelbooru-style tag browser exposes prefix suggestions
        // as links on its tag-list page rather than a JSON autocomplete API.
        let response = client
            .get(format!("{base}/index.php"))
            .query(&[
                ("page", "tags"),
                ("s", "list"),
                ("tags", format!("{query}*").as_str()),
                ("sort", "desc"),
                ("order_by", "index_count"),
            ])
            .send()
            .await
            .map_err(|error| format!("Tag autocomplete request failed: {error}"))?
            .error_for_status()
            .map_err(|error| format!("Tag autocomplete returned an error: {error}"))?;

        let body = response
            .text()
            .await
            .map_err(|error| format!("Could not read Safebooru tag suggestions: {error}"))?;

        // Safebooru can emit relative or absolute post-list links, and HTML
        // encodes query separators as &amp;. Parse href query parameters
        // instead of depending on one exact serialized URL prefix.
        let mut remaining = body.as_str();
        while suggestions.len() < 10 {
            let Some(href_start) = remaining.find("href=") else {
                break;
            };
            remaining = &remaining[href_start + "href=".len()..];
            let Some(quote) = remaining.as_bytes().first().copied() else {
                break;
            };
            if quote != b'"' && quote != b'\'' {
                continue;
            }
            remaining = &remaining[1..];
            let Some(href_end) = remaining.find(quote as char) else {
                break;
            };
            let href = remaining[..href_end].replace("&amp;", "&");
            remaining = &remaining[href_end + 1..];

            let Some((_, query_string)) = href.split_once('?') else {
                continue;
            };
            let params: std::collections::HashMap<&str, &str> = query_string
                .split('&')
                .filter_map(|part| part.split_once('='))
                .collect();
            if params.get("page") != Some(&"post") || params.get("s") != Some(&"list") {
                continue;
            }
            let Some(raw_name) = params.get("tags") else {
                continue;
            };
            let raw_name = raw_name.split('&').next().unwrap_or("");
            let name = raw_name
                .replace('+', "_")
                .replace("%20", "_")
                .replace("%2F", "/")
                .replace("%2f", "/")
                .replace("%3A", ":")
                .replace("%3a", ":");
            if name.starts_with(&query)
                && name != "all"
                && name != "order:random"
                && name != "translation_request"
                && !suggestions
                    .iter()
                    .any(|item: &TagSuggestion| item.name == name)
            {
                suggestions.push(TagSuggestion {
                    name,
                    category: None,
                    count: None,
                });
            }
        }
    } else {
        let mut request = if is_danbooru {
            client.get(format!("{base}/autocomplete.json")).query(&[
                ("search[type]", "tag_query"),
                ("search[query]", query.as_str()),
                ("limit", "10"),
            ])
        } else {
            let pattern = format!("{query}*");
            client.get(format!("{base}/tag.json")).query(&[
                ("name", pattern.as_str()),
                ("limit", "10"),
                ("order", "count"),
            ])
        };
        if config.auth == "basic" {
            let username = credentials["username"].as_str().unwrap_or("");
            let secret = credentials["password"]
                .as_str()
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| credentials["apiKey"].as_str().unwrap_or(""));
            if !username.is_empty() && !secret.is_empty() {
                let encoded = base64::engine::general_purpose::STANDARD
                    .encode(format!("{username}:{secret}"));
                request =
                    request.header(reqwest::header::AUTHORIZATION, format!("Basic {encoded}"));
            }
        } else if config.auth == "moebooru" {
            let username = credentials["username"].as_str().unwrap_or("");
            let password_hash = credentials["apiKey"].as_str().unwrap_or("");
            if !username.is_empty() {
                request = request.query(&[("login", username)]);
            }
            if !password_hash.is_empty() {
                request = request.query(&[("password_hash", password_hash)]);
            }
        }

        let response = request
            .header(reqwest::header::ACCEPT, "application/json")
            .send()
            .await
            .map_err(|error| format!("Tag autocomplete request failed: {error}"))?
            .error_for_status()
            .map_err(|error| format!("Tag autocomplete returned an error: {error}"))?;

        let payload: Value = response
            .json()
            .await
            .map_err(|error| format!("Could not read tag suggestions: {error}"))?;
        let entries = payload
            .as_array()
            .ok_or_else(|| "Tag autocomplete returned an unexpected response.".to_string())?;

        for entry in entries {
            let name = entry
                .get("value")
                .and_then(Value::as_str)
                .or_else(|| entry.get("name").and_then(Value::as_str))
                .unwrap_or("")
                .trim();
            if name.is_empty() || !name.to_lowercase().starts_with(&query) {
                continue;
            }
            let category = entry
                .get("category")
                .or_else(|| entry.get("type"))
                .map(|value| {
                    value
                        .as_str()
                        .map(str::to_string)
                        .unwrap_or_else(|| value.to_string())
                });
            let count = entry
                .get("count")
                .or_else(|| entry.get("post_count"))
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()));
            suggestions.push(TagSuggestion {
                name: name.to_string(),
                category,
                count,
            });
            if suggestions.len() == 10 {
                break;
            }
        }
    }

    // Release the provider slot before optional count lookups, which acquire it again.
    drop(_provider_guard);

    let context: Vec<String> = context_tags
        .into_iter()
        .map(|tag| tag.trim().to_string())
        .filter(|tag| !tag.is_empty() && tag.len() <= 128)
        .collect();

    let source_ref = source.as_str();
    // Xbooru includes an exact post count on every tag in its DAPI response.
    // Do not issue three extra post-count requests for those suggestions.
    // For other providers, enrich the strongest suggestions where supported.
    if !is_xbooru {
        for suggestion in suggestions
            .iter_mut()
            .filter(|suggestion| suggestion.count.is_none())
            .take(3)
        {
            let mut tags = context.clone();
            if !tags
                .iter()
                .any(|tag| tag.eq_ignore_ascii_case(&suggestion.name))
            {
                tags.push(suggestion.name.clone());
            }
            let query = tags.join(" ");
            if let Some(count) = count_tag_query(&client, &config, source_ref, &query).await {
                suggestion.count = Some(count);
            }
        }
    }
    tag_cache
        .lock()
        .await
        .insert(cache_key, (std::time::Instant::now(), suggestions.clone()));
    Ok(suggestions)
}

fn provider_rate_limit_key(config: &booru_config::BooruConfig) -> String {
    config.base_url.to_ascii_lowercase()
}

fn provider_request_key(config: &booru_config::BooruConfig) -> String {
    config.base_url.to_ascii_lowercase()
}

fn provider_min_interval_ms(config: &booru_config::BooruConfig) -> u64 {
    config.rate_limit_ms
}

fn retry_after_seconds(headers: &reqwest::header::HeaderMap) -> Option<u64> {
    if let Some(seconds) = headers
        .get(reqwest::header::RETRY_AFTER)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.trim().parse::<u64>().ok())
    {
        return Some(seconds.clamp(1, 900));
    }
    None
}

fn provider_rate_limit_strikes()
-> &'static tokio::sync::Mutex<std::collections::HashMap<String, u32>> {
    static STRIKES: std::sync::OnceLock<
        tokio::sync::Mutex<std::collections::HashMap<String, u32>>,
    > = std::sync::OnceLock::new();
    STRIKES.get_or_init(|| tokio::sync::Mutex::new(std::collections::HashMap::new()))
}

async fn provider_rate_limit_delay(source_key: &str, server_delay: Option<u64>) -> u64 {
    let mut strikes = provider_rate_limit_strikes().lock().await;
    let count = strikes.entry(source_key.to_string()).or_insert(0);
    *count = count.saturating_add(1);
    let fallback = 60_u64
        .saturating_mul(1_u64 << (*count).saturating_sub(1).min(4))
        .min(900);
    server_delay.unwrap_or(fallback).clamp(1, 900)
}

async fn clear_provider_rate_limit_strikes(source_key: &str) {
    provider_rate_limit_strikes()
        .lock()
        .await
        .remove(source_key);
}
async fn provider_request_lock(source_key: &str) -> std::sync::Arc<tokio::sync::Mutex<()>> {
    static PROVIDER_LOCKS: std::sync::OnceLock<
        tokio::sync::Mutex<
            std::collections::HashMap<String, std::sync::Arc<tokio::sync::Mutex<()>>>,
        >,
    > = std::sync::OnceLock::new();
    let locks =
        PROVIDER_LOCKS.get_or_init(|| tokio::sync::Mutex::new(std::collections::HashMap::new()));
    let mut locks = locks.lock().await;
    locks
        .entry(source_key.to_string())
        .or_insert_with(|| std::sync::Arc::new(tokio::sync::Mutex::new(())))
        .clone()
}

fn provider_cooldowns()
-> &'static tokio::sync::Mutex<std::collections::HashMap<String, std::time::Instant>> {
    static PROVIDER_COOLDOWNS: std::sync::OnceLock<
        tokio::sync::Mutex<std::collections::HashMap<String, std::time::Instant>>,
    > = std::sync::OnceLock::new();
    PROVIDER_COOLDOWNS.get_or_init(|| tokio::sync::Mutex::new(std::collections::HashMap::new()))
}

async fn set_provider_cooldown(source: &str, duration: std::time::Duration) {
    let cooldowns = provider_cooldowns();
    let until = std::time::Instant::now() + duration;
    let mut cooldowns = cooldowns.lock().await;
    let entry = cooldowns.entry(source.to_string()).or_insert(until);
    *entry = (*entry).max(until);
}

async fn pace_provider(source: &str, interval_ms: u64, cooldown_source: &str) {
    static PROVIDER_NEXT: std::sync::OnceLock<
        tokio::sync::Mutex<std::collections::HashMap<String, std::time::Instant>>,
    > = std::sync::OnceLock::new();
    let next_requests =
        PROVIDER_NEXT.get_or_init(|| tokio::sync::Mutex::new(std::collections::HashMap::new()));
    let cooldowns = provider_cooldowns();
    let now = std::time::Instant::now();
    let cooldown_until = cooldowns
        .lock()
        .await
        .get(cooldown_source)
        .copied()
        .unwrap_or(now);
    let delay = {
        let mut next_requests = next_requests.lock().await;
        let start_at = next_requests
            .get(source)
            .copied()
            .unwrap_or(now)
            .max(now)
            .max(cooldown_until);
        next_requests.insert(
            source.to_string(),
            start_at + std::time::Duration::from_millis(interval_ms),
        );
        start_at.saturating_duration_since(now)
    };
    if !delay.is_zero() {
        tokio::time::sleep(delay).await;
    }
}

async fn fetch_source(
    client: &Client,
    source: &str,
    tags: &str,
    page: u32,
    options: std::collections::HashMap<String, String>,
    nsfw: bool,
    config_dir: Option<&std::path::Path>,
) -> Result<ProviderSearch, String> {
    if source == "Wallpaper Engine" {
        return steam_workshop::fetch_source(client, tags, page, nsfw).await;
    }

    let config = booru_config::load(source, config_dir)?;
    if config.adapter == "steam" {
        return steam_workshop::fetch_source(client, tags, page, nsfw).await;
    }
    let adapter = booru_adapters::ProviderAdapter::new(source, &config)?;
    let base = config.base_url.as_str();
    let endpoint = config.posts_path.as_str();
    let api_type = adapter.kind();
    let url = format!("{base}{endpoint}");
    let provider_tags = adapter.provider_tags(tags)?;

    let credentialled = !config.credentials.is_empty();
    let credentials = if credentialled {
        load_source_credentials(source)?
    } else {
        serde_json::json!({})
    };
    for field in &config.required_credentials {
        if credentials
            .get(field)
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty()
        {
            return Err(format!(
                "{} requires {}. Configure it in Sources.",
                source, field
            ));
        }
    }
    if source == "Rule34"
        && (credentials["userId"].as_str().unwrap_or("").is_empty()
            || credentials["apiKey"].as_str().unwrap_or("").is_empty())
    {
        return Err("Rule34 requires a User ID and API key. Configure them in Sources.".into());
    }
    if source == "Gelbooru"
        && (credentials["userId"].as_str().unwrap_or("").is_empty()
            || credentials["apiKey"].as_str().unwrap_or("").is_empty())
    {
        return Err("Gelbooru requires a User ID and API key. Configure them in Sources.".into());
    }
    let params = adapter.query_params(&provider_tags, page, &options, nsfw);

    let mut request = client
        .get(&url)
        .query(&params)
        .header(
            reqwest::header::USER_AGENT,
            concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (desktop booru client)"
            ),
        )
        .header(
            reqwest::header::ACCEPT,
            "application/json, text/javascript, */*; q=0.01",
        );

    if config.auth == "moebooru" {
        let username = credentials["username"].as_str().unwrap_or("");
        let password_hash = credentials["apiKey"].as_str().unwrap_or("");
        if !username.is_empty() {
            request = request.query(&[("login", username)]);
        }
        if !password_hash.is_empty() {
            request = request.query(&[("password_hash", password_hash)]);
        }
    } else if config.auth == "query" && api_type != "wallhaven" && source != "Xbooru" {
        let uid = credentials["userId"].as_str().unwrap_or("");
        let key = credentials["apiKey"].as_str().unwrap_or("");
        if !uid.is_empty() {
            request = request.query(&[("user_id", uid)]);
        }
        if !key.is_empty() {
            request = request.query(&[("api_key", key)]);
        }
    }
    if config.auth == "basic" {
        let username = credentials["username"].as_str().unwrap_or("");
        let secret = credentials["password"]
            .as_str()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| credentials["apiKey"].as_str().unwrap_or(""));
        if !username.is_empty() && !secret.is_empty() {
            let encoded =
                base64::engine::general_purpose::STANDARD.encode(format!("{username}:{secret}"));
            request = request.header(reqwest::header::AUTHORIZATION, format!("Basic {encoded}"));
        }
    }
    if api_type == "wallhaven" {
        let key = credentials["apiKey"].as_str().unwrap_or("");
        if !key.is_empty() {
            request = request.query(&[("apikey", key)]);
        }
    }

    if config.referer {
        request = request.header(reqwest::header::REFERER, format!("{base}/"));
    }

    let provider_key = provider_rate_limit_key(&config);
    let request_key = provider_request_key(&config);
    let provider_lock = provider_request_lock(&request_key).await;
    let _provider_guard = provider_lock.lock().await;
    // Keep request pacing and rate-limit cooldowns scoped to each API host.
    pace_provider(
        &request_key,
        provider_min_interval_ms(&config),
        &provider_key,
    )
    .await;
    static REQUESTS: std::sync::OnceLock<tokio::sync::Semaphore> = std::sync::OnceLock::new();
    let permits = REQUESTS.get_or_init(|| tokio::sync::Semaphore::new(4));
    let _permit = permits
        .acquire()
        .await
        .map_err(|_| "Provider request queue is unavailable.".to_string())?;
    let retry_request = request.try_clone();
    let response = match request.send().await {
        Ok(response)
            if response.status().is_server_error()
                && !(source == "e621" && response.status().as_u16() == 503) =>
        {
            log::warn!(
                "[MIRU retry] source={} transient HTTP {}; retrying once",
                source,
                response.status()
            );
            tokio::time::sleep(std::time::Duration::from_millis(400)).await;
            match retry_request {
                Some(retry) => retry.send().await.map_err(|_| {
                    format!("{source}: provider retry failed. Check your network connection.")
                })?,
                None => response,
            }
        }
        Ok(response) => response,
        Err(_) => {
            tokio::time::sleep(std::time::Duration::from_millis(300)).await;
            match retry_request {
                Some(retry) => retry.send().await.map_err(|_| {
                    format!("{source}: could not reach the provider after one retry.")
                })?,
                None => {
                    return Err(
                        "Could not reach the provider. Check your network connection.".into(),
                    );
                }
            }
        }
    };

    if !response.status().is_success() {
        let status = response.status();
        if status.as_u16() == 401 {
            return Err(
                "Authentication failed. Check the saved credentials and provider access settings."
                    .into(),
            );
        }
        if status.as_u16() == 403 {
            return Err(
                "Provider denied access. Check authentication and User-Agent requirements.".into(),
            );
        }
        if status.as_u16() == 429 || (source == "e621" && status.as_u16() == 503) {
            let server_delay = retry_after_seconds(response.headers());
            let retry_seconds = provider_rate_limit_delay(&provider_key, server_delay).await;
            set_provider_cooldown(&provider_key, std::time::Duration::from_secs(retry_seconds))
                .await;
            log::warn!(
                "[MIRU rate limit] source={} group={} cooldown={}s server_retry_after={:?}",
                source,
                provider_key,
                retry_seconds,
                server_delay
            );
            return Err(format!(
                "Provider rate limit reached. MIRU will pause this API family for {retry_seconds} seconds."
            ));
        }
        return Err(format!("Provider returned HTTP {status}."));
    }

    clear_provider_rate_limit_strikes(&provider_key).await;
    let status = response.status();
    // A number of booru APIs expose their result count as a response header
    // even when their JSON payload has no pagination metadata.
    let header_total_count = response
        .headers()
        .get("x-total-count")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<u64>().ok());
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("unknown")
        .to_string();

    let body = response
        .text()
        .await
        .map_err(|e| format!("{source}: Failed to read response body: {e}"))?;

    let data: Value = parse_provider_json(&body, source)
        .map_err(|error| format!("{error} (HTTP {status}, Content-Type: {content_type})"))?;

    if data.is_object()
        && !["post", "data", "posts", "images"]
            .iter()
            .any(|key| data.get(*key).is_some())
    {
        return Err(format!("{source}: API returned an unexpected JSON object."));
    }
    if let Some(message) = data.as_str() {
        if message.to_lowercase().contains("auth") || message.to_lowercase().contains("api key") {
            return Err("Authentication required or credentials rejected.".into());
        }
        return Err("Provider returned an API error instead of post data.".into());
    }
    if data.get("success").and_then(Value::as_bool) == Some(false) {
        return Err("Provider reported an API search error.".into());
    }

    let posts = if adapter.is_bing() {
        data.get("images")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    } else {
        extract_posts(data.clone())
    };
    trace_raw_duplicate_ids("raw-api", source, tags, page, &posts);

    let normalized_posts: Vec<BooruPost> = posts
        .iter()
        .filter_map(|post| {
            if adapter.is_bing() {
                let stable = format!(
                    "{}:{}",
                    string_value(&post["startdate"]),
                    first_string(post, &["url", "urlbase"])
                );
                let mut hasher = std::collections::hash_map::DefaultHasher::new();
                stable.hash(&mut hasher);
                let id = hasher.finish();
                let full = first_string(post, &["url"]);
                let full = if full.starts_with("http") {
                    full
                } else {
                    format!("https://www.bing.com{full}")
                };
                let thumb = full.clone();
                return Some(BooruPost {
                    id,
                    source_id: Some(string_value(&post["startdate"])),
                    source: source.into(),
                    title: None,
                    post_url: first_string(post, &["copyrightlink"]),
                    image_url: full.clone(),
                    sample_url: full.clone(),
                    preview_url: thumb,
                    tags: Vec::new(),
                    rating: "safe".into(),
                    score: 0,
                    artist: first_string(post, &["copyright"]),
                    width: 0,
                    height: 0,
                    file_type: media_extension(&full),
                    media_kind: media_kind(&media_extension(&full)),
                    tag_categories: None,
                    md5: None,
                    colors: None,
                    created_at: Some(post["startdate"].clone()),
                    file_size: None,
                    description: None,
                    download_url: None,
                });
            }
            normalize_with_config(post, source, base, &config)
        })
        .collect();
    trace_duplicate_posts(
        "normalized-provider-results",
        source,
        tags,
        page,
        &normalized_posts,
    );
    let pagination = adapter.pagination(
        &data,
        header_total_count,
        posts.len(),
        normalized_posts.len(),
        page,
    );
    #[cfg(debug_assertions)]
    eprintln!(
        "[MIRU pagination] source={} page={} raw={} normalized={} page_size={} has_more={}",
        source,
        page,
        posts.len(),
        normalized_posts.len(),
        config.page_size,
        pagination.has_more
    );

    Ok(ProviderSearch {
        posts: normalized_posts,
        pagination,
    })
}

const APP_PIN_ITERATIONS: std::num::NonZeroU32 = match std::num::NonZeroU32::new(600_000) {
    Some(value) => value,
    None => unreachable!(),
};

fn app_pin_entry() -> Result<Entry, String> {
    credential_entry("app-pin").map_err(|error| format!("Secure PIN storage unavailable: {error}"))
}

fn app_pin_attempts_entry() -> Result<Entry, String> {
    credential_entry("app-pin-attempts")
        .map_err(|error| format!("Secure PIN attempt storage unavailable: {error}"))
}

fn app_pin_attempts() -> Result<(u32, u64), String> {
    match app_pin_attempts_entry()?.get_password() {
        Ok(value) => {
            let mut parts = value.split(':');
            let failures = parts
                .next()
                .and_then(|value| value.parse::<u32>().ok())
                .ok_or("Saved PIN attempt data is invalid.")?;
            let lockout_until = parts
                .next()
                .and_then(|value| value.parse::<u64>().ok())
                .ok_or("Saved PIN lockout data is invalid.")?;
            if parts.next().is_some() {
                return Err("Saved PIN attempt data is invalid.".into());
            }
            Ok((failures, lockout_until))
        }
        Err(keyring::Error::NoEntry) => Ok((0, 0)),
        Err(error) => Err(format!("Could not read PIN attempt data: {error}")),
    }
}

fn clear_app_pin_attempts() -> Result<(), String> {
    match app_pin_attempts_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not reset PIN attempt data: {error}")),
    }
}

fn record_failed_app_pin_attempt() -> Result<(), String> {
    let (failures, _) = app_pin_attempts()?;
    let failures = failures.saturating_add(1);
    let lockout_until = if failures >= 5 {
        let exponent = (failures - 5).min(5);
        let delay = (30u64.saturating_mul(1u64 << exponent)).min(900);
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
            .saturating_add(delay)
    } else {
        0
    };
    app_pin_attempts_entry()?
        .set_password(&format!("{failures}:{lockout_until}"))
        .map_err(|error| format!("Could not update PIN attempt protection: {error}"))?;
    Ok(())
}

fn validate_app_pin(pin: &str) -> Result<(), String> {
    if pin.len() != 4 || !pin.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err("PIN must contain exactly four digits.".into());
    }
    Ok(())
}

fn derive_app_pin(pin: &str, salt: &[u8]) -> [u8; 32] {
    let mut hash = [0u8; 32];
    ring::pbkdf2::derive(
        ring::pbkdf2::PBKDF2_HMAC_SHA256,
        APP_PIN_ITERATIONS,
        salt,
        pin.as_bytes(),
        &mut hash,
    );
    hash
}

#[tauri::command]
async fn app_pin_status() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "linux")]
        {
            use dbus_secret_service::{EncryptionType, SecretService};

            // Explicitly ask Secret Service to unlock its default (Login) collection.
            // Bound the prompt so a missing desktop prompter cannot hang MIRU forever.
            let service = SecretService::connect_with_max_prompt_timeout(
                EncryptionType::Plain,
                120,
            )
            .map_err(|error| format!("Could not connect to Linux secure storage: {error}"))?;
            let login_collection = service
                .get_default_collection()
                .map_err(|error| format!("Could not access the Login keyring: {error}"))?;
            login_collection
                .ensure_unlocked()
                .map_err(|error| format!(
                    "The Linux Login keyring could not be unlocked. Unlock it and try again: {error}"
                ))?;
        }

        match app_pin_entry()?.get_password() {
            Ok(_) => Ok(true),
            Err(keyring::Error::NoEntry) => Ok(false),
            Err(error) => Err(format!("Could not check app PIN: {error}")),
        }
    })
    .await
    .map_err(|error| format!("Could not check app PIN: {error}"))?
}

#[tauri::command]
fn app_pin_set(pin: String) -> Result<(), String> {
    validate_app_pin(&pin)?;
    let mut salt = [0u8; 16];
    ring::rand::SystemRandom::new()
        .fill(&mut salt)
        .map_err(|_| "Could not generate secure PIN salt.".to_string())?;
    let hash = derive_app_pin(&pin, &salt);
    let encoded = format!(
        "v1:{}:{}",
        base64::engine::general_purpose::STANDARD_NO_PAD.encode(salt),
        base64::engine::general_purpose::STANDARD_NO_PAD.encode(hash),
    );
    app_pin_entry()?
        .set_password(&encoded)
        .map_err(|error| format!("Could not save PIN securely: {error}"))?;
    clear_app_pin_attempts()?;
    Ok(())
}

#[tauri::command]
async fn app_pin_verify(pin: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        validate_app_pin(&pin)?;
        let (_, lockout_until) = app_pin_attempts()?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        if lockout_until > now {
            return Err(format!(
                "Too many incorrect PIN attempts. Try again in {} seconds.",
                lockout_until - now
            ));
        }
        let stored = app_pin_entry()?
            .get_password()
            .map_err(|error| format!("Could not retrieve saved PIN: {error}"))?;
        let mut parts = stored.split(':');
        if parts.next() != Some("v1") {
            return Err("Saved PIN data is invalid. Remove and configure the PIN again.".into());
        }
        let salt = base64::engine::general_purpose::STANDARD_NO_PAD
            .decode(parts.next().ok_or("Saved PIN data is incomplete.")?)
            .map_err(|_| "Saved PIN salt is invalid.".to_string())?;
        let expected = base64::engine::general_purpose::STANDARD_NO_PAD
            .decode(parts.next().ok_or("Saved PIN data is incomplete.")?)
            .map_err(|_| "Saved PIN hash is invalid.".to_string())?;
        if parts.next().is_some() || salt.len() != 16 || expected.len() != 32 {
            return Err("Saved PIN data is invalid.".into());
        }
        let actual = derive_app_pin(&pin, &salt);
        // Both hashes are validated as 32 bytes above. Compare every byte without early exit.
        let difference = actual
            .iter()
            .zip(expected.iter())
            .fold(0u8, |diff, (a, b)| diff | (a ^ b));
        let valid = difference == 0;
        if valid {
            clear_app_pin_attempts()?;
        } else {
            record_failed_app_pin_attempt()?;
        }
        Ok(valid)
    })
    .await
    .map_err(|error| format!("Could not verify app PIN: {error}"))?
}

#[tauri::command]
fn app_pin_remove() -> Result<(), String> {
    match app_pin_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => clear_app_pin_attempts(),
        Err(error) => Err(format!("Could not remove saved PIN: {error}")),
    }
}

fn source_keyring(source: &str) -> Result<Entry, String> {
    credential_entry(&format!("source-{source}"))
        .map_err(|e| format!("Secure credential storage unavailable: {e}"))
}

fn credential_entry(user: &str) -> Result<Entry, keyring::Error> {
    // Entry::new uses the default iOS keychain and keeps MIRU's service name.
    Entry::new("miru", user)
}

fn load_source_credentials(source: &str) -> Result<Value, String> {
    let entry = source_keyring(source)?;
    match entry.get_password() {
        Ok(value) => {
            serde_json::from_str(&value).map_err(|_| "Saved credentials could not be read.".into())
        }
        Err(keyring::Error::NoEntry) => Ok(serde_json::json!({})),
        Err(error) => Err(format!("Could not read secure credentials: {error}")),
    }
}

#[tauri::command]
fn source_credentials_store(source: String, credentials: Value) -> Result<(), String> {
    let entry = source_keyring(&source)?;
    let mut merged = load_source_credentials(&source)?;
    if let (Some(existing), Some(incoming)) = (merged.as_object_mut(), credentials.as_object()) {
        for (key, value) in incoming {
            if !value.as_str().unwrap_or("").trim().is_empty() {
                existing.insert(key.clone(), value.clone());
            }
        }
    }
    let serialized = serde_json::to_string(&merged)
        .map_err(|_| "Could not prepare credentials for secure storage.".to_string())?;
    entry
        .set_password(&serialized)
        .map_err(|e| format!("Could not save credentials securely: {e}"))?;
    let verify = source_keyring(&source)?;
    if verify
        .get_password()
        .map_err(|e| format!("Could not verify secure credentials: {e}"))?
        != serialized
    {
        return Err("Secure credential storage verification failed.".into());
    }
    Ok(())
}

#[tauri::command]
fn source_credentials_clear(source: String) -> Result<(), String> {
    let entry = source_keyring(&source)?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Could not clear saved credentials: {e}")),
    }
}

#[tauri::command]
fn source_credentials_present(source: String) -> Result<bool, String> {
    let entry = source_keyring(&source)?;
    match entry.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(format!("Could not inspect secure credentials: {e}")),
    }
}

#[tauri::command]
async fn source_test_connection(
    app: AppHandle,
    source: String,
    credentials: Value,
) -> Result<String, String> {
    let config_dir = app
        .path()
        .app_config_dir()
        .ok()
        .map(|path| path.join("boorus"));
    let config = booru_config::load(&source, config_dir.as_deref())?;
    if matches!(config.adapter.as_str(), "bing" | "steam") {
        return Ok("This source uses a specialised feed and does not need account testing.".into());
    }

    let saved = load_source_credentials(&source).unwrap_or_else(|_| serde_json::json!({}));
    let mut credentials = credentials;
    if let (Some(saved), Some(provided)) = (saved.as_object(), credentials.as_object_mut()) {
        for (key, value) in saved {
            if provided
                .get(key)
                .is_none_or(|value| value.as_str().unwrap_or("").is_empty())
            {
                provided.insert(key.clone(), value.clone());
            }
        }
    }
    for field in &config.required_credentials {
        if credentials
            .get(field)
            .and_then(Value::as_str)
            .unwrap_or("")
            .is_empty()
        {
            return Err(format!("{} requires {}.", source, field));
        }
    }

    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = manager.build_booru_client(&wireguard, &app.state::<dns::DnsManager>())?;
    let mut request = client
        .get(format!("{}{}", config.base_url, config.posts_path))
        .header(
            reqwest::header::USER_AGENT,
            concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (desktop booru client)"
            ),
        )
        .header(
            reqwest::header::ACCEPT,
            "application/json, text/javascript, */*; q=0.01",
        );

    match config.adapter.as_str() {
        "philomena" => {
            request = request.query(&[("q", "safe"), ("per_page", "1"), ("page", "1")]);
        }
        "booru_on_rails" => {
            request = request.query(&[("q", "safe"), ("per_page", "1"), ("page", "1")]);
        }
        "anime_pictures" => {
            request = request.query(&[
                ("posts_per_page", "1"),
                ("page", "0"),
                ("lang", "en"),
                ("ldate", "0"),
            ]);
        }
        "gelbooru" => {
            request = request.query(&[
                ("page", "dapi"),
                ("s", "post"),
                ("q", "index"),
                ("json", "1"),
                ("limit", "1"),
                ("pid", "0"),
            ]);
        }
        "wallhaven" => {
            request = request.query(&[("per_page", "1"), ("purity", "100")]);
        }
        _ => {
            request = request.query(&[("limit", "1"), ("page", "1")]);
        }
    }

    if config.auth == "basic" {
        let username = credentials["username"].as_str().unwrap_or("");
        let secret = credentials["password"]
            .as_str()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| credentials["apiKey"].as_str().unwrap_or(""));
        if !username.is_empty() && !secret.is_empty() {
            let encoded =
                base64::engine::general_purpose::STANDARD.encode(format!("{username}:{secret}"));
            request = request.header(reqwest::header::AUTHORIZATION, format!("Basic {encoded}"));
        }
    } else if config.auth == "moebooru" {
        let username = credentials["username"].as_str().unwrap_or("");
        let password_hash = credentials["apiKey"].as_str().unwrap_or("");
        if !username.is_empty() {
            request = request.query(&[("login", username)]);
        }
        if !password_hash.is_empty() {
            request = request.query(&[("password_hash", password_hash)]);
        }
    } else if config.auth == "query" && config.adapter != "wallhaven" {
        let user_id = credentials["userId"].as_str().unwrap_or("");
        let api_key = credentials["apiKey"].as_str().unwrap_or("");
        if !user_id.is_empty() {
            request = request.query(&[("user_id", user_id)]);
        }
        if !api_key.is_empty() {
            request = request.query(&[("api_key", api_key)]);
        }
    }
    if config.adapter == "wallhaven" {
        let api_key = credentials["apiKey"].as_str().unwrap_or("");
        if !api_key.is_empty() {
            request = request.query(&[("apikey", api_key)]);
        }
    }
    if config.referer {
        request = request.header(reqwest::header::REFERER, format!("{}/", config.base_url));
    }

    let provider_key = provider_rate_limit_key(&config);
    let request_key = provider_request_key(&config);
    let provider_lock = provider_request_lock(&request_key).await;
    let _provider_guard = provider_lock.lock().await;
    pace_provider(
        &request_key,
        provider_min_interval_ms(&config),
        &provider_key,
    )
    .await;
    let response = request
        .send()
        .await
        .map_err(|_| "Network request failed. Check your connection.".to_string())?;
    let status = response.status();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err("Authentication failed or access was denied. Check the credentials and account permissions.".into());
    }
    if status.as_u16() == 429 || status.as_u16() == 503 {
        return Err("Provider rate limit reached or service temporarily unavailable.".into());
    }
    if !status.is_success() {
        return Err(format!(
            "Provider rejected the connection test (HTTP {status})."
        ));
    }

    let body = response
        .text()
        .await
        .map_err(|_| "Could not read the API response.".to_string())?;
    if body.trim().is_empty() {
        return Ok("Connection successful. The provider returned an empty result.".into());
    }
    let value: Value = serde_json::from_str(&body)
        .map_err(|_| "Provider returned an invalid API response.".to_string())?;
    if let Some(message) = value.as_str() {
        if message.to_lowercase().contains("auth") || message.to_lowercase().contains("key") {
            return Err(
                "Authentication failed. Check the credentials and account permissions.".into(),
            );
        }
        return Err("Provider returned an API error instead of post data.".into());
    }
    if value.get("success").and_then(Value::as_bool) == Some(false) {
        return Err("Provider reported an API error.".into());
    }
    Ok("Connection successful.".into())
}

fn cache_filename(
    source: &str,
    tags: &str,
    page: u32,
    source_options: &std::collections::HashMap<String, std::collections::HashMap<String, String>>,
    nsfw: bool,
) -> String {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();

    "miru-cache-v8".hash(&mut hasher);
    source.hash(&mut hasher);
    tags.hash(&mut hasher);
    page.hash(&mut hasher);
    serde_json::to_value(source_options)
        .unwrap_or(Value::Null)
        .hash(&mut hasher);
    nsfw.hash(&mut hasher);

    format!("{:016x}.json", hasher.finish())
}

fn read_cache(path: &std::path::Path) -> Option<SearchResult> {
    let contents = std::fs::read_to_string(path).ok()?;
    let cached: Value = serde_json::from_str(&contents).ok()?;

    let version = cached["version"].as_u64()?;

    if version != 8 {
        let _ = std::fs::remove_file(path);
        return None;
    }

    let saved_at = cached["savedAt"].as_u64()?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();

    // Only complete, validated provider pages are written. Keep them short-lived
    // so stale provider data never masquerades as a live search session.
    let max_age = 15 * 60;
    if now.saturating_sub(saved_at) > max_age {
        let _ = std::fs::remove_file(path);
        return None;
    }

    let result: SearchResult = serde_json::from_value(cached["result"].clone()).ok()?;
    let invalid = result.pagination.page == 0
        || !result.errors.is_empty()
        || result.posts.len() > 100
        || (result.pagination.end_reached && result.pagination.has_more)
        || result
            .pagination
            .total_pages
            .is_some_and(|total| total < result.pagination.page)
        || result.posts.iter().any(|post| {
            !(post.image_url.starts_with("https://") || post.image_url.starts_with("http://"))
        });
    if invalid {
        let _ = std::fs::remove_file(path);
        return None;
    }
    Some(result)
}

fn write_cache(path: &std::path::Path, result: &SearchResult) {
    let saved_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    let cached = serde_json::json!({
        "version": 8,
        "savedAt": saved_at,
        "result": result,
    });

    if let Ok(contents) = serde_json::to_vec(&cached) {
        let _ = std::fs::write(path, contents);
    }
}

fn prune_cache(directory: &std::path::Path, max_mb: u64) {
    if max_mb == 0 {
        if let Ok(entries) = std::fs::read_dir(directory) {
            for entry in entries.flatten() {
                let _ = std::fs::remove_file(entry.path());
            }
        }

        return;
    }

    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };

    let mut files: Vec<(std::path::PathBuf, u64, SystemTime)> = entries
        .flatten()
        .filter_map(|entry| {
            let metadata = entry.metadata().ok()?;

            if !metadata.is_file() {
                return None;
            }

            Some((
                entry.path(),
                metadata.len(),
                metadata.modified().unwrap_or(UNIX_EPOCH),
            ))
        })
        .collect();

    let max_bytes = max_mb.saturating_mul(1024 * 1024);
    let mut total: u64 = files.iter().map(|file| file.1).sum();

    files.sort_by_key(|file| file.2);

    for (path, size, _) in files {
        if total <= max_bytes {
            break;
        }

        if std::fs::remove_file(path).is_ok() {
            total = total.saturating_sub(size);
        }
    }
}

#[tauri::command]
async fn search_boorus(
    app: AppHandle,
    source: String,
    tags: String,
    page: u32,
    cache_size_mb: u64,
    source_options: std::collections::HashMap<String, std::collections::HashMap<String, String>>,
    nsfw: bool,
) -> SearchResult {
    let tags = normalize_tag_query(&tags).replace("profile:", "user:");
    let page = page.max(1);
    let cache_enabled = cache_size_mb > 0 && source != "All";
    let cache_dir = app.path().app_cache_dir().ok();
    let booru_config_dir = app.path().app_config_dir().ok().map(|path| {
        let directory = path.join("boorus");
        let _ = std::fs::create_dir_all(&directory);
        directory
    });

    // 1. Get a shared lock for this exact search.
    let manager = app.state::<warp::WarpManager>();

    let mut cache_options = source_options.clone();
    if let Some(directory) = booru_config_dir.as_deref() {
        let registry = if source == "All" {
            booru_config::list(Some(directory))
                .ok()
                .and_then(|configs| serde_json::to_string(&configs).ok())
        } else {
            booru_config::load(&source, Some(directory))
                .ok()
                .and_then(|config| serde_json::to_string(&config).ok())
        };
        if let Some(serialized) = registry {
            cache_options
                .entry("__booru_registry".into())
                .or_default()
                .insert("fingerprint".into(), serialized);
        }
    }
    // Cache identity changes when credentials change, without persisting the secrets.
    let mut credential_hasher = std::collections::hash_map::DefaultHasher::new();
    if source != "All" {
        if let Ok(credentials) = load_source_credentials(&source) {
            serde_json::to_string(&credentials)
                .unwrap_or_default()
                .hash(&mut credential_hasher);
        }
    }
    cache_options
        .entry("__credential_revision".into())
        .or_default()
        .insert(
            "fingerprint".into(),
            format!("{:016x}", credential_hasher.finish()),
        );

    let search_key = cache_filename(&source, &tags, page, &cache_options, nsfw);

    let search_lock = match manager.search_lock(&search_key) {
        Ok(lock) => lock,
        Err(error) => {
            return SearchResult {
                posts: Vec::new(),
                errors: vec![error],
                pagination: SearchPagination {
                    page,
                    ..Default::default()
                },
            };
        }
    };

    // Identical searches wait here. Different searches remain independent.
    let _search_guard = search_lock.lock().await;

    // 2. Check the cache AFTER acquiring the lock.
    // Another identical search may have populated it while we waited.
    if cache_enabled {
        if let Some(directory) = &cache_dir {
            let _ = std::fs::create_dir_all(directory);

            let filename = cache_filename(&source, &tags, page, &cache_options, nsfw);
            let path = directory.join(filename);

            if let Some(cached) = read_cache(&path) {
                trace_duplicate_posts("cache-hit", &source, &tags, page, &cached.posts);
                return cached;
            }
        }
    }

    let sources: Vec<String> = if source == "All" {
        booru_config::list(booru_config_dir.as_deref())
            .unwrap_or_default()
            .into_iter()
            .map(|config| config.name)
            .collect()
    } else {
        vec![source.clone()]
    };
    let source_count = sources.len();

    // 3. Obtain the reusable WARP-aware client.
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = match manager.build_booru_client(&wireguard, &app.state::<dns::DnsManager>()) {
        Ok(client) => client,
        Err(error) => {
            return SearchResult {
                posts: Vec::new(),
                errors: vec![error],
                pagination: SearchPagination {
                    page,
                    ..Default::default()
                },
            };
        }
    };

    // 4. Query all selected providers concurrently.
    let responses = futures_util::future::join_all(sources.into_iter().map(|name| {
        let client = client.clone();
        let tags = tags.clone();
        let options = source_options.get(&name).cloned().unwrap_or_default();
        let nsfw = nsfw;
        let config_dir = booru_config_dir.clone();

        async move {
            let response = fetch_source(
                &client,
                &name,
                &tags,
                page,
                options,
                nsfw,
                config_dir.as_deref(),
            )
            .await;
            (name, response)
        }
    }))
    .await;

    let mut posts = Vec::new();
    let mut errors = Vec::new();
    let mut provider_pages = Vec::new();

    for (name, response) in responses {
        match response {
            Ok(mut result) => {
                posts.append(&mut result.posts);
                provider_pages.push(result.pagination);
            }
            Err(error) => errors.push(format!("{}: {}", name, error)),
        }
    }

    let total_pages = if errors.is_empty()
        && provider_pages.len() == source_count
        && provider_pages.iter().all(|p| p.total_pages.is_some())
    {
        provider_pages.iter().filter_map(|p| p.total_pages).max()
    } else {
        None
    };
    let has_results = provider_pages.iter().any(|p| p.has_results);
    let has_more = total_pages
        .map(|total| page < total)
        .unwrap_or_else(|| provider_pages.iter().any(|p| p.has_more));
    let end_reached = if let Some(total) = total_pages {
        page >= total
    } else {
        errors.is_empty()
            && !provider_pages.is_empty()
            && provider_pages.iter().all(|p| p.end_reached)
    };

    // Preserve the combined provider results in provider and API order.
    let result = SearchResult {
        posts,
        errors,
        pagination: SearchPagination {
            page,
            total_pages,
            has_more,
            has_results,
            end_reached,
        },
    };
    trace_duplicate_posts("rust-combined-results", &source, &tags, page, &result.posts);

    // Cache only complete provider pages. Partial/error responses are deliberately never persisted.
    if cache_enabled && result.errors.is_empty() {
        if let Some(directory) = &cache_dir {
            let filename = cache_filename(&source, &tags, page, &cache_options, nsfw);
            let path = directory.join(filename);

            write_cache(&path, &result);
            prune_cache(directory, cache_size_mb);
        }
    }

    result
}

struct TemporaryArchive {
    path: std::path::PathBuf,
    committed: bool,
}

impl Drop for TemporaryArchive {
    fn drop(&mut self) {
        if !self.committed {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ZipEntry {
    url: String,
    filename: String,
}

#[tauri::command]
async fn download_page_zip(
    app: AppHandle,
    entries: Vec<ZipEntry>,
    path: String,
    progress_id: Option<String>,
) -> Result<String, String> {
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    if entries.is_empty() || entries.len() > 500 {
        return Err("Choose between 1 and 500 posts to archive.".into());
    }
    let destination = std::path::PathBuf::from(&path);
    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = manager.build_download_client(
        &wireguard,
        &app.state::<dns::DnsManager>(),
        std::time::Duration::from_secs(90),
    )?;
    if let Some(parent) = destination.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Could not create destination folder: {error}"))?;
    }
    let temporary_destination = destination.with_extension("zip.part");
    let mut temporary_archive = TemporaryArchive {
        path: temporary_destination.clone(),
        committed: false,
    };
    let file = std::fs::File::create(&temporary_destination)
        .map_err(|error| format!("Could not create temporary ZIP file: {error}"))?;
    let mut archive = zip::ZipWriter::new(file);
    // Booru media is already compressed; avoid wasting CPU recompressing JPEG/PNG/WebP files.
    let options = SimpleFileOptions::default();
    let mut used_names = std::collections::HashSet::new();
    let mut total_bytes = 0u64;
    let total_entries = entries.len() as u64;
    if let Some(id) = &progress_id {
        let _ = app.emit(
            "download-progress",
            serde_json::json!({"path": id, "downloaded": 0, "total": total_entries}),
        );
    }

    for (index, entry) in entries.into_iter().enumerate() {
        let parsed = reqwest::Url::parse(&entry.url)
            .map_err(|_| format!("Invalid media URL: {}", entry.url))?;
        if !matches!(parsed.scheme(), "http" | "https") {
            return Err("Only HTTP and HTTPS media URLs can be archived.".into());
        }
        let response = client
            .get(parsed)
            .send()
            .await
            .map_err(|error| format!("Download failed: {error}"))?;
        if !response.status().is_success() {
            return Err(format!("Media server returned HTTP {}", response.status()));
        }
        if response
            .content_length()
            .is_some_and(|length| length > 200 * 1024 * 1024)
        {
            return Err("A media file exceeds the 200 MB ZIP safety limit.".into());
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|error| format!("Could not read media: {error}"))?;
        total_bytes = total_bytes.saturating_add(bytes.len() as u64);
        if bytes.len() > 200 * 1024 * 1024 || total_bytes > 2 * 1024 * 1024 * 1024 {
            return Err("The page archive exceeds MIRU's 2 GB safety limit.".into());
        }
        let mut name = entry
            .filename
            .chars()
            .map(|character| {
                if character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '_' | ' ') {
                    character
                } else {
                    '_'
                }
            })
            .collect::<String>();
        if name.is_empty() {
            name = "miru-media".into();
        }
        let original = name.clone();
        let mut suffix = 2;
        while !used_names.insert(name.to_lowercase()) {
            let path = std::path::Path::new(&original);
            let stem = path
                .file_stem()
                .and_then(|value| value.to_str())
                .unwrap_or("miru-media");
            let extension = path
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("jpg");
            name = format!("{stem} ({suffix}).{extension}");
            suffix += 1;
        }
        archive
            .start_file(name, options)
            .map_err(|error| format!("Could not create ZIP entry: {error}"))?;
        archive
            .write_all(&bytes)
            .map_err(|error| format!("Could not write ZIP entry: {error}"))?;
        if let Some(id) = &progress_id {
            let _ = app.emit("download-progress", serde_json::json!({"path": id, "downloaded": index as u64 + 1, "total": total_entries}));
        }
    }

    archive
        .finish()
        .map_err(|error| format!("Could not finish ZIP: {error}"))?;
    std::fs::rename(&temporary_destination, &destination)
        .map_err(|error| format!("Could not finalize ZIP file: {error}"))?;
    temporary_archive.committed = true;
    Ok(destination.to_string_lossy().into_owned())
}

#[tauri::command]
async fn latest_github_release(app: AppHandle) -> Result<Value, String> {
    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let dns = app.state::<dns::DnsManager>();
    let client =
        manager.build_download_client(&wireguard, &dns, std::time::Duration::from_secs(15))?;
    let response = client
        .get("https://api.github.com/repos/z3lc/MIRU/releases/latest")
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| format!("Could not reach GitHub: {error}"))?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Err("No published stable release was found.".into());
    }
    if !response.status().is_success() {
        return Err(format!("GitHub returned HTTP {}.", response.status()));
    }
    response
        .json::<Value>()
        .await
        .map_err(|error| format!("GitHub returned an invalid release record: {error}"))
}

#[tauri::command]
async fn download_image(
    app: AppHandle,
    url: String,
    path: Option<String>,
    _filename: Option<String>,
) -> Result<String, String> {
    use std::io::Write;
    use tauri::Emitter;

    let destination = if let Some(path) = path {
        #[cfg(target_os = "ios")]
        {
            reqwest::Url::parse(&path)
                .ok()
                .and_then(|url| url.to_file_path().ok())
                .unwrap_or_else(|| std::path::PathBuf::from(path))
        }
        #[cfg(not(target_os = "ios"))]
        {
            std::path::PathBuf::from(path)
        }
    } else {
        #[cfg(target_os = "ios")]
        {
            let safe_name: String = _filename
                .unwrap_or_else(|| "miru-download.jpg".into())
                .chars()
                .map(|character| {
                    if character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '_') {
                        character
                    } else {
                        '_'
                    }
                })
                .collect();
            let directory = app
                .path()
                .document_dir()
                .map_err(|e| format!("Could not find the iOS Documents directory: {e}"))?;
            std::fs::create_dir_all(&directory)
                .map_err(|e| format!("Could not prepare the iOS Documents directory: {e}"))?;
            directory.join(safe_name)
        }
        #[cfg(not(target_os = "ios"))]
        {
            return Err("A destination path is required.".into());
        }
    };
    let destination_string = destination.to_string_lossy().into_owned();

    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Invalid image URL".to_string());
    }

    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = manager.build_download_client(
        &wireguard,
        &app.state::<dns::DnsManager>(),
        std::time::Duration::from_secs(60),
    )?;

    let mut response = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("Server returned {}", response.status()));
    }

    let total = response.content_length();
    let mut downloaded: u64 = 0;

    let mut file =
        std::fs::File::create(&destination).map_err(|e| format!("Could not create file: {}", e))?;

    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Could not read media: {}", e))?
    {
        file.write_all(&chunk)
            .map_err(|e| format!("Could not save file: {}", e))?;

        downloaded += chunk.len() as u64;

        let _ = app.emit(
            "download-progress",
            serde_json::json!({
                "path": destination_string,
                "downloaded": downloaded,
                "total": total,
            }),
        );
    }

    file.flush()
        .map_err(|e| format!("Could not finish writing file: {}", e))?;

    Ok(destination_string)
}

fn photoprism_client(timeout: std::time::Duration) -> Result<Client, String> {
    Client::builder()
        .no_proxy()
        .connect_timeout(std::time::Duration::from_secs(5))
        .timeout(timeout)
        .build()
        .map_err(|e| format!("Could not create direct PhotoPrism client: {e}"))
}

#[tauri::command]
async fn photoprism_test_connection(
    server_url: String,
    username: String,
    app_password: String,
) -> Result<String, String> {
    let server_url = server_url.trim().trim_end_matches('/');
    let username = username.trim();
    let app_password = app_password.trim();

    if !server_url.starts_with("https://") && !server_url.starts_with("http://") {
        return Err("Please enter a valid HTTP or HTTPS URL.".to_string());
    }

    if username.is_empty() || app_password.is_empty() {
        return Err("Username and app password are required.".to_string());
    }

    // PhotoPrism is an explicitly direct integration. Do not send its
    // private/LAN endpoint through WARP, WireGuard, or environment proxies.
    let client = photoprism_client(std::time::Duration::from_secs(15))?;

    let response = client
        .post(format!("{}/api/v1/session", server_url))
        .json(&serde_json::json!({
            "username": username,
            "password": app_password,
        }))
        .send()
        .await
        .map_err(|e| format!("Could not reach PhotoPrism: {}", e))?;

    let status = response.status();

    if status.is_success() {
        return Ok("Successfully connected to PhotoPrism!".to_string());
    }

    match status.as_u16() {
        401 => Err("Authentication failed. Check your username and app password.".to_string()),
        403 => Err("PhotoPrism refused access. Check the app password permissions.".to_string()),
        404 => Err("PhotoPrism session endpoint was not found. Check the server URL.".to_string()),
        _ => Err(format!("PhotoPrism returned HTTP {}", status)),
    }
}

#[tauri::command]
async fn photoprism_upload(
    app: AppHandle,
    server_url: String,
    image_url: String,
    provider: String,
    post_id: Option<String>,
    progress_id: Option<String>,
) -> Result<String, String> {
    const MAX_SIZE: usize = 50 * 1024 * 1024;

    let server_url = server_url.trim().trim_end_matches('/');
    let image_url = image_url.trim();

    if !server_url.starts_with("https://") && !server_url.starts_with("http://") {
        return Err("Invalid PhotoPrism server URL.".into());
    }

    let parsed_image_url =
        reqwest::Url::parse(image_url).map_err(|_| "Invalid image URL.".to_string())?;

    if parsed_image_url.scheme() == "miru-media" {
        return Err(
            "PhotoPrism uploads require the original remote image URL, not a display URL.".into(),
        );
    }
    if !["http", "https"].contains(&parsed_image_url.scheme()) {
        return Err("Image URL must use HTTP or HTTPS.".into());
    }

    let entry = credential_entry("photoprism").map_err(|e| format!("Keyring error: {e}"))?;

    let password = entry
        .get_password()
        .map_err(|e| format!("Could not retrieve PhotoPrism password: {e}"))?;

    // PhotoPrism API requests must stay direct, just like MIRU-SERVER.
    // Only the original image download uses MIRU's selected tunnel.
    let photoprism = photoprism_client(std::time::Duration::from_secs(90))?;
    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let image_client = manager.build_download_client(
        &wireguard,
        &app.state::<dns::DnsManager>(),
        std::time::Duration::from_secs(90),
    )?;

    let auth = format!("Bearer {password}");

    // Identify the PhotoPrism account.
    let session = photoprism
        .get(format!("{server_url}/api/v1/session"))
        .header(reqwest::header::AUTHORIZATION, &auth)
        .send()
        .await
        .map_err(|e| format!("Could not contact PhotoPrism: {e}"))?;

    if !session.status().is_success() {
        return Err(format!(
            "PhotoPrism authentication failed: HTTP {}",
            session.status()
        ));
    }

    let session_data: Value = session
        .json()
        .await
        .map_err(|e| format!("Invalid PhotoPrism session response: {e}"))?;

    let uid = session_data
        .get("user")
        .and_then(|u| u.get("UID").or_else(|| u.get("uid")))
        .and_then(Value::as_str)
        .ok_or("Could not find your PhotoPrism user ID.")?;

    // Always upload the original post URL. Allowlisted provider files use the validated
    // native media path/cache; other providers use the selected tunnel-routed image client.
    let (bytes, mime) = if media_proxy::permitted_url(&parsed_image_url) {
        media_proxy::fetch_original(app.clone(), &parsed_image_url).await?
    } else {
        let mut image_response = image_client
            .get(parsed_image_url.clone())
            .send()
            .await
            .map_err(|e| format!("Could not download image: {e}"))?;
        if !image_response.status().is_success() {
            return Err(format!(
                "Image server returned HTTP {}",
                image_response.status()
            ));
        }
        if image_response
            .content_length()
            .is_some_and(|length| length > MAX_SIZE as u64)
        {
            return Err("Image is larger than the 50 MB upload limit.".into());
        }
        let mime = image_response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("application/octet-stream")
            .split(';')
            .next()
            .unwrap_or("application/octet-stream")
            .to_string();
        let mut bytes = Vec::new();
        while let Some(chunk) = image_response
            .chunk()
            .await
            .map_err(|e| format!("Image download failed: {e}"))?
        {
            if bytes.len() + chunk.len() > MAX_SIZE {
                return Err("Image exceeds the 50 MB upload limit.".into());
            }
            bytes.extend_from_slice(&chunk);
        }
        (bytes, mime)
    };
    if bytes.len() > MAX_SIZE {
        return Err("Image exceeds the 50 MB upload limit.".into());
    }
    if let Some(id) = &progress_id {
        let _ = app.emit(
            "download-progress",
            serde_json::json!({"path": id, "downloaded": 1, "total": 3}),
        );
    }

    // Upload into PhotoPrism's temporary upload area.
    let token = Uuid::new_v4().simple().to_string();
    let filename = photoprism_filename::normalize_filename(
        &provider,
        post_id.as_deref(),
        &mime,
        &parsed_image_url,
    );

    let part = Part::bytes(bytes)
        .file_name(filename)
        .mime_str(&mime)
        .map_err(|e| e.to_string())?;

    let form = Form::new().part("files", part);

    let upload_url = format!("{server_url}/api/v1/users/{uid}/upload/{token}");

    let upload = photoprism
        .post(&upload_url)
        .header(reqwest::header::AUTHORIZATION, &auth)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Upload failed: {e}"))?;

    if !upload.status().is_success() {
        return Err(format!(
            "PhotoPrism rejected the upload: HTTP {}",
            upload.status()
        ));
    }
    if let Some(id) = &progress_id {
        let _ = app.emit(
            "download-progress",
            serde_json::json!({"path": id, "downloaded": 2, "total": 3}),
        );
    }

    // Tell PhotoPrism to import and index the uploaded file.
    let import = photoprism
        .put(&upload_url)
        .header(reqwest::header::AUTHORIZATION, &auth)
        .json(&serde_json::json!({ "albums": [] }))
        .send()
        .await
        .map_err(|e| format!("Import request failed: {e}"))?;

    if !import.status().is_success() {
        return Err(format!(
            "PhotoPrism could not import the image: HTTP {}",
            import.status()
        ));
    }

    if let Some(id) = &progress_id {
        let _ = app.emit(
            "download-progress",
            serde_json::json!({"path": id, "downloaded": 3, "total": 3}),
        );
    }
    Ok("Successfully uploaded and imported into PhotoPrism!".into())
}

#[tauri::command]
fn photoprism_store_password(app_password: String) -> Result<(), String> {
    let password = app_password.trim();

    if password.is_empty() {
        return Err("App password cannot be empty.".to_string());
    }

    {
        let entry = credential_entry("photoprism").map_err(|e| format!("Keyring error: {e}"))?;

        entry
            .set_password(password)
            .map_err(|e| format!("Save failed: {e}"))?;
    }

    // New keyring entry, independent of the one used to save.
    let verify =
        credential_entry("photoprism").map_err(|e| format!("Verification entry failed: {e}"))?;

    let saved = verify
        .get_password()
        .map_err(|e| format!("Fresh keyring lookup failed: {e}"))?;

    if saved != password {
        return Err("Fresh keyring lookup returned a different password.".into());
    }

    Ok(())
}

fn miru_server_url(value: &str) -> Result<String, String> {
    let clean = value.trim().trim_end_matches('/');
    let parsed =
        reqwest::Url::parse(clean).map_err(|_| "Enter a valid MIRU-SERVER URL.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err("MIRU-SERVER URL must use HTTP or HTTPS.".into());
    }
    Ok(clean.to_string())
}

// MIRU-SERVER is a local/private sync service. Never route it through WARP,
// WireGuard, or environment/system proxies, regardless of the app's tunnel state.
fn miru_server_client(timeout: std::time::Duration) -> Result<Client, String> {
    Client::builder()
        .no_proxy()
        .connect_timeout(std::time::Duration::from_secs(5))
        .timeout(timeout)
        .build()
        .map_err(|e| format!("Could not create direct MIRU-SERVER client: {e}"))
}

#[tauri::command]
async fn miru_server_health(server_url: String) -> Result<Value, String> {
    let base = miru_server_url(&server_url)?;
    let client = miru_server_client(std::time::Duration::from_secs(8))?;
    let response = client
        .get(format!("{base}/api/v1/health"))
        .send()
        .await
        .map_err(|e| format!("MIRU-SERVER is unreachable: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("MIRU-SERVER returned HTTP {}", response.status()));
    }
    response
        .json::<Value>()
        .await
        .map_err(|e| format!("Invalid MIRU-SERVER response: {e}"))
}

#[tauri::command]
async fn miru_server_pair(
    server_url: String,
    code: String,
    device_name: String,
) -> Result<Value, String> {
    let base = miru_server_url(&server_url)?;
    let code = code
        .chars()
        .filter(|c| c.is_ascii_digit())
        .collect::<String>();
    if code.len() != 8 {
        return Err("Enter the 8-digit pairing code.".into());
    }
    let client = miru_server_client(std::time::Duration::from_secs(12))?;
    let response = client
        .post(format!("{base}/api/v1/pair"))
        .json(&serde_json::json!({"code": code, "deviceName": device_name}))
        .send()
        .await
        .map_err(|e| format!("Could not reach MIRU-SERVER: {e}"))?;
    let status = response.status();
    let payload = response
        .json::<Value>()
        .await
        .map_err(|e| format!("Invalid pairing response: {e}"))?;
    if !status.is_success() {
        return Err(payload
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("Pairing failed.")
            .to_string());
    }
    let token = payload
        .get("token")
        .and_then(Value::as_str)
        .ok_or("Server did not return a device token.")?;
    let entry =
        credential_entry("miru-server").map_err(|e| format!("Secure storage unavailable: {e}"))?;
    entry
        .set_password(token)
        .map_err(|e| format!("Could not securely save device token: {e}"))?;
    Ok(serde_json::json!({
        "deviceId": payload.get("deviceId").cloned().unwrap_or(Value::Null),
        "deviceName": payload.get("deviceName").cloned().unwrap_or(Value::Null)
    }))
}

#[tauri::command]
async fn miru_server_sync(
    server_url: String,
    since: u64,
    changes: Vec<Value>,
) -> Result<Value, String> {
    let base = miru_server_url(&server_url)?;
    if changes.len() > 500 {
        return Err("Too many local changes in one sync batch.".into());
    }
    let entry =
        credential_entry("miru-server").map_err(|e| format!("Secure storage unavailable: {e}"))?;
    let token = entry
        .get_password()
        .map_err(|_| "This device is not paired with MIRU-SERVER.".to_string())?;
    let client = miru_server_client(std::time::Duration::from_secs(15))?;
    if !changes.is_empty() {
        let response = client
            .post(format!("{base}/api/v1/sync"))
            .bearer_auth(&token)
            .json(&serde_json::json!({"changes": changes}))
            .send()
            .await
            .map_err(|e| format!("Could not upload MIRU changes: {e}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "MIRU-SERVER rejected the sync upload (HTTP {}).",
                response.status()
            ));
        }
    }
    let response = client
        .get(format!("{base}/api/v1/sync?since={since}"))
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Could not download MIRU changes: {e}"))?;
    let status = response.status();
    let payload = response
        .json::<Value>()
        .await
        .map_err(|e| format!("Invalid sync response: {e}"))?;
    if !status.is_success() {
        return Err(payload
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("MIRU sync failed.")
            .to_string());
    }
    Ok(payload)
}

#[tauri::command]
async fn miru_server_unpair(server_url: String) -> Result<(), String> {
    let entry =
        credential_entry("miru-server").map_err(|e| format!("Secure storage unavailable: {e}"))?;
    let token = match entry.get_password() {
        Ok(token) => token,
        Err(keyring::Error::NoEntry) => return Ok(()),
        Err(error) => return Err(format!("Could not read MIRU-SERVER credentials: {error}")),
    };
    let base = miru_server_url(&server_url)?;
    let client = miru_server_client(std::time::Duration::from_secs(8))?;
    let response = client
        .delete(format!("{base}/api/v1/device"))
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Could not contact MIRU-SERVER to unpair this device: {e}"))?;
    if !response.status().is_success() && response.status() != reqwest::StatusCode::UNAUTHORIZED {
        return Err(format!(
            "MIRU-SERVER could not unpair this device (HTTP {}).",
            response.status()
        ));
    }
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!(
            "Device was unpaired on the server, but its local credential could not be removed: {error}"
        )),
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct IqdbPostMatch {
    post: BooruPost,
    similarity: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct IqdbSearchResult {
    posts: Vec<IqdbPostMatch>,
    errors: Vec<String>,
}

#[derive(Debug)]
struct IqdbCandidate {
    source: String,
    id: String,
    similarity: f64,
}

fn iqdb_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

fn iqdb_candidate(source_url: &str, similarity: f64) -> Option<IqdbCandidate> {
    let absolute = if source_url.starts_with("//") {
        format!("https:{source_url}")
    } else {
        source_url.to_string()
    };
    let url = reqwest::Url::parse(&absolute).ok()?;
    if url.scheme() != "https" {
        return None;
    }
    let host = url.host_str()?.to_ascii_lowercase();
    let source = if host == "danbooru.donmai.us" {
        "Danbooru"
    } else if host == "yande.re" || host.ends_with(".yande.re") {
        "Yande.re"
    } else if host == "konachan.com" || host.ends_with(".konachan.com") || host == "konachan.net" {
        "Konachan"
    } else if host == "gelbooru.com" || host.ends_with(".gelbooru.com") {
        "Gelbooru"
    } else {
        return None;
    };
    let query_id = url.query_pairs().find_map(|(key, value)| {
        if key == "id" {
            Some(value.into_owned())
        } else {
            None
        }
    });
    let path_id = url.path_segments().and_then(|segments| {
        let values = segments.collect::<Vec<_>>();
        if values.len() >= 2 && values[values.len() - 2] == "posts" {
            Some(values[values.len() - 1].to_string())
        } else if values.len() >= 3
            && values[values.len() - 3] == "post"
            && values[values.len() - 2] == "show"
        {
            Some(values[values.len() - 1].to_string())
        } else {
            None
        }
    });
    let id = query_id.or(path_id)?;
    if id.is_empty() || !id.chars().all(|character| character.is_ascii_digit()) {
        return None;
    }
    Some(IqdbCandidate {
        source: source.into(),
        id,
        similarity,
    })
}

fn parse_iqdb_candidates(body: &str) -> Result<Vec<IqdbCandidate>, String> {
    let document = Html::parse_document(body);
    let error_selector = Selector::parse(".err")
        .map_err(|_| "Could not initialise IQDB response parser.".to_string())?;
    if let Some(error) = document.select(&error_selector).next() {
        let message = error.text().collect::<String>().trim().to_string();
        if !message.is_empty() {
            return Err(message);
        }
    }
    let pages_selector = Selector::parse("#pages > div")
        .map_err(|_| "Could not initialise IQDB response parser.".to_string())?;
    let rows_selector = Selector::parse("tr")
        .map_err(|_| "Could not initialise IQDB response parser.".to_string())?;
    let link_selector = Selector::parse("a")
        .map_err(|_| "Could not initialise IQDB response parser.".to_string())?;
    let mut candidates = Vec::new();
    let mut saw_unsupported = false;
    let mut saw_pages = false;
    for page in document.select(&pages_selector) {
        saw_pages = true;
        let rows = page.select(&rows_selector).collect::<Vec<_>>();
        let heading = rows
            .first()
            .map(|row| row.text().collect::<String>().trim().to_string())
            .unwrap_or_default();
        if heading.eq_ignore_ascii_case("your image")
            || heading.eq_ignore_ascii_case("no relevant matches")
        {
            continue;
        }
        let Some(result_url) = rows
            .get(1)
            .and_then(|row| row.select(&link_selector).next())
            .and_then(|link| link.value().attr("href"))
        else {
            continue;
        };
        let similarity_text = rows
            .get(4)
            .map(|row| row.text().collect::<String>())
            .unwrap_or_default();
        let similarity = similarity_text
            .split('%')
            .next()
            .and_then(|value| value.trim().parse::<f64>().ok())
            .map(|value| value / 100.0);
        let Some(similarity) = similarity.filter(|value| (0.0..=1.0).contains(value)) else {
            continue;
        };
        if let Some(candidate) = iqdb_candidate(result_url, similarity) {
            candidates.push(candidate);
        } else {
            saw_unsupported = true;
        }
    }
    if !saw_pages {
        return Err("IQDB returned an unexpected page. Its website may have changed.".into());
    }
    if candidates.is_empty() && saw_unsupported {
        return Err(
            "IQDB found matches, but none came from a booru source MIRU can currently load.".into(),
        );
    }
    let mut seen = std::collections::HashSet::new();
    candidates.retain(|candidate| seen.insert(format!("{}:{}", candidate.source, candidate.id)));
    Ok(candidates)
}

async fn iqdb_search_bytes(
    app: AppHandle,
    image: Vec<u8>,
    filename: String,
    rating_preference: String,
) -> Result<IqdbSearchResult, String> {
    if image.is_empty() {
        return Err("Choose an image before searching.".into());
    }
    if image.len() > 25 * 1024 * 1024 {
        return Err("Images must be 25 MB or smaller.".into());
    }
    let mime =
        iqdb_image_mime(&image).ok_or_else(|| "Use a JPEG, PNG, GIF or WebP image.".to_string())?;
    let filename = std::path::Path::new(&filename)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("image-upload")
        .to_string();
    let part = Part::bytes(image)
        .file_name(filename)
        .mime_str(mime)
        .map_err(|e| format!("Could not prepare image upload: {e}"))?;
    let mut form = Form::new().part("file", part);
    for service in ["1", "2", "3", "4", "5", "6", "11", "13"] {
        form = form.text("service[]", service.to_string());
    }

    let manager = app.state::<warp::WarpManager>();
    let wireguard = app.state::<wireguard::WireGuardManager>();
    let client = manager.build_booru_client(&wireguard, &app.state::<dns::DnsManager>())?;
    let response = client
        .post("https://www.iqdb.org/")
        .header(
            reqwest::header::USER_AGENT,
            concat!(
                "MIRU/",
                env!("CARGO_PKG_VERSION"),
                " (reverse image search)"
            ),
        )
        .header(reqwest::header::ACCEPT, "text/html,application/xhtml+xml")
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Could not reach IQDB: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("IQDB returned HTTP {}.", response.status()));
    }
    let body = response
        .text()
        .await
        .map_err(|e| format!("Could not read IQDB's response: {e}"))?;
    let candidates = parse_iqdb_candidates(&body)?;
    if candidates.is_empty() {
        return Ok(IqdbSearchResult {
            posts: Vec::new(),
            errors: Vec::new(),
        });
    }

    let config_dir = app
        .path()
        .app_config_dir()
        .ok()
        .map(|path| path.join("boorus"));
    let tasks = candidates.into_iter().take(20).map(|candidate| {
        let client = client.clone();
        let config_dir = config_dir.clone();
        let max_rating = match rating_preference.as_str() {
            "sensitive" => 1,
            "questionable" => 2,
            "explicit" => 3,
            _ => 0,
        };
        let broad_ratings = rating_preference != "general";
        async move {
            let rating_supported = booru_config::load(&candidate.source, config_dir.as_deref())
                .map(|config| !config.rating_map.is_empty())
                .unwrap_or(false);
            let result = fetch_source(
                &client,
                &candidate.source,
                &format!("id:{}", candidate.id),
                1,
                std::collections::HashMap::new(),
                broad_ratings,
                config_dir.as_deref(),
            )
            .await;
            match result {
                Ok(result) => result
                    .posts
                    .into_iter()
                    .find(|post| {
                        let matches_candidate = post.id.to_string() == candidate.id
                            || post.source_id.as_deref() == Some(candidate.id.as_str());
                        let rating = match post.rating.as_str() {
                            "general" | "safe" => 0,
                            "sensitive" => 1,
                            "questionable" => 2,
                            "explicit" => 3,
                            _ => 4,
                        };
                        matches_candidate && (!rating_supported || rating <= max_rating)
                    })
                    .map(|post| IqdbPostMatch {
                        post,
                        similarity: candidate.similarity,
                    })
                    .ok_or_else(|| {
                        format!(
                            "{} post {} could not be loaded from its original source.",
                            candidate.source, candidate.id
                        )
                    }),
                Err(error) => Err(format!(
                    "{} post {}: {error}",
                    candidate.source, candidate.id
                )),
            }
        }
    });
    let results = futures_util::future::join_all(tasks).await;
    let mut posts = Vec::new();
    let mut errors = Vec::new();
    for result in results {
        match result {
            Ok(post) => {
                posts.push(post);
            }
            Err(error) => errors.push(error),
        }
    }
    Ok(IqdbSearchResult { posts, errors })
}

#[tauri::command]
async fn iqdb_search_image(
    app: AppHandle,
    image_base64: String,
    filename: String,
    rating_preference: String,
) -> Result<IqdbSearchResult, String> {
    let image = base64::engine::general_purpose::STANDARD
        .decode(image_base64)
        .map_err(|_| "The selected image could not be decoded.".to_string())?;
    iqdb_search_bytes(app, image, filename, rating_preference).await
}

#[tauri::command]
async fn iqdb_search_file(
    app: AppHandle,
    path: String,
    rating_preference: String,
) -> Result<IqdbSearchResult, String> {
    let path = match reqwest::Url::parse(&path) {
        Ok(url) if url.scheme() == "file" => url
            .to_file_path()
            .map_err(|_| "The selected image returned an invalid file URL.".to_string())?,
        Ok(_) => return Err("The selected image is not a local file.".into()),
        Err(_) => std::path::PathBuf::from(path),
    };
    let metadata = std::fs::metadata(&path)
        .map_err(|e| format!("Could not access the selected image: {e}"))?;
    if metadata.len() > 25 * 1024 * 1024 {
        return Err("Images must be 25 MB or smaller.".into());
    }
    let image =
        std::fs::read(&path).map_err(|e| format!("Could not read the selected image: {e}"))?;
    let filename = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("image-upload")
        .to_string();
    iqdb_search_bytes(app, image, filename, rating_preference).await
}

#[tauri::command]
fn write_backup_file(path: String, contents: String) -> Result<(), String> {
    let destination = std::path::PathBuf::from(path);
    if destination.file_name().is_none() {
        return Err("Please choose a valid backup file location.".to_string());
    }
    std::fs::write(&destination, contents)
        .map_err(|error| format!("Could not write the MIRU backup: {error}"))
}

#[tauri::command]
fn list_booru_configs(app: AppHandle) -> Result<Vec<booru_config::BooruConfig>, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|error| format!("Could not locate MIRU's configuration directory: {error}"))?
        .join("boorus");
    std::fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not prepare the custom booru directory: {error}"))?;
    booru_config::list(Some(&directory))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|_app| {
            #[cfg(target_os = "android")]
            android_keyring::set_android_keyring_credential_builder().map_err(|error| {
                std::io::Error::other(format!(
                    "Could not initialise Android secure storage: {error}"
                ))
            })?;
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("miru-media", media_proxy::protocol_handler)
        .register_asynchronous_uri_scheme_protocol("miru-favourite", favourites::protocol_handler)
        .manage(warp::WarpManager::default())
        .manage(dns::DnsManager::default())
        .manage(wireguard::WireGuardManager::default())
        .manage(steam_workshop::SteamWorkshopState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            search_boorus,
            write_backup_file,
            list_booru_configs,
            iqdb_search_image,
            iqdb_search_file,
            autocomplete_tags,
            autocomplete_users,
            app_pin_status,
            app_pin_set,
            app_pin_verify,
            app_pin_remove,
            source_credentials_store,
            source_credentials_clear,
            source_credentials_present,
            source_test_connection,
            download_image,
            latest_github_release,
            download_page_zip,
            steam_workshop::steam_workshop_login_start,
            steam_workshop::steam_workshop_auth_status,
            steam_workshop::steam_workshop_disconnect,
            steam_workshop::download_steam_workshop_item,
            steam_workshop::steam_workshop_preview,
            steam_workshop::steam_workshop_preview_cleanup,
            favourites::favourite_store,
            favourites::favourite_list,
            favourites::favourite_remove,
            photoprism_test_connection,
            photoprism_store_password,
            photoprism_upload,
            inspect_legacy_local_storage,
            miru_server_health,
            miru_server_pair,
            miru_server_sync,
            miru_server_unpair,
            dns::dns_set_config,
            warp::warp_start,
            warp::warp_stop,
            warp::warp_status,
            wireguard::wireguard_import,
            wireguard::wireguard_import_file,
            wireguard::wireguard_start,
            wireguard::wireguard_stop,
            wireguard::wireguard_status,
            wireguard::wireguard_test,
            wireguard::wireguard_clear
        ])
        .run(tauri::generate_context!())
        .expect("Error while running MIRU");
}

#[cfg(test)]
mod source_tests {
    use super::*;

    #[test]
    fn query_normalization_preserves_quoted_phrases_and_deduplicates_tokens() {
        assert_eq!(
            normalize_tag_query(r#"cat, CAT description:"two words, here" score:>50"#),
            r#"cat description:"two words, here" score:>50"#
        );
    }

    #[test]
    fn parses_iqdb_matches_and_ignores_unsupported_sources() {
        let html = r#"
            <div id="pages">
              <div><table>
                <tr><td>Your image</td></tr><tr><td><img src="/thu/upload.jpg"></td></tr>
                <tr><td>upload.jpg</td></tr><tr><td>100 x 100</td></tr>
              </table></div>
              <div><table>
                <tr><td>Best match</td></tr>
                <tr><td><a href="//danbooru.donmai.us/posts/12345"><img src="/match.jpg"></a></td></tr>
                <tr><td>Danbooru</td></tr><tr><td>Safe 1200 x 800</td></tr><tr><td>96.5%</td></tr>
              </table></div>
              <div><table>
                <tr><td>Additional match</td></tr>
                <tr><td><a href="https://zerochan.net/123"><img src="/other.jpg"></a></td></tr>
                <tr><td>Zerochan</td></tr><tr><td>Safe 800 x 800</td></tr><tr><td>90%</td></tr>
              </table></div>
            </div>"#;
        let candidates = parse_iqdb_candidates(html).unwrap();
        assert_eq!(candidates.len(), 1);
        assert_eq!(candidates[0].source, "Danbooru");
        assert_eq!(candidates[0].id, "12345");
        assert!((candidates[0].similarity - 0.965).abs() < 0.0001);
    }

    #[test]
    fn recognises_iqdb_supported_post_url_shapes() {
        assert_eq!(
            iqdb_candidate("https://yande.re/post/show/678", 0.9)
                .unwrap()
                .source,
            "Yande.re"
        );
        assert_eq!(
            iqdb_candidate("https://konachan.com/post/show/456", 0.8)
                .unwrap()
                .id,
            "456"
        );
        assert_eq!(
            iqdb_candidate("https://gelbooru.com/index.php?page=post&s=view&id=99", 0.7)
                .unwrap()
                .id,
            "99"
        );
        assert!(iqdb_candidate("https://e621.net/posts/123", 0.9).is_none());
    }

    #[test]
    fn imports_both_legacy_localstorage_formats_read_only() {
        let root = std::env::temp_dir().join(format!(
            "miru-import-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let old_dir = root.join("com.tauri.dev/localstorage");
        let dev_dir = root.join("com.z3lc.miru/localstorage");
        std::fs::create_dir_all(&old_dir).unwrap();
        std::fs::create_dir_all(&dev_dir).unwrap();
        let old_db = old_dir.join("tauri_localhost_0.localstorage");
        let dev_db = dev_dir.join("http_localhost_1420.localstorage");
        let unrelated_db = dev_dir.join("session.localstorage");
        fn make_db(path: &std::path::Path, rows: &[(&str, Vec<u8>)]) {
            let db = Connection::open(path).unwrap();
            db.execute(
                "CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value BLOB)",
                [],
            )
            .unwrap();
            for (key, value) in rows {
                db.execute(
                    "INSERT INTO ItemTable (key, value) VALUES (?1, ?2)",
                    rusqlite::params![key, value],
                )
                .unwrap();
            }
        }
        make_db(
            &old_db,
            &[
                ("miru-settings", br#"{"theme":"old"}"#.to_vec()),
                ("unrelated-cache", b"{}".to_vec()),
            ],
        );
        let utf16 = "[{\"id\":1}]"
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect();
        make_db(&dev_db, &[("miru-favourites", utf16)]);
        make_db(
            &unrelated_db,
            &[("miru-saved-posts", br#"[{"id":2}]"#.to_vec())],
        );
        let old_before = std::fs::read(&old_db).unwrap();
        let dev_before = std::fs::read(&dev_db).unwrap();
        let mut old_data = serde_json::Map::new();
        let mut dev_data = serde_json::Map::new();
        assert!(read_legacy_directory(&old_dir, &mut old_data).unwrap());
        read_legacy_database(&dev_db, &mut dev_data).unwrap();
        assert!(!old_data.contains_key("unrelated-cache"));
        assert!(!dev_data.contains_key("miru-saved-posts"));
        let sources = [("previous", &old_data), ("development", &dev_data)];
        let previous = selected_legacy_data(&sources, &["previous".to_string()]);
        let development = selected_legacy_data(&sources, &["development".to_string()]);
        let both = selected_legacy_data(
            &sources,
            &["previous".to_string(), "development".to_string()],
        );
        assert_eq!(previous["miru-settings"]["theme"], "old");
        assert!(!previous.contains_key("miru-favourites"));
        assert_eq!(development["miru-favourites"][0]["id"], 1);
        assert!(!development.contains_key("miru-settings"));
        assert!(both.contains_key("miru-settings") && both.contains_key("miru-favourites"));
        let none = selected_legacy_data(&sources, &[]);
        assert!(none.is_empty());
        assert_eq!(std::fs::read(&old_db).unwrap(), old_before);
        assert_eq!(std::fs::read(&dev_db).unwrap(), dev_before);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn treats_empty_xbooru_dapi_body_as_no_results() {
        let data = parse_provider_json("", "Xbooru").unwrap();
        assert_eq!(data, Value::Array(Vec::new()));
        assert!(extract_posts(data).is_empty());
        assert_eq!(
            parse_provider_json("  \n\t", "Xbooru").unwrap(),
            Value::Array(Vec::new())
        );
    }

    #[test]
    fn keeps_invalid_nonempty_provider_responses_as_errors() {
        assert!(parse_provider_json("<html>blocked</html>", "Xbooru").is_err());
        assert!(parse_provider_json("<html>blocked</html>", "TBIB").is_err());
        assert_eq!(
            parse_provider_json("", "TBIB").unwrap(),
            Value::Array(Vec::new())
        );
    }

    #[test]
    fn parses_xbooru_xml_tag_suggestions_with_categories_and_counts() {
        let body = r#"<?xml version="1.0" encoding="UTF-8"?>
            <tags type="array">
                <tag type="3" count="1" name="cat_soup" ambiguous="false" id="7511"/>
                <tag type="4" count="1" name="catseye" ambiguous="false" id="11474"/>
                <tag type="0" count="2" name="cataclaw" ambiguous="false" id="17163"/>
                <tag type="0" count="99" name="dog" ambiguous="false" id="1"/>
                <tag type="0" count="7" name="cat&amp;dog" ambiguous="false" id="2"/>
            </tags>"#;
        let suggestions = parse_dapi_tag_suggestions(body, "cat").unwrap();
        assert_eq!(suggestions.len(), 4);
        assert_eq!(suggestions[0].name, "cat_soup");
        assert_eq!(suggestions[0].category.as_deref(), Some("copyright"));
        assert_eq!(suggestions[0].count, Some(1));
        assert_eq!(suggestions[2].name, "cataclaw");
        assert_eq!(suggestions[2].category.as_deref(), Some("general"));
        assert_eq!(suggestions[2].count, Some(2));
        assert_eq!(suggestions[3].name, "cat&dog");
        assert!(parse_dapi_tag_suggestions("<tags><tag", "cat").is_err());
    }

    #[test]
    fn normalizes_tbib_url_and_available_metadata() {
        let post = serde_json::json!({
            "id": 17, "directory": 10028, "image": "sample.png", "hash": "abc123",
            "rating": "explicit", "width": 1200, "height": 800, "file_size": 4567,
            "created_at_i": 1735689600, "tags": "artist_tag character_tag"
        });
        let normalized = normalize(&post, "TBIB", "https://tbib.org").unwrap();
        assert_eq!(
            normalized.image_url,
            "https://tbib.org/images/10028/sample.png"
        );
        assert_eq!(normalized.md5.as_deref(), Some("abc123"));
        assert_eq!(normalized.rating, "explicit");
        assert_eq!((normalized.width, normalized.height), (1200, 800));
        assert_eq!(normalized.created_at, Some(serde_json::json!(1735689600)));
        assert_eq!(normalized.file_size, Some(4567));
        assert_eq!(normalized.tags, vec!["artist_tag", "character_tag"]);
    }

    #[test]
    fn normalizes_e621_categories_and_video_urls() {
        let post = serde_json::json!({
            "id": 42, "rating": "q", "score": 9,
            "files": {
                "meta": {"md5": "deadbeef", "ext": "webm"},
                "original": {"url": "https://static1.e621.net/data/x.webm", "width": 640, "height": 360},
                "sample": {"jpg": "https://static1.e621.net/sample/x.jpg"},
                "preview": {"jpg": "https://static1.e621.net/preview/x.jpg"}
            },
            "tags": {"general": ["animated"], "artist": ["animator_name"]}
        });
        let normalized = normalize(&post, "e621", "https://e621.net").unwrap();
        assert_eq!(normalized.media_kind, "video");
        assert_eq!(normalized.rating, "questionable");
        assert_eq!(normalized.artist, "animator_name");
        assert_eq!(
            normalized.tag_categories.unwrap()["general"],
            vec!["animated"]
        );
        assert_eq!(normalized.md5.as_deref(), Some("deadbeef"));
    }

    #[test]
    fn normalizes_wallhaven_string_id_colors_and_purity() {
        let post = serde_json::json!({
            "id": "ab12cd", "path": "https://w.wallhaven.cc/full/a.jpg", "purity": "nsfw",
            "dimension_x": 3840, "dimension_y": 2160, "favorites": 12,
            "thumbs": {"small": "https://wallhaven.cc/thumb/s.jpg", "large": "https://wallhaven.cc/thumb/l.jpg"},
            "colors": ["#123456"], "tags": [{"name": "anime"}]
        });
        let normalized = normalize(&post, "Wallhaven", "https://wallhaven.cc").unwrap();
        assert_eq!(normalized.source_id.as_deref(), Some("ab12cd"));
        assert_eq!(normalized.post_url, "https://wallhaven.cc/w/ab12cd");
        assert_eq!(normalized.rating, "explicit");
        assert_eq!(normalized.sample_url, "https://wallhaven.cc/thumb/l.jpg");
        assert_eq!(normalized.colors.unwrap(), vec!["#123456"]);
    }

    #[test]
    fn rating_maps_preserve_four_levels_and_provider_specific_aliases() {
        let map = std::collections::HashMap::from([
            ("g".to_string(), "general".to_string()),
            ("s".to_string(), "sensitive".to_string()),
            ("q".to_string(), "questionable".to_string()),
            ("e".to_string(), "explicit".to_string()),
        ]);
        for (raw, expected) in [
            ("g", "general"),
            ("s", "sensitive"),
            ("q", "questionable"),
            ("e", "explicit"),
        ] {
            let post = serde_json::json!({"rating": raw});
            assert_eq!(
                normalize_rating_with_map(&post, "Custom", "danbooru", Some(&map)),
                expected
            );
        }
        let philomena = serde_json::json!({"tags": ["safe", "suggestive"]});
        let pony_map = std::collections::HashMap::from([
            ("safe".to_string(), "general".to_string()),
            ("suggestive".to_string(), "sensitive".to_string()),
            ("questionable".to_string(), "questionable".to_string()),
            ("explicit".to_string(), "explicit".to_string()),
        ]);
        assert_eq!(
            normalize_rating_with_map(&philomena, "Custom Pony", "philomena", Some(&pony_map)),
            "sensitive"
        );
        let multiple = serde_json::json!({"tags": ["safe", "grimdark", "grotesque"]});
        let extended = std::collections::HashMap::from([
            ("safe".to_string(), "general".to_string()),
            ("grimdark".to_string(), "questionable".to_string()),
            ("grotesque".to_string(), "explicit".to_string()),
        ]);
        assert_eq!(
            normalize_rating_with_map(&multiple, "Custom Pony", "philomena", Some(&extended)),
            "explicit"
        );
        let custom =
            std::collections::HashMap::from([("clean".to_string(), "general".to_string())]);
        assert_eq!(
            normalize_rating_with_map(
                &serde_json::json!({"rating":"clean"}),
                "Custom",
                "moebooru",
                Some(&custom)
            ),
            "general"
        );
    }

    #[test]
    fn keeps_unknown_rating_distinct_and_maps_danbooru_sensitive() {
        let post =
            serde_json::json!({"id": 3, "file_url": "https://example.test/x.jpg", "rating": "s"});
        assert_eq!(
            normalize(&post, "Danbooru", "https://danbooru.donmai.us")
                .unwrap()
                .rating,
            "sensitive"
        );
        let unknown = serde_json::json!({"id": 4, "file_url": "https://example.test/y.jpg"});
        assert_eq!(
            normalize(&unknown, "Danbooru", "https://danbooru.donmai.us")
                .unwrap()
                .rating,
            "unknown"
        );
    }
}
