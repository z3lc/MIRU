use crate::{booru_config::BooruConfig, SearchPagination};
use serde_json::Value;

fn parse_score_filter(value: &str) -> Option<(&'static str, &str)> {
    let (operator, number) = [">=", "<=", ">", "<", "="]
        .into_iter()
        .find_map(|operator| value.strip_prefix(operator).map(|number| (operator, number)))
        .unwrap_or(("=", value));
    if number.is_empty() || !number.parse::<i64>().is_ok() { return None; }
    Some((operator, number))
}

/// A provider adapter is resolved from each provider's config. Providers that
/// implement the same API protocol share a protocol implementation, while
/// retaining their own URL, page size, credentials, rate limit and quirks.
pub(crate) struct ProviderAdapter<'a> {
    source: &'a str,
    config: &'a BooruConfig,
}

impl<'a> ProviderAdapter<'a> {
    pub(crate) fn new(source: &'a str, config: &'a BooruConfig) -> Result<Self, String> {
        let supported = matches!(
            config.adapter.as_str(),
            "danbooru" | "moebooru" | "gelbooru" | "e621" | "wallhaven"
                | "bing" | "steam" | "philomena" | "booru_on_rails"
                | "anime_pictures" | "sankaku"
        );
        if !supported {
            return Err(format!("{} has no registered provider adapter.", source));
        }
        Ok(Self { source, config })
    }

    pub(crate) fn kind(&self) -> &str { &self.config.adapter }
    pub(crate) fn is_sankaku(&self) -> bool { self.kind() == "sankaku" }
    pub(crate) fn is_bing(&self) -> bool { self.kind() == "bing" }

    pub(crate) fn provider_tags(&self, tags: &str) -> Result<String, String> {
        let mut translated = Vec::new();
        for token in tags.split_whitespace() {
            if let Some((operator, value)) = token.strip_prefix("score:").and_then(parse_score_filter) {
                let score_tag = match self.kind() {
                    "danbooru" | "moebooru" | "gelbooru" | "e621" => format!("score:{operator}{value}"),
                    "philomena" | "booru_on_rails" => {
                        let field = match operator { ">" => "gt", ">=" => "gte", "<" => "lt", "<=" => "lte", "=" => "eq", _ => "" };
                        if field.is_empty() { return Err(format!("{} does not support this score comparison.", self.source)); }
                        format!("score.{field}:{value}")
                    }
                    _ => return Err(format!("{} does not support score filtering.", self.source)),
                };
                translated.push(score_tag);
            } else {
                translated.push(token.to_string());
            }
        }
        let tags = translated.join(" ");
        let tags = tags.as_str();
        Ok(match self.kind() {
            "danbooru" => tags.to_string(),
            "philomena" | "booru_on_rails" | "anime_pictures" => tags.replace('_', " "),
            _ => tags.split_whitespace().map(|tag| {
                tag.strip_prefix("~artist:")
                    .or_else(|| tag.strip_prefix("artist:"))
                    .unwrap_or(tag)
            }).collect::<Vec<_>>().join(" "),
        })
    }

