
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::hash::{Hash, Hasher};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use keyring::Entry;
use reqwest::multipart::{Form, Part};
use uuid::Uuid;
mod warp;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct BooruPost {
    id: u64,
    source: String,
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
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchResult {
    posts: Vec<BooruPost>,
    errors: Vec<String>,
}

fn string_value(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

fn first_string(post: &Value, keys: &[&str]) -> String {
    keys.iter()
        .map(|key| string_value(&post[*key]))
        .find(|value| !value.is_empty())
        .unwrap_or_default()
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
    let tag_string = first_string(
        post,
        &[
            "tag_string",
            "tags",
            "tag_string_general",
        ],
    );

    if !tag_string.is_empty() {
        return tag_string
            .split_whitespace()
            .map(String::from)
            .collect();
    }

    // Some APIs provide tags as an array.
    match &post["tags"] {
        Value::Array(items) => items
            .iter()
            .map(string_value)
            .filter(|tag| !tag.is_empty())
            .collect(),

        _ => Vec::new(),
    }
}

fn post_url(source: &str, base: &str, id: u64) -> String {
    match source {
        "Yande.re" | "Konachan" => {
            format!("{}/post/show/{}", base, id)
        }
        "Safebooru" => {
            format!(
                "{}/index.php?page=post&s=view&id={}",
                base, id
            )
        }
        _ => format!("{}/posts/{}", base, id),
    }
}

fn normalize(post: &Value, source: &str, base: &str) -> Option<BooruPost> {
    let id = number_value(&post["id"]);

let image_url = first_string(
    post,
    &[
        "file_url",
        "jpeg_url",
        "sample_url",
    ],
);

if image_url.is_empty() {
    return None;
}

let sample_url = first_string(
    post,
    &[
        "sample_url",
        "jpeg_url",
        "file_url",
    ],
);

let preview_url = first_string(
    post,
    &[
        "preview_url",
        "preview_file_url",
        "sample_url",
        "jpeg_url",
        "file_url",
    ],
);

    let tags = extract_tags(post);

    let artist = {
        let direct = first_string(
            post,
            &[
                "tag_string_artist",
                "artist",
            ],
        );

        if !direct.is_empty() {
            direct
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
    let api_extension = first_string(post, &["file_ext", "file_extension"]);

 let api_file_type = if !api_extension.is_empty() {
    media_extension(&format!(
        "file.{}",
        api_extension.trim_start_matches('.')
    ))
} else {
    "IMAGE".to_string()
};

let url_file_type = media_extension(&image_url);

let file_type = if api_file_type != "IMAGE" {
    api_file_type
} else {
    url_file_type
};

    let media_kind = media_kind(&file_type);

    Some(BooruPost {
        id,
        source: source.to_string(),
        post_url: post_url(source, base, id),
        image_url,
        sample_url,
        preview_url,
        tags,
        rating: first_string(post, &["rating"]),
        score: post["score"].as_i64().unwrap_or(0),
        artist,
        width: number_u32(post, &["image_width", "width"]),
        height: number_u32(post, &["image_height", "height"]),
        file_type,
        media_kind,
    })
}

fn extract_posts(data: Value) -> Vec<Value> {
    match data {
        Value::Array(posts) => posts,

        Value::Object(object) => match object.get("post") {
            Some(Value::Array(posts)) => posts.clone(),
            Some(Value::Object(post)) => vec![Value::Object(post.clone())],
            _ => Vec::new(),
        },

        _ => Vec::new(),
    }
}

fn deduplicate_posts(posts: &mut Vec<BooruPost>) {
    use std::collections::HashSet;

    let mut seen_ids = HashSet::new();
    let mut seen_images = HashSet::new();

    posts.retain(|post| {
        let id_key = (post.source.clone(), post.id);

        let image_key = (
            post.source.clone(),
            post.image_url
                .split('?')
                .next()
                .unwrap_or(&post.image_url)
                .to_string(),
        );

        let new_id = post.id == 0 || seen_ids.insert(id_key);
        let new_image = seen_images.insert(image_key);

        new_id && new_image
    });
}


fn normalize_tag_query(input: &str) -> String {
    let mut seen = std::collections::HashSet::new();

    input
        .split(|c: char| c.is_whitespace() || c == ',')
        .map(str::trim)
        .filter(|tag| !tag.is_empty())
        .filter(|tag| seen.insert(tag.to_string()))
        .collect::<Vec<_>>()
        .join(" ")
}


async fn fetch_source(
    client: &Client,
    source: &str,
    tags: &str,
    page: u32,
) -> Result<Vec<BooruPost>, String> {
    let (base, endpoint, api_type) = match source {
        "Danbooru" => (
            "https://danbooru.donmai.us",
            "/posts.json",
            "danbooru",
        ),
        "Yande.re" => (
            "https://yande.re",
            "/post.json",
            "moebooru",
        ),
        "Konachan" => (
            "https://konachan.com",
            "/post.json",
            "moebooru",
        ),
        "Safebooru" => (
            "https://safebooru.org",
            "/index.php",
            "gelbooru",
        ),
        _ => return Err("Unknown source".to_string()),
    };

    let url = format!("{base}{endpoint}");

    let params = match api_type {
        "gelbooru" => vec![
            ("page", "dapi".to_string()),
            ("s", "post".to_string()),
            ("q", "index".to_string()),
            ("json", "1".to_string()),
            ("limit", "30".to_string()),
            ("pid", (page - 1).to_string()),
            ("tags", tags.to_string()),
        ],
        _ => vec![
            ("limit", "30".to_string()),
            ("page", page.to_string()),
            ("tags", tags.to_string()),
        ],
    };

    let mut request = client
        .get(&url)
        .query(&params)
        .header(
            reqwest::header::USER_AGENT,
            "MIRU/0.1 (desktop booru client)",
        )
        .header(
            reqwest::header::ACCEPT,
            "application/json, text/javascript, */*; q=0.01",
        );

    // Identify the originating site to providers that use referrer checks.
    if source == "Yande.re" || source == "Konachan" {
        request = request.header(reqwest::header::REFERER, format!("{base}/"));
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("Request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        let body = body.trim();

        return Err(format!(
            "HTTP {status}: {}",
            if body.is_empty() {
                "The server returned no error details.".to_string()
            } else {
                body.chars().take(1000).collect::<String>()
            }
        ));
    }

    let data: Value = response
        .json()
        .await
        .map_err(|e| format!("Invalid API response: {e}"))?;

    let posts = extract_posts(data);

    Ok(posts
        .iter()
        .filter_map(|post| normalize(post, source, base))
        .collect())
}

fn cache_filename(source: &str, tags: &str, page: u32) -> String {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();

   "miru-cache-v3".hash(&mut hasher);
    source.hash(&mut hasher);
    tags.hash(&mut hasher);
    page.hash(&mut hasher);

    format!("{:016x}.json", hasher.finish())
}

fn read_cache(path: &std::path::Path) -> Option<SearchResult> {
    let contents = std::fs::read_to_string(path).ok()?;
    let cached: Value = serde_json::from_str(&contents).ok()?;

let version = cached["version"].as_u64()?;

if version != 3 {
    return None;
}

let saved_at = cached["savedAt"].as_u64()?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_secs();

if now.saturating_sub(saved_at) > 24 * 60 * 60 {
        let _ = std::fs::remove_file(path);
        return None;
    }

    serde_json::from_value(cached["result"].clone()).ok()
}

fn write_cache(path: &std::path::Path, result: &SearchResult) {
    let saved_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

let cached = serde_json::json!({
    "version": 3,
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
) -> SearchResult {
    let tags = normalize_tag_query(&tags);
    let page = page.max(1);
    let cache_dir = app.path().app_cache_dir().ok();

    // 1. Get a shared lock for this exact search.
    let manager = app.state::<warp::WarpManager>();

    let search_key = format!("{source}\0{tags}\0{page}");

    let search_lock = match manager.search_lock(&search_key) {
        Ok(lock) => lock,
        Err(error) => {
            return SearchResult {
                posts: Vec::new(),
                errors: vec![error],
            };
        }
    };

    // Identical searches wait here. Different searches remain independent.
    let _search_guard = search_lock.lock().await;

    // 2. Check the cache AFTER acquiring the lock.
    // Another identical search may have populated it while we waited.
    if cache_size_mb > 0 {
        if let Some(directory) = &cache_dir {
            let _ = std::fs::create_dir_all(directory);

            let filename = cache_filename(&source, &tags, page);
            let path = directory.join(filename);

            if let Some(cached) = read_cache(&path) {
                return cached;
            }
        }
    }
    
    let sources: Vec<&str> = if source == "All" {
        vec!["Danbooru", "Yande.re", "Konachan", "Safebooru"]
    } else {
        vec![source.as_str()]
    };

    // 3. Obtain the reusable WARP-aware client.
    let client = match manager.build_booru_client() {
        Ok(client) => client,
        Err(error) => {
            return SearchResult {
                posts: Vec::new(),
                errors: vec![error],
            };
        }
    };

    // 4. Query all selected providers concurrently.
let responses = futures_util::future::join_all(
    sources.into_iter().map(|name| {
        let client = client.clone();
        let tags = tags.clone();

        async move {
            let response = fetch_source(&client, name, &tags, page).await;
            (name, response)
        }
    })
)
.await;

    let mut posts = Vec::new();
    let mut errors = Vec::new();

    for (name, response) in responses {
        match response {
            Ok(mut results) => posts.append(&mut results),
            Err(error) => errors.push(format!("{}: {}", name, error)),
        }
    }

    // 5 Deduplicate the combined results.
    let mut result = SearchResult { posts, errors };
    deduplicate_posts(&mut result.posts);

    // 6. Cache only completely successful searches.
    if result.errors.is_empty() && cache_size_mb > 0 {
        if let Some(directory) = &cache_dir {
            let filename = cache_filename(&source, &tags, page);
            let path = directory.join(filename);

            write_cache(&path, &result);
            prune_cache(directory, cache_size_mb);
        }
    }

    result
}


#[tauri::command]
async fn download_image(
    app: AppHandle,
    url: String,
    path: String,
) -> Result<(), String> {
    use std::io::Write;
    use tauri::Emitter;

    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Invalid image URL".to_string());
    }

    let client = Client::builder()
        .user_agent("MIRU/0.1")
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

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

    let mut file = std::fs::File::create(&path)
        .map_err(|e| format!("Could not create file: {}", e))?;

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
                "path": path,
                "downloaded": downloaded,
                "total": total,
            }),
        );
    }

    file.flush()
        .map_err(|e| format!("Could not finish writing file: {}", e))?;

    Ok(())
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

    if !server_url.starts_with("https://")
        && !server_url.starts_with("http://")
    {
        return Err("Please enter a valid HTTP or HTTPS URL.".to_string());
    }

    if username.is_empty() || app_password.is_empty() {
        return Err("Username and app password are required.".to_string());
    }

    let client = Client::builder()
        .user_agent("MIRU/0.1")
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("Could not create HTTP client: {}", e))?;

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
    server_url: String,
    image_url: String,
) -> Result<String, String> {
    const MAX_SIZE: usize = 50 * 1024 * 1024;

    let server_url = server_url.trim().trim_end_matches('/');
    let image_url = image_url.trim();

    if !server_url.starts_with("https://") && !server_url.starts_with("http://") {
        return Err("Invalid PhotoPrism server URL.".into());
    }

    let parsed_image_url = reqwest::Url::parse(image_url)
        .map_err(|_| "Invalid image URL.".to_string())?;

    if !["http", "https"].contains(&parsed_image_url.scheme()) {
        return Err("Image URL must use HTTP or HTTPS.".into());
    }

    let entry = keyring::Entry::new("miru", "photoprism")
        .map_err(|e| format!("Keyring error: {e}"))?;

    let password = entry.get_password()
        .map_err(|e| format!("Could not retrieve PhotoPrism password: {e}"))?;

    let client = Client::builder()
        .user_agent("MIRU/0.1")
        .timeout(std::time::Duration::from_secs(90))
        .build()
        .map_err(|e| e.to_string())?;

    let auth = format!("Bearer {password}");

    // Identify the PhotoPrism account.
    let session = client
        .get(format!("{server_url}/api/v1/session"))
        .header(reqwest::header::AUTHORIZATION, &auth)
        .send()
        .await
        .map_err(|e| format!("Could not contact PhotoPrism: {e}"))?;

    if !session.status().is_success() {
        return Err(format!("PhotoPrism authentication failed: HTTP {}", session.status()));
    }

    let session_data: Value = session.json()
        .await
        .map_err(|e| format!("Invalid PhotoPrism session response: {e}"))?;

    let uid = session_data
        .get("user")
        .and_then(|u| u.get("UID").or_else(|| u.get("uid")))
        .and_then(Value::as_str)
        .ok_or("Could not find your PhotoPrism user ID.")?;

    // Download the original image.
    let mut image_response = client
        .get(parsed_image_url)
        .send()
        .await
        .map_err(|e| format!("Could not download image: {e}"))?;

    if !image_response.status().is_success() {
        return Err(format!("Image server returned HTTP {}", image_response.status()));
    }

    if image_response.content_length().is_some_and(|n| n > MAX_SIZE as u64) {
        return Err("Image is larger than the 50 MB upload limit.".into());
    }

    let mime = image_response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .split(';')
        .next()
        .unwrap_or("application/octet-stream")
        .to_string();

    let filename = image_url
        .split('/')
        .next_back()
        .unwrap_or("miru-upload")
        .split('?')
        .next()
        .unwrap_or("miru-upload");

    let filename = if filename.is_empty() {
        "miru-upload"
    } else {
        filename
    };

    let mut bytes = Vec::new();

    while let Some(chunk) = image_response.chunk().await
        .map_err(|e| format!("Image download failed: {e}"))?
    {
        if bytes.len() + chunk.len() > MAX_SIZE {
            return Err("Image exceeds the 50 MB upload limit.".into());
        }

        bytes.extend_from_slice(&chunk);
    }

    // Upload into PhotoPrism's temporary upload area.
    let token = Uuid::new_v4().simple().to_string();

    let part = Part::bytes(bytes)
        .file_name(filename.to_string())
        .mime_str(&mime)
        .map_err(|e| e.to_string())?;

    let form = Form::new().part("files", part);

    let upload_url = format!("{server_url}/api/v1/users/{uid}/upload/{token}");

    let upload = client
        .post(&upload_url)
        .header(reqwest::header::AUTHORIZATION, &auth)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Upload failed: {e}"))?;

    if !upload.status().is_success() {
        return Err(format!("PhotoPrism rejected the upload: HTTP {}", upload.status()));
    }

    // Tell PhotoPrism to import and index the uploaded file.
    let import = client
        .put(&upload_url)
        .header(reqwest::header::AUTHORIZATION, &auth)
        .json(&serde_json::json!({ "albums": [] }))
        .send()
        .await
        .map_err(|e| format!("Import request failed: {e}"))?;

    if !import.status().is_success() {
        return Err(format!("PhotoPrism could not import the image: HTTP {}", import.status()));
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
        let entry = Entry::new("miru", "photoprism")
            .map_err(|e| format!("Keyring error: {e}"))?;

        entry.set_password(password)
            .map_err(|e| format!("Save failed: {e}"))?;
    }

    // New keyring entry, independent of the one used to save.
    let verify = Entry::new("miru", "photoprism")
        .map_err(|e| format!("Verification entry failed: {e}"))?;

    let saved = verify.get_password()
        .map_err(|e| format!("Fresh keyring lookup failed: {e}"))?;

    if saved != password {
        return Err("Fresh keyring lookup returned a different password.".into());
    }

    Ok(())
}




#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(warp::WarpManager::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            search_boorus,
            download_image,
            photoprism_test_connection,
            photoprism_store_password,
            photoprism_upload,
            warp::warp_start,
            warp::warp_stop,
            warp::warp_status
        ])
        .run(tauri::generate_context!())
        .expect("Error while running MIRU");
}