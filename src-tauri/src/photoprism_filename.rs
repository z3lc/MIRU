use reqwest::Url;

const PROVIDERS: &[(&str, &str)] = &[
    ("danbooru", "danbooru"),
    ("yande.re", "yandere"),
    ("konachan", "konachan"),
    ("safebooru", "safebooru"),
    ("gelbooru", "gelbooru"),
    ("rule34", "rule34"),
    ("tbib", "tbib"),
    ("e621", "e621"),
    ("e926", "e926"),
    ("sakugabooru", "sakugabooru"),
    ("wallhaven", "wallhaven"),
];

/// Generates the sole filename used for PhotoPrism multipart uploads.
pub fn normalize_filename(
    provider: &str,
    post_id: Option<&str>,
    mime: &str,
    original_url: &Url,
) -> String {
    let provider_slug = PROVIDERS
        .iter()
        .find(|(name, _)| name.eq_ignore_ascii_case(provider.trim()))
        .map(|(_, slug)| *slug)
        .unwrap_or("provider");
    let id = normalize_id(post_id.unwrap_or_default());
    let extension = extension_from_mime(mime)
        .or_else(|| extension_from_path(original_url.path()))
        .unwrap_or("bin");
    format!("{provider_slug}-{id}.{extension}")
}

fn normalize_id(value: &str) -> String {
    let mut output = String::new();
    let mut pending_separator = false;
    for character in value.trim().chars() {
        if character.is_ascii_alphanumeric() {
            if pending_separator && !output.is_empty() {
                output.push('-');
            }
            output.push(character.to_ascii_lowercase());
            pending_separator = false;
        } else {
            pending_separator = true;
        }
    }
    if output.is_empty() {
        "unknown".to_string()
    } else {
        output
    }
}

fn extension_from_mime(mime: &str) -> Option<&'static str> {
    let essence = mime.split(';').next()?.trim().to_ascii_lowercase();
    match essence.as_str() {
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/png" | "image/apng" => Some("png"),
        "image/gif" => Some("gif"),
        "image/webp" => Some("webp"),
        "image/avif" => Some("avif"),
        "image/bmp" => Some("bmp"),
        "image/tiff" => Some("tiff"),
        "video/mp4" => Some("mp4"),
        "video/webm" => Some("webm"),
        _ => None,
    }
}

fn extension_from_path(path: &str) -> Option<&'static str> {
    let filename = path.rsplit('/').next()?;
    let extension = filename.rsplit_once('.')?.1.to_ascii_lowercase();
    match extension.as_str() {
        "jpg" | "jpeg" => Some("jpg"),
        "png" | "apng" => Some("png"),
        "gif" => Some("gif"),
        "webp" => Some("webp"),
        "avif" => Some("avif"),
        "bmp" => Some("bmp"),
        "tif" | "tiff" => Some("tiff"),
        "mp4" | "m4v" => Some("mp4"),
        "webm" => Some("webm"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(path: &str) -> Url {
        Url::parse(&format!("https://files.example/{path}")).unwrap()
    }

    #[test]
    fn emits_provider_specific_names_for_all_supported_sources() {
        let providers = [
            ("Danbooru", "danbooru"),
            ("Yande.re", "yandere"),
            ("Konachan", "konachan"),
            ("Safebooru", "safebooru"),
            ("Gelbooru", "gelbooru"),
            ("Rule34", "rule34"),
            ("TBIB", "tbib"),
            ("e621", "e621"),
            ("e926", "e926"),
            ("Sakugabooru", "sakugabooru"),
            ("Wallhaven", "wallhaven"),
        ];
        for (provider, slug) in providers {
            assert_eq!(
                normalize_filename(provider, Some("123456"), "image/jpeg", &url("original.bin")),
                format!("{slug}-123456.jpg")
            );
        }
    }

    #[test]
    fn sanitizes_unexpected_ids_and_provider_case() {
        assert_eq!(
            normalize_filename(
                "Yande.RE",
                Some(" ..ABC | 123? "),
                "IMAGE/WEBP; q=1",
                &url("x.jpg")
            ),
            "yandere-abc-123.webp"
        );
    }

    #[test]
    fn uses_safe_fallbacks_for_missing_ids_and_extensions() {
        assert_eq!(
            normalize_filename(
                "e621",
                None,
                "application/octet-stream",
                &url("archive.unknown?x=1")
            ),
            "e621-unknown.bin"
        );
        assert_eq!(
            normalize_filename(
                "e621",
                Some("!!!"),
                "application/octet-stream",
                &url("x.odd")
            ),
            "e621-unknown.bin"
        );
        assert_eq!(
            normalize_filename(
                "e621",
                Some("9"),
                "application/octet-stream",
                &url("original.JPEG")
            ),
            "e621-9.jpg"
        );
    }

    #[test]
    fn output_is_ascii_safe_provider_unique_and_stable() {
        let providers = [
            "Danbooru",
            "Yande.re",
            "Konachan",
            "Safebooru",
            "Gelbooru",
            "Rule34",
            "TBIB",
            "e621",
            "e926",
            "Sakugabooru",
            "Wallhaven",
        ];
        let names = providers
            .iter()
            .map(|provider| {
                normalize_filename(
                    provider,
                    Some("12/3\\ |?*%<>:{}~$\""),
                    "image/png",
                    &url("x.jpg"),
                )
            })
            .collect::<Vec<_>>();
        for name in &names {
            assert!(name.is_ascii());
            assert!(name.chars().all(|character| character.is_ascii_lowercase()
                || character.is_ascii_digit()
                || character == '-'
                || character == '.'));
            assert!(!name.starts_with('.') && !name.starts_with('_') && !name.starts_with("__"));
            assert!(!name.contains('/') && !name.contains('\\') && !name.contains(' '));
            assert!(!name.contains("|\"?*%<>{}:~$"));
        }
        assert_eq!(
            names.iter().collect::<std::collections::HashSet<_>>().len(),
            providers.len()
        );
        assert_eq!(
            normalize_filename(
                "Danbooru",
                Some("12/3\\ |?*%<>:{}~$\""),
                "image/png",
                &url("x.jpg")
            ),
            names[0]
        );
    }
}