    pub(crate) fn query_params(
        &self,
        tags: &str,
        page: u32,
        options: &std::collections::HashMap<String, String>,
        nsfw: bool,
    ) -> Vec<(String, String)> {
        let size = self.config.page_size.max(1).to_string();
        let page = page.max(1);
        let values: Vec<(&str, String)> = match self.kind() {
            "philomena" | "booru_on_rails" => vec![
                ("q", tags.to_string()), ("per_page", size), ("page", page.to_string()),
            ],
            "sankaku" => vec![
                ("lang", "en".into()), ("default_threshold", "1".into()),
                ("hide_posts_in_books", "in-larger-tags".into()), ("limit", size),
                ("page", page.to_string()), ("tags", tags.to_string()),
            ],
            "anime_pictures" => {
                let mut values = vec![
                    ("page", page.saturating_sub(1).to_string()),
                    ("posts_per_page", size), ("lang", "en".into()), ("ldate", "0".into()),
                ];
                if !tags.is_empty() { values.push(("search_tag", tags.to_string())); }
                values
            }
            "gelbooru" => vec![
                ("page", "dapi".into()), ("s", "post".into()), ("q", "index".into()),
                ("json", "1".into()), ("limit", size),
                ("pid", if self.source == "Xbooru" { page.to_string() } else { page.saturating_sub(1).to_string() }),
                ("tags", tags.to_string()),
            ],
            "e621" => vec![
                ("limit", size), ("page", page.to_string()), ("tags", tags.to_string()),
                ("mode", "extended".into()),
            ],
            "wallhaven" => {
                let query = tags.split_whitespace().map(|tag| {
                    if tag.starts_with('-') || tag.starts_with('+') { tag.to_string() }
                    else { format!("+{tag}") }
                }).collect::<Vec<_>>().join(" ");
                let mut values = vec![
                    ("per_page", size), ("page", page.to_string()), ("q", query),
                    ("categories", options.get("categories").cloned().unwrap_or_else(|| "111".into())),
                    ("purity", if nsfw { options.get("purity").cloned().unwrap_or_else(|| "100".into()) } else { "100".into() }),
                    ("sorting", options.get("sorting").cloned().unwrap_or_else(|| "date_added".into())),
                ];
                if let Some(value) = options.get("resolution").filter(|v| !v.trim().is_empty()) { values.push(("atleast", value.clone())); }
                if let Some(value) = options.get("ratios").filter(|v| !v.trim().is_empty()) { values.push(("ratios", value.clone())); }
                if let Some(value) = options.get("colors").filter(|v| v.len() == 6 && v.chars().all(|c| c.is_ascii_hexdigit())) { values.push(("colors", value.clone())); }
                values
            }
            "bing" => vec![
                ("format", "js".into()), ("idx", "0".into()), ("n", "8".into()),
                ("mkt", "en-GB".into()), ("uhd", "1".into()),
                ("uhdwidth", "3840".into()), ("uhdheight", "2160".into()),
            ],
            _ => vec![
                ("limit", size), ("page", page.to_string()), ("tags", tags.to_string()),
            ],
        };
        values.into_iter().map(|(key, value)| (key.to_string(), value)).collect()
    }

