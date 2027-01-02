use serde::Deserialize;
use std::{collections::HashMap, path::Path};

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
pub(crate) struct BooruConfig {
    pub name: String,
    #[serde(alias = "url")]
    pub base_url: String,
    pub posts_path: String,
    pub adapter: String,
    pub description: String,
    #[serde(default)]
    pub limitation: Option<String>,
    #[serde(default)]
    pub credentials: Vec<String>,
    #[serde(default)]
    pub required_credentials: Vec<String>,
    #[serde(default)]
    pub authenticated: bool,
    #[serde(default)]
    pub user_needed: bool,
    #[serde(default)]
    pub user_id_needed: bool,
    #[serde(default)]
    pub pass_needed: bool,
    #[serde(default)]
    pub api_key_needed: bool,
    #[serde(default = "default_auth")]
    pub auth: String,
    #[serde(default = "default_page_size")]
    pub page_size: u32,
    #[serde(default = "default_rate_limit_ms")]
    pub rate_limit_ms: u64,
    #[serde(default)]
    pub referer: bool,
    #[serde(default)]
    pub media_hosts: Vec<String>,
    #[serde(default)]
    pub capabilities: Vec<String>,
    #[serde(default)]
    pub rating_map: HashMap<String, String>,
}

fn default_auth() -> String {
    "none".into()
}
fn default_page_size() -> u32 {
    10
}
fn default_rate_limit_ms() -> u64 {
    500
}

fn default_capabilities(name: &str, adapter: &str) -> Vec<String> {
    if matches!(adapter, "bing" | "wallhaven") {
        return vec![
            "Keyword Search".into(),
            "Resolution Filter".into(),
            "Colour Filter".into(),
            "Sorting".into(),
        ];
    }
    if adapter == "steam" {
        let mut capabilities = vec!["Keyword Search".into(), "Workshop Search".into()];
        if name == "Wallpaper Engine" {
            capabilities.push("Tag Autocomplete".into());
        }
        return capabilities;
    }
    let mut capabilities = vec![
        "Tag Search".into(),
        "Artist Search".into(),
        "Rating Filter".into(),
    ];
    if matches!(
        adapter,
        "danbooru" | "moebooru" | "gelbooru" | "e621" | "philomena" | "booru_on_rails"
    ) {
        capabilities.push("Score Search".into());
    }
    if name == "Danbooru" {
        capabilities.push("User Search".into());
    }
    if matches!(
        adapter,
        "danbooru" | "moebooru" | "gelbooru" | "philomena" | "booru_on_rails"
    ) {
        capabilities.push("Tag Autocomplete".into());
    }
    capabilities
}

const BUILT_INS: &[&str] = &[
    include_str!("../../src/boorus/danbooru.conf"),
    include_str!("../../src/boorus/yandere.conf"),
    include_str!("../../src/boorus/konachan.conf"),
    include_str!("../../src/boorus/anime-pictures.conf"),
    include_str!("../../src/boorus/derpibooru.conf"),
    include_str!("../../src/boorus/ponybooru.conf"),
    include_str!("../../src/boorus/twibooru.conf"),
    include_str!("../../src/boorus/sakugabooru.conf"),
    include_str!("../../src/boorus/genboard.conf"),
    include_str!("../../src/boorus/iibooru.conf"),
    include_str!("../../src/boorus/safebooru.conf"),
    include_str!("../../src/boorus/gelbooru.conf"),
    include_str!("../../src/boorus/rule34.conf"),
    include_str!("../../src/boorus/tbib.conf"),
    include_str!("../../src/boorus/xbooru.conf"),
    include_str!("../../src/boorus/hypnohub.conf"),
    include_str!("../../src/boorus/e621.conf"),
    include_str!("../../src/boorus/e926.conf"),
    include_str!("../../src/boorus/wallhaven.conf"),
    include_str!("../../src/boorus/bing-wallpapers.conf"),
    include_str!("../../src/boorus/wallpaper-engine.conf"),
];

