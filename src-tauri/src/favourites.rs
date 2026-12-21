use std::{
    fs,
    io::Write,
    path::PathBuf,
};

use base64::{engine::general_purpose::STANDARD, Engine};
use ring::{
    aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM},
    rand::{SecureRandom, SystemRandom},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{http, AppHandle, Manager, Runtime, UriSchemeContext, UriSchemeResponder};
use uuid::Uuid;

use crate::{media_proxy, BooruPost};

const KEYRING_USER: &str = "favourites-encryption-key";
const MAX_FAVOURITE_BYTES: usize = 50 * 1024 * 1024;
const NONCE_LEN: usize = 12;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FavouriteRecord {
    pub(crate) post: BooruPost,
    pub(crate) offline_available: bool,
    mime_type: String,
}

fn post_key(post: &BooruPost) -> String {
    format!("{}:{}", post.source, post.id)
}

fn favourite_directory<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let directory = app.path().app_data_dir()
        .map_err(|error| format!("Could not locate MIRU's private app data directory: {error}"))?
        .join("favourites");
    fs::create_dir_all(&directory)
        .map_err(|error| format!("Could not create MIRU's private favourites directory: {error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&directory, fs::Permissions::from_mode(0o700))
            .map_err(|error| format!("Could not secure the favourites directory: {error}"))?;
    }
    Ok(directory)
}

fn record_path<R: Runtime>(app: &AppHandle<R>, identity: &str) -> Result<PathBuf, String> {
    let digest = Sha256::digest(identity.as_bytes());
    let name = digest.iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    Ok(favourite_directory(app)?.join(format!("{name}.miru")))
}

