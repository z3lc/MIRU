use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use base64::{Engine, engine::general_purpose::STANDARD};
use ring::{
    aead::{AES_256_GCM, Aad, LessSafeKey, Nonce, UnboundKey},
    rand::{SecureRandom, SystemRandom},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, Runtime, UriSchemeContext, UriSchemeResponder, http};
use uuid::Uuid;

use crate::{BooruPost, media_proxy};

const KEYRING_USER: &str = "favourites-encryption-key";
const MAX_FAVOURITE_BYTES: usize = 50 * 1024 * 1024;
const MAX_METADATA_BYTES: usize = 1024 * 1024;
const NONCE_LEN: usize = 12;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FavouriteRecord {
    pub(crate) post: BooruPost,
    pub(crate) offline_available: bool,
    mime_type: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlainRecord {
    post: BooruPost,
    mime_type: String,
}

fn post_key(post: &BooruPost) -> String {
    format!("{}:{}", post.source, post.id)
}

fn clear_plaintext_media_cache<R: Runtime>(app: &AppHandle<R>, post: &BooruPost) {
    for value in [&post.image_url, &post.sample_url, &post.preview_url] {
        if let Ok(url) = reqwest::Url::parse(value) {
            media_proxy::remove_cached(app, &url);
        }
    }
}

fn identity_hash(identity: &str) -> String {
    Sha256::digest(identity.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn favourite_directory<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Could not locate MIRU's private app data directory: {error}"))?
        .join("favourites");
    fs::create_dir_all(&directory).map_err(|error| {
        format!("Could not create MIRU's private favourites directory: {error}")
    })?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&directory, fs::Permissions::from_mode(0o700))
            .map_err(|error| format!("Could not secure the favourites directory: {error}"))?;
    }
    Ok(directory)
}

fn metadata_path<R: Runtime>(app: &AppHandle<R>, identity: &str) -> Result<PathBuf, String> {
    Ok(favourite_directory(app)?.join(format!("{}.meta", identity_hash(identity))))
}

fn media_path<R: Runtime>(app: &AppHandle<R>, identity: &str) -> Result<PathBuf, String> {
    Ok(favourite_directory(app)?.join(format!("{}.media", identity_hash(identity))))
}

fn encryption_key() -> Result<[u8; 32], String> {
    let entry = keyring::Entry::new("miru", KEYRING_USER)
        .map_err(|error| format!("Secure favourites key storage is unavailable: {error}"))?;

    match entry.get_password() {
        Ok(encoded) => {
            let decoded = STANDARD
                .decode(encoded)
                .map_err(|_| "The secure favourites key is invalid.".to_string())?;
            decoded
                .try_into()
                .map_err(|_| "The secure favourites key has an invalid length.".to_string())
        }
        Err(keyring::Error::NoEntry) => {
            let mut key = [0u8; 32];
            SystemRandom::new()
                .fill(&mut key)
                .map_err(|_| "Could not generate an encryption key.".to_string())?;
            let encoded = STANDARD.encode(key);
            entry.set_password(&encoded).map_err(|error| {
                format!("Could not store the favourites encryption key securely: {error}")
            })?;
            let verified = entry.get_password().map_err(|error| {
                format!("Could not verify the favourites encryption key: {error}")
            })?;
            if verified != encoded {
                return Err("Favourites encryption key verification failed.".into());
            }
            Ok(key)
        }
        Err(error) => Err(format!(
            "Could not access the secure favourites key: {error}"
        )),
    }
}

fn encrypt_bytes_with_key(plaintext: &[u8], key: &[u8; 32]) -> Result<Vec<u8>, String> {
    let unbound = UnboundKey::new(&AES_256_GCM, key)
        .map_err(|_| "Could not initialise favourites encryption.".to_string())?;
    let cipher = LessSafeKey::new(unbound);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    SystemRandom::new()
        .fill(&mut nonce_bytes)
        .map_err(|_| "Could not generate an encryption nonce.".to_string())?;
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let mut ciphertext = plaintext.to_vec();
    cipher
        .seal_in_place_append_tag(nonce, Aad::empty(), &mut ciphertext)
        .map_err(|_| "Could not encrypt favourite data.".to_string())?;

    let mut output = Vec::with_capacity(NONCE_LEN + ciphertext.len());
    output.extend_from_slice(&nonce_bytes);
    output.extend_from_slice(&ciphertext);
    Ok(output)
}