fn normalize_config(config: &mut BooruConfig) {
    config.base_url = config.base_url.trim_end_matches('/').to_string();
    config.rating_map = std::mem::take(&mut config.rating_map)
        .into_iter()
        .map(|(alias, level)| (alias.trim().to_lowercase(), level.trim().to_lowercase()))
        .collect();
    let declared = [
        (config.user_needed, "username"),
        (config.user_id_needed, "userId"),
        (config.pass_needed, "password"),
        (config.api_key_needed, "apiKey"),
    ];
    for (enabled, field) in declared {
        if enabled && !config.credentials.iter().any(|value| value == field) {
            config.credentials.push(field.into());
        }
        if enabled
            && !config
                .required_credentials
                .iter()
                .any(|value| value == field)
        {
            config.required_credentials.push(field.into());
        }
    }
    if config.capabilities.is_empty() {
        config.capabilities = default_capabilities(&config.name, &config.adapter);
    }
    if config.authenticated && config.auth == "none" {
        config.auth = if config.adapter == "moebooru" && config.api_key_needed {
            "moebooru".into()
        } else if config.pass_needed
            || (config.api_key_needed && matches!(config.adapter.as_str(), "danbooru" | "e621"))
        {
            "basic".into()
        } else {
            "query".into()
        };
    }
}

fn validate(config: &BooruConfig) -> Result<(), String> {
    if config.name.trim().is_empty()
        || config.name.len() > 64
        || config.name.trim() != config.name
        || config.name == "All"
        || config.name.contains('|')
        || config.name.chars().any(char::is_control)
    {
        return Err("Booru config name must be 1-64 characters and cannot contain separators or control characters.".into());
    }
    let url = reqwest::Url::parse(&config.base_url)
        .map_err(|_| format!("{} has an invalid base_url.", config.name))?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || url.username() != ""
        || url.password().is_some()
        || url.port_or_known_default() != Some(443)
    {
        return Err(format!(
            "{} must use an HTTP(S) base_url without embedded credentials.",
            config.name
        ));
    }
    if !config.posts_path.starts_with('/') || config.posts_path.starts_with("//") {
        return Err(format!(
            "{} posts_path must be an absolute path beginning with one slash.",
            config.name
        ));
    }
    if !matches!(
        config.adapter.as_str(),
        "danbooru"
            | "moebooru"
            | "gelbooru"
            | "e621"
            | "wallhaven"
            | "bing"
            | "steam"
            | "philomena"
            | "booru_on_rails"
            | "anime_pictures"
    ) {
        return Err(format!("{} uses an unsupported adapter.", config.name));
    }
    for (alias, level) in &config.rating_map {
        if alias.is_empty()
            || !matches!(
                level.as_str(),
                "general" | "sensitive" | "questionable" | "explicit"
            )
        {
            return Err(format!(
                "{} has an invalid rating_map entry for '{}'.",
                config.name, alias
            ));
        }
    }
    if !(1..=100).contains(&config.page_size) {
        return Err(format!(
            "{} page_size must be between 1 and 100.",
            config.name
        ));
    }
    if config.rate_limit_ms > 60_000 {
        return Err(format!(
            "{} rate_limit_ms cannot exceed 60000.",
            config.name
        ));
    }
    let allowed_capabilities = [
        "Tag Search",
        "Artist Search",
        "Rating Filter",
        "Score Search",
        "User Search",
        "Tag Autocomplete",
        "Keyword Search",
        "Resolution Filter",
        "Colour Filter",
        "Sorting",
        "Workshop Search",
    ];
    if config
        .capabilities
        .iter()
        .any(|capability| !allowed_capabilities.contains(&capability.as_str()))
    {
        return Err(format!(
            "{} declares an unsupported search capability.",
            config.name
        ));
    }
    for host in &config.media_hosts {
        let parsed = reqwest::Url::parse(&format!("https://{host}"))
            .map_err(|_| format!("{} has an invalid media host: {host}", config.name))?;
        if parsed.host_str().is_none()
            || parsed.path() != "/"
            || parsed.username() != ""
            || parsed.password().is_some()
            || parsed.port_or_known_default() != Some(443)
        {
            return Err(format!("{} has an invalid media host: {host}", config.name));
        }
    }
    if !matches!(
        config.auth.as_str(),
        "none" | "basic" | "query" | "moebooru"
    ) {
        return Err(format!("{} uses an unsupported auth mode.", config.name));
    }
    for field in config
        .credentials
        .iter()
        .chain(config.required_credentials.iter())
    {
        if !matches!(
            field.as_str(),
            "username" | "userId" | "apiKey" | "password"
        ) {
            return Err(format!(
                "{} declares an unsupported credential field.",
                config.name
            ));
        }
    }
    if config
        .required_credentials
        .iter()
        .any(|field| !config.credentials.contains(field))
    {
        return Err(format!(
            "{} requires a credential that is not declared in credentials.",
            config.name
        ));
    }
    if config.auth == "basic"
        && (!config.credentials.contains(&"username".into())
            || !(config.credentials.contains(&"password".into())
                || config.credentials.contains(&"apiKey".into())))
    {
        return Err(format!(
            "{} Basic auth needs a username and password or API key field.",
            config.name
        ));
    }
    if config.auth == "query" && !config.credentials.contains(&"apiKey".into()) {
        return Err(format!(
            "{} query auth needs an API key field.",
            config.name
        ));
    }
    if config.auth == "moebooru"
        && (!config.credentials.contains(&"username".into())
            || !config.credentials.contains(&"apiKey".into()))
    {
        return Err(format!(
            "{} Moebooru auth needs a username and password hash (stored in the API key field).",
            config.name
        ));
    }
    Ok(())
}