    pub(crate) fn pagination(
        &self,
        data: &Value,
        header_total_count: Option<u64>,
        posts_len: usize,
        page: u32,
        cursor_has_more: bool,
    ) -> SearchPagination {
        let page_size = self.config.page_size.max(1) as u64;
        let payload_total = match self.kind() {
            "wallhaven" => data.get("meta").and_then(|meta| meta.get("last_page"))
                .and_then(Value::as_u64).and_then(|value| u32::try_from(value).ok()),
            "philomena" | "booru_on_rails" => data.get("total")
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
                .map(|total| total.div_ceil(page_size).max(1).min(u32::MAX as u64) as u32),
            "anime_pictures" => data.get("posts_count")
                .and_then(|value| value.as_u64().or_else(|| value.as_str()?.parse().ok()))
                .map(|total| total.div_ceil(page_size).max(1).min(u32::MAX as u64) as u32),
            _ => None,
        };
        // Only use a count header when the API did not provide its own total.
        let total_pages = if self.is_bing() {
            Some(1)
        } else if self.is_sankaku() {
            // Cursor feeds do not have a stable, seekable page count.
            None
        } else {
            payload_total.or_else(|| header_total_count.map(|total| {
                total.div_ceil(page_size).max(1).min(u32::MAX as u64) as u32
            }))
        };
        let limit = if self.is_bing() { 8 } else { self.config.page_size.max(1) as usize };
        let has_more = if self.is_sankaku() {
            cursor_has_more
        } else {
            total_pages.map(|total| page < total).unwrap_or_else(|| {
                posts_len == limit && (!matches!(self.source, "e621" | "e926") || page < 750)
            })
        };
        SearchPagination {
            page,
            total_pages,
            has_more,
            has_results: posts_len > 0,
            end_reached: !has_more,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(adapter: &str, page_size: u32) -> BooruConfig {
        BooruConfig {
            name: "Test".into(), base_url: "https://example.test".into(),
            posts_path: "/posts.json".into(), adapter: adapter.into(),
            description: String::new(), limitation: None, credentials: vec![],
            required_credentials: vec![], authenticated: false, user_needed: false,
            user_id_needed: false, pass_needed: false, api_key_needed: false,
            auth: "none".into(), page_size, rate_limit_ms: 0, referer: false,
            media_hosts: vec![],
        }
    }

    #[test]
    fn every_builtin_provider_resolves_a_registered_adapter() {
        for config in crate::booru_config::list(None).unwrap() {
            ProviderAdapter::new(&config.name, &config)
                .unwrap_or_else(|error| panic!("{}: {error}", config.name));
        }
    }

    #[test]
    fn wallhaven_adapter_preserves_search_options_and_safe_purity() {
        let config = config("wallhaven", 24);
        let adapter = ProviderAdapter::new("Wallhaven", &config).unwrap();
        let options = std::collections::HashMap::from([
            ("categories".to_string(), "010".to_string()),
            ("purity".to_string(), "111".to_string()),
            ("sorting".to_string(), "favorites".to_string()),
            ("resolution".to_string(), "1920x1080".to_string()),
            ("ratios".to_string(), "16x9".to_string()),
            ("colors".to_string(), "12ab34".to_string()),
        ]);
        let params = adapter.query_params("anime landscape", 2, &options, false);
        assert!(params.contains(&("purity".into(), "100".into())));
        assert!(params.contains(&("categories".into(), "010".into())));
        assert!(params.contains(&("sorting".into(), "favorites".into())));
        assert!(params.contains(&("atleast".into(), "1920x1080".into())));
        assert!(params.contains(&("ratios".into(), "16x9".into())));
        assert!(params.contains(&("colors".into(), "12ab34".into())));
    }

    #[test]
    fn gelbooru_family_uses_provider_specific_page_numbering() {
        let config = config("gelbooru", 20);
        let xbooru = ProviderAdapter::new("Xbooru", &config).unwrap();
        let tbib = ProviderAdapter::new("TBIB", &config).unwrap();
        assert!(xbooru.query_params("cat", 3, &Default::default(), false).contains(&("pid".into(), "3".into())));
        assert!(tbib.query_params("cat", 3, &Default::default(), false).contains(&("pid".into(), "2".into())));
    }

    #[test]
    fn cursor_pagination_never_claims_an_exact_total() {
        let config = config("sankaku", 40);
        let adapter = ProviderAdapter::new("Idol Complex", &config).unwrap();
        let page = adapter.pagination(&Value::Null, Some(1000), 40, 2, true);
        assert_eq!(page.total_pages, None);
        assert!(page.has_more);
        assert!(!page.end_reached);
    }

    #[test]
    fn score_filters_translate_to_each_supported_query_dialect() {
        let danbooru_config = config("danbooru", 20);
        let danbooru = ProviderAdapter::new("Danbooru", &danbooru_config).unwrap();
        assert_eq!(danbooru.provider_tags("cat score:>50 score:<=100").unwrap(), "cat score:>50 score:<=100");

        let twibooru_config = config("booru_on_rails", 20);
        let twibooru = ProviderAdapter::new("Twibooru", &twibooru_config).unwrap();
        assert_eq!(twibooru.provider_tags("cute score:>50 score:>=100 score:<200 score:<=300").unwrap(), "cute score.gt:50 score.gte:100 score.lt:200 score.lte:300");

        let sankaku_config = config("sankaku", 20);
        let sankaku = ProviderAdapter::new("Sankaku Complex", &sankaku_config).unwrap();
        assert!(sankaku.provider_tags("score:>50").unwrap_err().contains("does not support score filtering"));
    }

    #[test]
    fn empty_provider_page_marks_end_without_inventing_a_total() {
        let config = config("moebooru", 20);
        let adapter = ProviderAdapter::new("Yande.re", &config).unwrap();
        let page = adapter.pagination(&Value::Null, None, 0, 4, false);
        assert_eq!(page.total_pages, None);
        assert!(!page.has_more);
        assert!(page.end_reached);
    }
}