fn encrypt_bytes(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    encrypt_bytes_with_key(plaintext, &encryption_key()?)
}

fn decrypt_bytes_with_key(encoded: &[u8], key: &[u8; 32]) -> Result<Vec<u8>, String> {
    if encoded.len() < NONCE_LEN + 16 {
        return Err("Encrypted favourite file is incomplete.".into());
    }
    let nonce_bytes: [u8; NONCE_LEN] = encoded[..NONCE_LEN]
        .try_into()
        .map_err(|_| "Encrypted favourite has an invalid nonce.".to_string())?;
    let unbound = UnboundKey::new(&AES_256_GCM, key)
        .map_err(|_| "Could not initialise favourites decryption.".to_string())?;
    let cipher = LessSafeKey::new(unbound);
    let mut ciphertext = encoded[NONCE_LEN..].to_vec();
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let plaintext = cipher
        .open_in_place(nonce, Aad::empty(), &mut ciphertext)
        .map_err(|_| {
            "Favourite authentication failed. The file may be damaged or the key may have changed."
                .to_string()
        })?;
    Ok(plaintext.to_vec())
}

fn decrypt_bytes(encoded: &[u8]) -> Result<Vec<u8>, String> {
    decrypt_bytes_with_key(encoded, &encryption_key()?)
}

fn write_encrypted_file(path: &Path, plaintext: &[u8]) -> Result<(), String> {
    let encoded = encrypt_bytes(plaintext)?;
    let temporary = path.with_extension(format!("tmp-{}", Uuid::new_v4()));
    let mut file = fs::File::create(&temporary)
        .map_err(|error| format!("Could not create encrypted favourite file: {error}"))?;
    file.write_all(&encoded)
        .and_then(|_| file.sync_all())
        .map_err(|error| {
            let _ = fs::remove_file(&temporary);
            format!("Could not write encrypted favourite file: {error}")
        })?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Err(error) = fs::set_permissions(&temporary, fs::Permissions::from_mode(0o600)) {
            let _ = fs::remove_file(&temporary);
            return Err(format!(
                "Could not secure encrypted favourite file: {error}"
            ));
        }
    }
    fs::rename(&temporary, path).map_err(|error| {
        let _ = fs::remove_file(&temporary);
        format!("Could not finish saving encrypted favourite file: {error}")
    })?;
    Ok(())
}

fn write_metadata<R: Runtime>(
    app: &AppHandle<R>,
    identity: &str,
    record: &PlainRecord,
) -> Result<(), String> {
    let path = metadata_path(app, identity)?;
    let metadata = serde_json::to_vec(record)
        .map_err(|error| format!("Could not encode favourite metadata: {error}"))?;
    if metadata.len() > MAX_METADATA_BYTES {
        return Err("Favourite metadata exceeds the storage limit.".into());
    }
    write_encrypted_file(&path, &metadata)
}

fn read_metadata<R: Runtime>(app: &AppHandle<R>, identity: &str) -> Result<PlainRecord, String> {
    let path = metadata_path(app, identity)?;
    let metadata = fs::read(&path)
        .map_err(|error| format!("Favourite metadata is not stored locally: {error}"))?;
    if metadata.len() > MAX_METADATA_BYTES + NONCE_LEN + 16 {
        return Err("Encrypted favourite metadata exceeds the storage limit.".into());
    }
    let plaintext = decrypt_bytes(&metadata)?;
    let record = serde_json::from_slice::<PlainRecord>(&plaintext)
        .map_err(|error| format!("Could not read encrypted favourite metadata: {error}"))?;
    if post_key(&record.post) != identity {
        return Err("Favourite identity does not match its encrypted metadata.".into());
    }
    Ok(record)
}

fn write_media<R: Runtime>(app: &AppHandle<R>, identity: &str, media: &[u8]) -> Result<(), String> {
    if media.is_empty() || media.len() > MAX_FAVOURITE_BYTES {
        return Err("Favourite media is empty or exceeds the 50 MB offline limit.".into());
    }
    let path = media_path(app, identity)?;
    write_encrypted_file(&path, media)
}

