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
  "base_url": "https://example.org",
  "posts_path": "/post.json",
  "adapter": "moebooru",
  "description": "My personal image archive.",
  "limitation": "Optional notes shown in Sources.",
  "credentials": [],
  "required_credentials": [],
  "auth": "none",
  "page_size": 10,
  "rate_limit_ms": 1000,
  "referer": false
}
```

## Example: authenticated Danbooru-compatible site

```json
{
  "name": "My Private Danbooru",
  "base_url": "https://booru.example.org",
  "posts_path": "/posts.json",
  "adapter": "danbooru",
  "description": "Private archive.",
  "credentials": ["username", "apiKey"],
  "required_credentials": ["username", "apiKey"],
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
- `bing` and `steam`: reserved for MIRU's built-in special integrations.

## Fields

- `name`: unique source name shown in MIRU.
- `base_url`: site origin, without credentials.
- `posts_path`: API path beginning with `/`.
- `adapter`: one of the supported adapters above.
- `description`, `limitation`: source information shown in Settings.
- `credentials`: fields exposed in the secure credential form: `username`, `userId`, `apiKey`.
- `required_credentials`: subset of credentials that must be saved before searching.
- `auth`: `none`, `basic`, or `query`.
- `page_size`: 1 to 100 posts per request (default 10).
- `rate_limit_ms`: minimum spacing between requests to this provider.
- `referer`: send the provider's own origin as the Referer header.

Credentials are stored in the operating system's secure credential store, not
inside the config file. Built-in names cannot be overridden by custom configs.
Invalid custom files are skipped and logged rather than breaking startup or
other providers.