fn custom_config_fingerprint(directory: Option<&Path>) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    if let Some(directory) = directory {
        if let Ok(entries) = std::fs::read_dir(directory) {
            let mut paths: Vec<_> = entries
                .flatten()
                .map(|entry| entry.path())
                .filter(|path| {
                    path.is_file()
                        && path.extension().and_then(|value| value.to_str()) == Some("conf")
                })
                .collect();
            paths.sort();
            for path in paths {
                path.file_name().hash(&mut hasher);
                if let Ok(contents) = std::fs::read(&path) {
                    contents.hash(&mut hasher);
                }
            }
        }
    }
    hasher.finish()
}

fn registry(custom_dir: Option<&Path>) -> Result<HashMap<String, BooruConfig>, String> {
    static REGISTRY_CACHE: std::sync::OnceLock<
        std::sync::Mutex<HashMap<std::path::PathBuf, (u64, HashMap<String, BooruConfig>)>>,
    > = std::sync::OnceLock::new();
    let cache = REGISTRY_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()));
    let cache_key = custom_dir.map(Path::to_path_buf).unwrap_or_default();
    let fingerprint = custom_config_fingerprint(custom_dir);
    if let Ok(cache) = cache.lock() {
        if let Some((cached_fingerprint, registry)) = cache.get(&cache_key) {
            if *cached_fingerprint == fingerprint {
                return Ok(registry.clone());
            }
        }
    }

    let mut configs = HashMap::new();
    for raw in BUILT_INS {
        let mut config: BooruConfig = serde_json::from_str(raw)
            .map_err(|error| format!("Invalid built-in booru config: {error}"))?;
        normalize_config(&mut config);
        validate(&config)?;
        configs.insert(config.name.clone(), config);
    }

    if let Some(directory) = custom_dir {
        if let Ok(entries) = std::fs::read_dir(directory) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_file()
                    || path.extension().and_then(|value| value.to_str()) != Some("conf")
                {
                    continue;
                }
                let raw = match std::fs::read_to_string(&path) {
                    Ok(raw) => raw,
                    Err(error) => {
                        log::warn!(
                            "Skipping unreadable booru config {}: {error}",
                            path.display()
                        );
                        continue;
                    }
                };
                let mut config: BooruConfig = match serde_json::from_str(&raw) {
                    Ok(config) => config,
                    Err(error) => {
                        log::warn!("Skipping invalid booru config {}: {error}", path.display());
                        continue;
                    }
                };
                normalize_config(&mut config);
                if let Err(error) = validate(&config) {
                    log::warn!("Skipping invalid booru config {}: {error}", path.display());
                    continue;
                }
                if !configs.contains_key(&config.name) {
                    configs.insert(config.name.clone(), config);
                }
            }
        }
    }

    if let Ok(mut cache) = cache.lock() {
        cache.insert(cache_key, (fingerprint, configs.clone()));
    }
    Ok(configs)
}