fn read_media<R: Runtime>(app: &AppHandle<R>, identity: &str) -> Result<Vec<u8>, String> {
    let path = media_path(app, identity)?;
    let metadata =
        fs::metadata(&path).map_err(|error| format!("Offline media is unavailable: {error}"))?;
    if metadata.len() as usize > MAX_FAVOURITE_BYTES + NONCE_LEN + 16 {
        return Err("Encrypted favourite media exceeds the storage limit.".into());
    }
    let encoded = fs::read(path)
        .map_err(|error| format!("Could not read encrypted favourite media: {error}"))?;
    decrypt_bytes(&encoded)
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

fn media_response(status: http::StatusCode, mime: &str, body: Vec<u8>) -> http::Response<Vec<u8>> {
    http::Response::builder()
        .status(status)
        .header(http::header::CONTENT_TYPE, mime)
        .header(http::header::CACHE_CONTROL, "no-store")
        .body(body)
        .unwrap_or_else(|_| http::Response::new(Vec::new()))
}

pub fn protocol_handler<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: http::Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    let response = if request.method() != http::Method::GET
        && request.method() != http::Method::HEAD
    {
        media_response(
            http::StatusCode::METHOD_NOT_ALLOWED,
            "text/plain",
            Vec::new(),
        )
    } else if request
        .uri()
        .authority()
        .map(|authority| authority.as_str())
        != Some("localhost")
    {
        media_response(http::StatusCode::BAD_REQUEST, "text/plain", Vec::new())
    } else if let Some(encoded) = request.uri().path().strip_prefix('/') {
        if let Some(identity) = decode_component(encoded) {
            match (read_metadata(&app, &identity), read_media(&app, &identity)) {
                (Ok(record), Ok(media)) if !record.mime_type.is_empty() && !media.is_empty() => {
                    let body = if request.method() == http::Method::HEAD {
                        Vec::new()
                    } else {
                        media
                    };
                    media_response(http::StatusCode::OK, &record.mime_type, body)
                }
                _ => media_response(http::StatusCode::NOT_FOUND, "text/plain", Vec::new()),
            }
        } else {
            media_response(http::StatusCode::BAD_REQUEST, "text/plain", Vec::new())
        }
    } else {
        media_response(http::StatusCode::BAD_REQUEST, "text/plain", Vec::new())
    };
    responder.respond(response);
}

#[tauri::command]
pub(crate) async fn favourite_store(
    app: AppHandle,
    post: BooruPost,
) -> Result<FavouriteRecord, String> {
    let identity = post_key(&post);
    let url = reqwest::Url::parse(&post.image_url)
        .map_err(|_| "Favourite has an invalid media URL.".to_string())?;
    let host = url.host_str().unwrap_or("<no-host>");
    eprintln!("[MIRU favourites] store start key={identity} host={host}");

    if let Ok(record) = read_metadata(&app, &identity) {
        if !record.mime_type.is_empty() && read_media(&app, &identity).is_ok() {
            eprintln!("[MIRU favourites] already offline key={identity}");
            return Ok(FavouriteRecord {
                post: record.post,
                offline_available: true,
                mime_type: record.mime_type,
            });
        }
    }

    // Save encrypted metadata first, so an interrupted or offline download remains retryable.
    let pending = PlainRecord {
        post: post.clone(),
        mime_type: String::new(),
    };
    write_metadata(&app, &identity, &pending).map_err(|error| {
        eprintln!("[MIRU favourites] metadata write failed key={identity}: {error}");
        error
    })?;
    clear_plaintext_media_cache(&app, &post);

    let (media, mime_type) = media_proxy::fetch_original_uncached(app.clone(), &url)
        .await
        .map_err(|error| {
            eprintln!("[MIRU favourites] image fetch failed key={identity} host={host}: {error}");
            format!("Could not download image from {host}: {error}")
        })?;
    if media.is_empty() || media.len() > MAX_FAVOURITE_BYTES {
        let error = "Favourite media is empty or exceeds the 50 MB offline limit.";
        eprintln!(
            "[MIRU favourites] invalid media key={identity} host={host} bytes={}: {error}",
            media.len()
        );
        return Err(error.into());
    }

    // Write media before marking metadata as complete. An interrupted write leaves
    // the encrypted pending record retryable rather than falsely marked offline-ready.
    write_media(&app, &identity, &media).map_err(|error| {
        eprintln!("[MIRU favourites] encrypted media write failed key={identity}: {error}");
        error
    })?;
    clear_plaintext_media_cache(&app, &post);
    let complete = PlainRecord {
        post: post.clone(),
        mime_type: mime_type.clone(),
    };
    write_metadata(&app, &identity, &complete).map_err(|error| {
        eprintln!("[MIRU favourites] final metadata write failed key={identity}: {error}");
        error
    })?;
    Ok(FavouriteRecord {
        post,
        offline_available: true,
        mime_type,
    })
}

