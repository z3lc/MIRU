# Booru configuration

Each `.conf` file is JSON. Built-in configs in this folder are shared by the
frontend and Rust backend, so provider names, descriptions, adapter choice and
credential fields stay in one place.

Custom configs can be added without rebuilding MIRU. Put a `.conf` file in
MIRU's application config directory under `boorus/`. The folder is created
automatically when MIRU starts. Custom entries appear in Sources and in the
gallery source selector after the next app restart.

## Example: Moebooru

```json
{
  "name": "My Moebooru",
  "url": "https://example.org",
  "posts_path": "/post.json",
  "adapter": "moebooru",
  "description": "My personal image archive.",
  "limitation": "Optional notes shown in Sources.",
  "authenticated": false,
  "user_needed": false,
  "pass_needed": false,
  "api_key_needed": false,
  "page_size": 10,
  "rate_limit_ms": 1000,
  "referer": false,
  "media_hosts": ["cdn.example.org"]
}
```

## Example: authenticated Danbooru-compatible site

```json
{
  "name": "My Private Danbooru",
  "url": "https://booru.example.org",
  "posts_path": "/posts.json",
  "adapter": "danbooru",
  "description": "Private archive.",
  "authenticated": true,
  "user_needed": true,
  "pass_needed": true,
  "api_key_needed": false,
  "auth": "basic",
  "page_size": 10,
  "rate_limit_ms": 1000
}
```

## Supported adapters

- `danbooru`: `/posts.json`, Danbooru-style tag search and autocomplete.
- `moebooru`: `/post.json`, `/tag.json`, Moebooru pagination and post URLs.
- `gelbooru`: Gelbooru DAPI search parameters and query-string credentials.
- `e621`: extended posts API and conservative request pacing.
- `wallhaven`: Wallhaven search API.
- `philomena`: Philomena v1 image search and tag search APIs (for example Derpibooru and Ponybooru).
- `booru_on_rails`: Booru-on-Rails v3 post and tag search APIs (for example Twibooru).
- `anime_pictures`: Anime-Pictures v3 post search and result counts; gallery media currently uses generated previews and prefix autocomplete is not available.
- `bing` and `steam`: reserved for MIRU's built-in special integrations.

## Fields

- `name`: unique source name shown in MIRU.
- `url` (or `base_url`): HTTPS site origin, without credentials or a non-standard port.
- `posts_path`: API path beginning with `/`.
- `adapter`: one of the supported adapters above.
- `description`, `limitation`: source information shown in Settings.
- `authenticated`, `user_needed`, `user_id_needed`, `pass_needed`, `api_key_needed`: convenient booleans that generate the secure credential fields and required-field checks. Alternatively, specify `credentials` and `required_credentials` directly.
- `credentials`: secure fields supported are `username`, `userId`, `password`, and `apiKey`.
- `required_credentials`: subset of credentials that must be saved before searching.
- `auth`: `none`, `basic`, `query`, or `moebooru`. Moebooru auth sends `login` plus `password_hash`; store the hash in the API key field, not your plaintext account password.
- `page_size`: 1 to 100 posts per request (default 10).
- `rate_limit_ms`: minimum spacing between requests to this provider (default 500 ms).
- `referer`: send the provider's own origin as the Referer header.
- `media_hosts`: optional exact HTTPS CDN hostnames allowed to serve media. The configured `url` host is automatically trusted.
- `rating_map`: optional object mapping raw API rating values or rating tags to `general`, `sensitive`, `questionable`, or `explicit`. Keys are case-insensitive. For tag-based APIs, MIRU checks every mapped rating tag and uses the highest severity. Unknown values are hidden rather than assumed safe. Omit this field when the provider has no usable rating metadata.

Example: `"rating_map": { "g": "general", "s": "sensitive", "q": "questionable", "e": "explicit" }`. For a three-level provider, map its safe value to `general`, its middle value to `questionable`, and its explicit value to `explicit`. Custom sites can use any raw aliases they need, for example `"rating_map": { "clean": "general", "mature": "sensitive", "adult": "explicit" }`.

Credentials are stored in the operating system's secure credential store, not
inside the config file. Built-in names cannot be overridden by custom configs.
Invalid custom files are skipped and logged rather than breaking startup or
other providers.