pub(crate) fn list(custom_dir: Option<&Path>) -> Result<Vec<BooruConfig>, String> {
    let mut values: Vec<BooruConfig> = registry(custom_dir)?.into_values().collect();
    values.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(values)
}

pub(crate) fn load(source: &str, custom_dir: Option<&Path>) -> Result<BooruConfig, String> {
    registry(custom_dir)?
        .get(source)
        .cloned()
        .ok_or_else(|| format!("Unknown source: {source}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn built_in_rating_maps_use_only_the_four_canonical_levels() {
        for config in list(None).unwrap() {
            for level in config.rating_map.values() {
                assert!(
                    matches!(
                        level.as_str(),
                        "general" | "sensitive" | "questionable" | "explicit"
                    ),
                    "{} has invalid rating level {}",
                    config.name,
                    level
                );
            }
            if matches!(config.adapter.as_str(), "bing" | "steam") {
                assert!(
                    config.rating_map.is_empty(),
                    "{} should not claim rating support",
                    config.name
                );
            } else {
                assert!(
                    !config.rating_map.is_empty(),
                    "{} is missing its provider rating map",
                    config.name
                );
            }
        }
    }

    #[test]
    fn built_in_capabilities_are_declared_by_each_provider_config() {
        let configs = list(None).unwrap();
        let danbooru = configs
            .iter()
            .find(|config| config.name == "Danbooru")
            .unwrap();
        assert!(danbooru.capabilities.contains(&"User Search".to_string()));
        assert!(danbooru.capabilities.contains(&"Score Search".to_string()));

        let e621 = configs.iter().find(|config| config.name == "e621").unwrap();
        assert!(e621.capabilities.contains(&"Score Search".to_string()));
        assert!(!e621.capabilities.contains(&"User Search".to_string()));

        let wallhaven = configs
            .iter()
            .find(|config| config.name == "Wallhaven")
            .unwrap();
        assert!(
            wallhaven
                .capabilities
                .contains(&"Keyword Search".to_string())
        );
        assert!(
            !wallhaven
                .capabilities
                .contains(&"Artist Search".to_string())
        );

        let wallpaper_engine = configs
            .iter()
            .find(|config| config.name == "Wallpaper Engine")
            .unwrap();
        assert!(
            wallpaper_engine
                .capabilities
                .contains(&"Tag Autocomplete".to_string())
        );
    }

    #[test]
    fn custom_registry_reloads_when_a_config_file_changes() {
        let directory = std::env::temp_dir().join(format!(
            "miru-booru-config-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("custom.conf");
        let mut config: BooruConfig = serde_json::from_str(BUILT_INS[0]).unwrap();
        config.name = "Cache invalidation test".into();
        config.capabilities.clear();
        config.description = "first version".into();
        std::fs::write(&path, serde_json::to_vec(&config).unwrap()).unwrap();
        let loaded = load(&config.name, Some(&directory)).unwrap();
        assert_eq!(loaded.description, "first version");
        assert!(loaded.capabilities.contains(&"Score Search".to_string()));
        config.description = "second version".into();
        std::fs::write(&path, serde_json::to_vec(&config).unwrap()).unwrap();
        assert_eq!(
            load(&config.name, Some(&directory)).unwrap().description,
            "second version"
        );
        std::fs::remove_dir_all(directory).unwrap();
    }
}