fn favourite_list_sync(app: AppHandle) -> Result<Vec<FavouriteRecord>, String> {
    let directory = favourite_directory(&app)?;
    let entries = fs::read_dir(directory)
        .map_err(|error| format!("Could not list encrypted favourites: {error}"))?;
    let mut records = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("meta") {
            continue;
        }
        let encoded = fs::read(&path)
            .map_err(|error| format!("Could not read encrypted favourite metadata: {error}"))?;
        if encoded.len() > MAX_METADATA_BYTES + NONCE_LEN + 16 {
            return Err("Encrypted favourite metadata exceeds the storage limit.".into());
        }
        let plaintext = decrypt_bytes(&encoded)?;
        let record = serde_json::from_slice::<PlainRecord>(&plaintext)
            .map_err(|error| format!("Could not read encrypted favourite metadata: {error}"))?;
        let identity = post_key(&record.post);
        if path.file_stem().and_then(|value| value.to_str())
            != Some(identity_hash(&identity).as_str())
        {
            return Err("Encrypted favourite filename does not match its metadata.".into());
        }
        let media_is_present = media_path(&app, &identity)?.is_file();
        records.push(FavouriteRecord {
            post: record.post,
            offline_available: media_is_present && !record.mime_type.is_empty(),
            mime_type: record.mime_type,
        });
    }
    Ok(records)
}

#[tauri::command]
pub(crate) async fn favourite_list(app: AppHandle) -> Result<Vec<FavouriteRecord>, String> {
    tauri::async_runtime::spawn_blocking(move || favourite_list_sync(app))
        .await
        .map_err(|error| format!("Could not load encrypted favourites: {error}"))?
}

#[tauri::command]
pub(crate) fn favourite_remove(app: AppHandle, key: String) -> Result<(), String> {
    if let Ok(record) = read_metadata(&app, &key) {
        clear_plaintext_media_cache(&app, &record.post);
    }
    let metadata = metadata_path(&app, &key)?;
    let media = media_path(&app, &key)?;
    for path in [metadata, media] {
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(format!("Could not remove encrypted favourite: {error}")),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypted_metadata_and_media_are_authenticated() {
        let key = [7u8; 32];
        let metadata = br#"{"tags":["cat","blue_eyes"],"rating":"safe"}"#;
        let media = b"fake image bytes";
        let encrypted_metadata = encrypt_bytes_with_key(metadata, &key).unwrap();
        let encrypted_media = encrypt_bytes_with_key(media, &key).unwrap();
        assert!(
            !encrypted_metadata
                .windows(metadata.len())
                .any(|window| window == metadata.as_slice())
        );
        assert!(
            !encrypted_media
                .windows(media.len())
                .any(|window| window == media.as_slice())
        );
        assert_eq!(
            decrypt_bytes_with_key(&encrypted_metadata, &key).unwrap(),
            metadata.to_vec()
        );
        assert_eq!(
            decrypt_bytes_with_key(&encrypted_media, &key).unwrap(),
            media.to_vec()
        );

        let mut damaged = encrypted_media;
        *damaged.last_mut().unwrap() ^= 1;
        assert!(decrypt_bytes_with_key(&damaged, &key).is_err());
    }
}