fn encryption_key() -> Result<[u8; 32], String> {
    let entry = keyring::Entry::new("miru", KEYRING_USER)
        .map_err(|error| format!("Secure favourites key storage is unavailable: {error}"))?;

    match entry.get_password() {
        Ok(encoded) => {
            let decoded = STANDARD.decode(encoded)
                .map_err(|_| "The secure favourites key is invalid.".to_string())?;
            decoded.try_into().map_err(|_| "The secure favourites key has an invalid length.".to_string())
        }
        Err(keyring::Error::NoEntry) => {
            let random = SystemRandom::new();
            let mut key = [0u8; 32];
            random.fill(&mut key).map_err(|_| "Could not generate an encryption key.".to_string())?;
            let encoded = STANDARD.encode(key);
            entry.set_password(&encoded)
                .map_err(|error| format!("Could not store the favourites encryption key securely: {error}"))?;
            let verified = entry.get_password()
                .map_err(|error| format!("Could not verify the favourites encryption key: {error}"))?;
            if verified != encoded {
                return Err("Favourites encryption key verification failed.".into());
            }
            Ok(key)
        }
        Err(error) => Err(format!("Could not access the secure favourites key: {error}")),
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlainRecord {
    post: BooruPost,
    mime_type: String,
}

fn encrypt_record_with_key(record: &PlainRecord, media: &[u8], key: &[u8; 32]) -> Result<Vec<u8>, String> {
    let metadata = serde_json::to_vec(record)
        .map_err(|error| format!("Could not encode favourite metadata: {error}"))?;
    let metadata_len = u32::try_from(metadata.len())
        .map_err(|_| "Favourite metadata is too large.".to_string())?;
    let mut plaintext = Vec::with_capacity(4 + metadata.len() + media.len());
    plaintext.extend_from_slice(&metadata_len.to_be_bytes());
    plaintext.extend_from_slice(&metadata);
    plaintext.extend_from_slice(media);

    let unbound = UnboundKey::new(&AES_256_GCM, key)
        .map_err(|_| "Could not initialise favourites encryption.".to_string())?;
    let cipher = LessSafeKey::new(unbound);
    let mut nonce_bytes = [0u8; NONCE_LEN];
    SystemRandom::new().fill(&mut nonce_bytes)
        .map_err(|_| "Could not generate an encryption nonce.".to_string())?;
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    cipher.seal_in_place_append_tag(nonce, Aad::empty(), &mut plaintext)
        .map_err(|_| "Could not encrypt favourite data.".to_string())?;

    let mut output = Vec::with_capacity(NONCE_LEN + plaintext.len());
    output.extend_from_slice(&nonce_bytes);
    output.extend_from_slice(&plaintext);
    Ok(output)
}

fn encrypt_record(record: &PlainRecord, media: &[u8]) -> Result<Vec<u8>, String> {
    let key = encryption_key()?;
    encrypt_record_with_key(record, media, &key)
}

fn decrypt_record_with_key(encoded: &[u8], key: &[u8; 32]) -> Result<(PlainRecord, Vec<u8>), String> {
    if encoded.len() < NONCE_LEN + 4 + 16 {
        return Err("Encrypted favourite is incomplete.".into());
    }
    let nonce_bytes: [u8; NONCE_LEN] = encoded[..NONCE_LEN].try_into()
        .map_err(|_| "Encrypted favourite has an invalid nonce.".to_string())?;
    let unbound = UnboundKey::new(&AES_256_GCM, key)
        .map_err(|_| "Could not initialise favourites decryption.".to_string())?;
    let cipher = LessSafeKey::new(unbound);
    let mut ciphertext = encoded[NONCE_LEN..].to_vec();
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);
    let plaintext = cipher.open_in_place(nonce, Aad::empty(), &mut ciphertext)
        .map_err(|_| "Favourite authentication failed. The file may be damaged or the key may have changed.".to_string())?;

    if plaintext.len() < 4 {
        return Err("Decrypted favourite metadata is incomplete.".into());
    }
    let metadata_len = u32::from_be_bytes(plaintext[..4].try_into().unwrap()) as usize;
    let metadata_end = 4usize.checked_add(metadata_len)
        .filter(|end| *end <= plaintext.len())
        .ok_or_else(|| "Decrypted favourite metadata has an invalid length.".to_string())?;
    let record = serde_json::from_slice::<PlainRecord>(&plaintext[4..metadata_end])
        .map_err(|error| format!("Could not read favourite metadata: {error}"))?;
    let media = plaintext[metadata_end..].to_vec();
    Ok((record, media))
}

fn decrypt_record(encoded: &[u8]) -> Result<(PlainRecord, Vec<u8>), String> {
    let key = encryption_key()?;
    decrypt_record_with_key(encoded, &key)
}

fn write_encrypted<R: Runtime>(
    app: &AppHandle<R>,
    identity: &str,
    record: &PlainRecord,
    media: &[u8],
) -> Result<(), String> {
    let path = record_path(app, identity)?;
    let encoded = encrypt_record(record, media)?;
    let temporary = path.with_extension(format!("tmp-{}", Uuid::new_v4()));
    let mut file = fs::File::create(&temporary)
        .map_err(|error| format!("Could not create encrypted favourite: {error}"))?;
    file.write_all(&encoded)
        .and_then(|_| file.sync_all())
        .map_err(|error| {
            let _ = fs::remove_file(&temporary);
            format!("Could not write encrypted favourite: {error}")
        })?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Err(error) = fs::set_permissions(&temporary, fs::Permissions::from_mode(0o600)) {
            let _ = fs::remove_file(&temporary);
            return Err(format!("Could not secure encrypted favourite: {error}"));
        }
    }
    #[cfg(windows)]
    if path.exists() {
        fs::remove_file(&path).map_err(|error| {
            let _ = fs::remove_file(&temporary);
            format!("Could not replace encrypted favourite: {error}")
        })?;
    }
    fs::rename(&temporary, &path).map_err(|error| {
        let _ = fs::remove_file(&temporary);
        format!("Could not finish saving encrypted favourite: {error}")
    })?;
    Ok(())
}

fn read_encrypted<R: Runtime>(app: &AppHandle<R>, identity: &str) -> Result<(PlainRecord, Vec<u8>), String> {
    let path = record_path(app, identity)?;
    let metadata = fs::metadata(&path).map_err(|error| format!("Favourite is not stored locally: {error}"))?;
    if metadata.len() as usize > MAX_FAVOURITE_BYTES + 1024 * 1024 {
        return Err("Encrypted favourite exceeds the storage limit.".into());
    }
    let encoded = fs::read(path).map_err(|error| format!("Could not read encrypted favourite: {error}"))?;
    let (record, media) = decrypt_record(&encoded)?;
    if post_key(&record.post) != identity {
        return Err("Favourite identity does not match its encrypted metadata.".into());
    }
    Ok((record, media))
}

fn decode_component(value: &str) -> Option<String> {
    let input = value.as_bytes();
    let mut output = Vec::with_capacity(input.len());
    let mut index = 0;
    while index < input.len() {
        if input[index] == b'%' {
            if index + 2 >= input.len() { return None; }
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
    let response = if request.method() != http::Method::GET && request.method() != http::Method::HEAD {
        media_response(http::StatusCode::METHOD_NOT_ALLOWED, "text/plain", Vec::new())
    } else if request.uri().authority().map(|authority| authority.as_str()) != Some("localhost") {
        media_response(http::StatusCode::BAD_REQUEST, "text/plain", Vec::new())
    } else if let Some(encoded) = request.uri().path().strip_prefix('/') {
        if let Some(identity) = decode_component(encoded) {
            match read_encrypted(&app, &identity) {
                Ok((record, media)) if !media.is_empty() => {
                    let body = if request.method() == http::Method::HEAD { Vec::new() } else { media };
                    media_response(http::StatusCode::OK, &record.mime_type, body)
                }
                Ok(_) => media_response(http::StatusCode::NOT_FOUND, "text/plain", Vec::new()),
                Err(_) => media_response(http::StatusCode::NOT_FOUND, "text/plain", Vec::new()),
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
pub(crate) async fn favourite_store(app: AppHandle, post: BooruPost) -> Result<FavouriteRecord, String> {
    let identity = post_key(&post);
    if let Ok((record, media)) = read_encrypted(&app, &identity) {
        if !media.is_empty() {
            return Ok(FavouriteRecord { post: record.post, offline_available: true, mime_type: record.mime_type });
        }
    }

    // Persist the complete metadata privately before attempting network access. If the
    // download fails, the encrypted pending record can be retried on the next launch.
    let pending = PlainRecord { post: post.clone(), mime_type: String::new() };
    write_encrypted(&app, &identity, &pending, &[])?;

    if post.media_kind == "video" {
        return Err("Offline copies currently support images and GIFs, not video posts.".into());
    }
    let url = reqwest::Url::parse(&post.image_url)
        .map_err(|_| "Favourite has an invalid media URL.".to_string())?;
    let (media, mime_type) = media_proxy::fetch_original(app.clone(), &url).await?;
    if media.is_empty() || media.len() > MAX_FAVOURITE_BYTES {
        return Err("Favourite media is empty or exceeds the 50 MB offline limit.".into());
    }

    let complete = PlainRecord { post: post.clone(), mime_type: mime_type.clone() };
    write_encrypted(&app, &identity, &complete, &media)?;
    Ok(FavouriteRecord { post, offline_available: true, mime_type })
}

#[tauri::command]
pub(crate) fn favourite_list(app: AppHandle) -> Result<Vec<FavouriteRecord>, String> {
    let directory = favourite_directory(&app)?;
    let entries = fs::read_dir(directory)
        .map_err(|error| format!("Could not list encrypted favourites: {error}"))?;
    let mut records = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("miru") { continue; }
        let encoded = fs::read(&path)
            .map_err(|error| format!("Could not read an encrypted favourite: {error}"))?;
        let (record, media) = decrypt_record(&encoded)?;
        records.push(FavouriteRecord {
            post: record.post,
            offline_available: !media.is_empty(),
            mime_type: record.mime_type,
        });
    }
    Ok(records)
}

#[tauri::command]
pub(crate) fn favourite_remove(app: AppHandle, key: String) -> Result<(), String> {
    let path = record_path(&app, &key)?;
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("Could not remove encrypted favourite: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypted_records_keep_metadata_and_media_together() {
        let post = BooruPost {
            id: 42,
            source_id: Some("source-42".into()),
            source: "Danbooru".into(),
            post_url: "https://danbooru.donmai.us/posts/42".into(),
            image_url: "https://cdn.donmai.us/images/test.jpg".into(),
            sample_url: String::new(),
            preview_url: String::new(),
            tags: vec!["cat".into(), "blue_eyes".into()],
            rating: "safe".into(),
            score: 12,
            artist: "artist".into(),
            width: 1200,
            height: 800,
            file_type: "JPEG".into(),
            media_kind: "image".into(),
            tag_categories: None,
            md5: Some("hash".into()),
            colors: None,
            created_at: None,
            file_size: Some(1234),
        };
        let record = PlainRecord { post, mime_type: "image/jpeg".into() };
        let media = b"fake image bytes";
        let key = [7u8; 32];
        let encrypted = encrypt_record_with_key(&record, media, &key).unwrap();
        assert!(!encrypted.windows(media.len()).any(|window| window == media));
        let (decoded, decoded_media) = decrypt_record_with_key(&encrypted, &key).unwrap();
        assert_eq!(decoded.post.tags, vec!["cat", "blue_eyes"]);
        assert_eq!(decoded.mime_type, "image/jpeg");
        assert_eq!(decoded_media, media);
        let mut damaged = encrypted;
        *damaged.last_mut().unwrap() ^= 1;
        assert!(decrypt_record_with_key(&damaged, &key).is_err());
    }
}
