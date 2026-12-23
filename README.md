<p align="center">
  <img src="assets/logo.png" alt="MIRU" width="160">
</p>

# MIRU

A native-feeling, cross-platform app for browsing, discovering and collecting artwork across image boards, with your own media library and sync server.

> ⚠️ **AI-assisted development disclosure**
>
> MIRU uses AI-assisted code as part of its development. That does not mean the app is simply generated and shipped on hopes and dreams. Human thought goes into the ideas, design decisions and implementation, and the app is reviewed and tested across different devices. AI is a tool in the development process, not a replacement for human judgement, responsibility or testing.
>
> I’m not an AI Bro and I understand that using apps with AI-assisted code is simply not in everyone’s interest.
>
> I want to be transparent about this so you can make an informed decision about whether MIRU is right for you.

## Features

MIRU brings a whole constellation of image boards into one place. Search, discover, collect and keep your favourite media close, without juggling a dozen tabs.

### One search, 23 built-in sources

MIRU includes 23 built-in sources, grouped around anime artwork, furry art, pony communities and wallpapers:

- **Anime and general boorus:** Danbooru, Yande.re, Konachan, Anime-Pictures.net, Sankaku Complex, Idol Complex, Safebooru, IIBooru, Gelbooru, Rule34, TBIB, Xbooru, Genboard and HypnoHub.
- **Furry archives:** e621 and e926.
- **Pony archives:** Derpibooru, Ponybooru and Twibooru.
- **Wallpapers:** Wallhaven, Bing Wallpapers and Wallpaper Engine (Steam Workshop).

Search all enabled sources together or narrow a search to an individual provider. MIRU understands booru-style tag queries, with tag categories, autocomplete and provider-aware suggestions where supported. Search tabs keep independent queries, sources and pages, so you can work across multiple searches without losing your place. Recent searches are available when you come back.

Providers do not all expose the same capabilities. Some support richer tag metadata, counts or autocomplete than others; provider-specific requirements and known limitations are shown in **Settings → Sources**. Some providers may require an API key or account credentials.

### Find images from an image

Use **Reverse Image Search** to submit a JPEG, PNG, GIF or WebP image (up to 25 MB) to IQDB and find visually similar posts. MIRU loads supported matches from their original booru sources, including their post details, tags and media.

**Privacy note:** the selected image is uploaded to the public IQDB service for matching. Do not submit images you are not comfortable sharing with that service. IQDB coverage is limited to the sources in its catalogue, so not every MIRU provider or post will be searchable.

### Your personal collection

- **Offline favourites:** Favourite a post and MIRU can fetch a local copy for offline viewing. Favourite media and metadata are encrypted with AES-256-GCM, with the encryption key held in your device's secure keychain.
- **Saved-post tracking:** Keep track of posts already downloaded locally or uploaded to PhotoPrism, so you do not waste time or storage saving the same image again.
- **Follow artists:** Keep a personal artist list and browse posts from the artists you follow.
- **For You:** Explore a discovery feed based on recommendation queries.
- **Downloads:** Save original media locally and track download progress, completed files and PhotoPrism uploads.
- **Recent searches and search tabs:** Return to previous queries or keep up to 12 independent searches open.

### Wallpapers and Steam Workshop

- **Automatic backgrounds:** Let MIRU discover wallpapers from your enabled sources, including Bing's daily wallpaper feed. Automatic picks favour safe, high-resolution landscape images.
- **Custom backgrounds:** Use your own image URL instead, and adjust wallpaper dimming to suit the interface.
- **Wallpaper Engine Workshop:** Search public Workshop wallpapers, browse tags and previews without signing in. Connect the Steam account that owns Wallpaper Engine using Steam's QR login when you want to download original MP4 or WebM wallpaper files. Steam credentials are kept in the system keyring. Workshop downloads are currently desktop-only.

### Make MIRU yours

- Light, dark and OLED themes.
- Gallery density, image quality and source-label controls.
- Reduced motion and night mode with adjustable image dimming.
- Content-rating controls and a tag blacklist.
- Automatic favourites after successful saves, downloads or PhotoPrism uploads.
- Provider-specific settings and secure credential storage.

### Your network, your rules

- **Cloudflare WARP:** Optionally route MIRU's booru requests through the WARP tunnel using Aether on supported desktop platforms. WARP routing is unavailable on iOS.
- **WireGuard built in:** Import your own WireGuard configuration and route MIRU traffic through a userspace BoringTun tunnel. It does not take over your device's system-wide VPN routing.
- **Connection checks:** Test the tunnel and verify the public IP MIRU sees. WireGuard configuration and private credentials are stored securely on the device.
- **Fail-closed tunnel behaviour:** When the WireGuard tunnel drops, MIRU requests fail rather than silently falling back to your normal connection.
- **Platform-aware networking:** VPN preferences can sync without forcing an unsupported tunnel onto a platform that cannot run it.

### Your devices, your data

- **Self-hosted MIRU Server:** Pair your own server with a QR code or one-time code and keep your devices in sync.
- **Automatic two-way sync:** Favourites and their post metadata, saved-post tracking, followed artists, app settings, recent searches and search tabs sync when the server is reachable.
- **Your media stays yours:** MIRU Server syncs post metadata and source URLs, not image or video files. Each device fetches and stores its own offline favourite copies locally.
- **Change propagation:** Updates and removals are synchronised between paired devices.
- **No central MIRU account:** Use your own server and network. Keep it on your trusted LAN or Tailscale, or use HTTPS for remote access.
- **Bring your own server:** The [MIRU-SERVER implementation](https://github.com/z3lc/MIRU-SERVER) is separately licensed under 0BSD, so you can fork it, adapt it, or build your own compatible server, including for commercial use. This does not change the MIRU client licence.

### Custom booru sources

MIRU's built-in providers are backed by JSON `.conf` files. You can add your own compatible provider without rebuilding the app by placing a config in MIRU's application config directory under `boorus/`. Custom providers appear in Sources after restarting MIRU.

Supported adapters include Danbooru, Moebooru, Gelbooru, e621, Wallhaven, Philomena, Booru-on-Rails, Anime-Pictures and Sankaku, plus MIRU's built-in Bing and Steam Workshop integrations. See [src/boorus/README.md](src/boorus/README.md) for the config format, supported fields, authentication options and examples. Provider credentials are stored in the operating system's secure credential store, not in the config file.

### Built for your devices

- Tauri 2 application with a Rust backend and React interface.
- Local-first storage for collections and preferences.
- Linux x86_64, Windows 10/11 x64 and iOS builds.
- iOS releases are distributed as unsigned IPAs for installation with your preferred sideloading tool.

## Screenshots

![MIRU screenshot](assets/screenshot.png)

## Linux

MIRU supports Linux x86_64. Pre-built packages are available from the [GitHub Releases](https://github.com/z3lc/MIRU/releases) page.

### Build from source

**Requirements:** Node.js 20.19+ or 22.12+, npm, Rust and [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/z3lc/MIRU.git
cd MIRU
npm ci
npm run tauri -- dev
```

Build:

```sh
npm run tauri -- build
```

## Windows

MIRU supports Windows 10/11 x64. Stable releases include NSIS and MSI installers and bundle the official Aether Windows executable for the optional Cloudflare WARP connection.

### Build from source

**Requirements:** Windows 10/11 x64, Node.js 20.19+ or 22.12+, npm, Rust with the MSVC toolchain, Visual Studio Build Tools with the C++ workload, and the Microsoft Edge WebView2 Runtime.

Run these commands from the repository root in PowerShell:

```powershell
./src-tauri/binaries/fetch-aether.ps1
npm ci
npm run tauri -- dev
```

Build both Windows installer formats:

```powershell
npm run tauri -- build --bundles nsis,msi
```

The Aether fetch script verifies the upstream release archive's SHA-256 before installing the sidecar used by MIRU.

## iOS

MIRU is available for iPhone and iPad as an unsigned IPA in each stable GitHub release.

1. Download the `MIRU-<version>-iOS-Unsigned.ipa` file from the [GitHub Releases](https://github.com/z3lc/MIRU/releases) page.
2. Sign and install it using a sideloading tool such as [SideStore](https://sidestore.io/), [AltStore](https://altstore.io/) or [Sideloadly](https://sideloadly.io/). The IPA is not signed by MIRU and cannot be installed directly.
3. Follow your sideloading tool's instructions to trust the signing profile and refresh the app when required.

The matching `.sha256` file is provided so you can verify the downloaded IPA. MIRU is not distributed through the Apple App Store. Cloudflare WARP and Steam Workshop downloads are unavailable on iOS; other features depend on the provider and platform capabilities.

## Privacy

- No MIRU account or central server is required.
- Application data is stored locally unless you choose to connect an integration or sync server.
- Provider credentials, Steam sessions, PhotoPrism app passwords and private tunnel configurations are stored using the system keyring where supported.
- Searches and media requests are sent to the selected providers.
- Reverse Image Search uploads the selected image to public IQDB for matching.
- PhotoPrism uploads are sent to your configured server.
- MIRU Server syncs post metadata and source URLs, not the media files themselves.

## Roadmap

- [x] Linux x86_64 support and packaged releases.
- [x] Windows 10/11 x64 support and installers.
- [x] iPhone and iPad builds distributed as unsigned IPAs.
- [x] Multi-device sync through a self-hosted MIRU Server.
- [x] Config-driven providers and custom booru configurations.
- [ ] Continue improving iOS compatibility, accessibility and installation guidance.
- [ ] Android support.
- [ ] More providers and provider-specific capabilities.
- [x] Ongoing stability, performance and interface improvements.

This roadmap is subject to change. Features and release timelines may be adjusted as development progresses.

## Third-party software

MIRU is an independent project and is not affiliated with its integrated services.

The WARP integration uses [Aether](https://github.com/CluvexStudio/Aether), licensed under AGPL-3.0-only. Third-party licences and notices are included in `src-tauri/resources/aether/LICENSES/`.

## License

MIRU is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).

Forks and modifications are welcome under the terms of the license. The separate [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER) implementation uses the permissive 0BSD license and can be reused independently. See [TRADEMARKS.md](TRADEMARKS.md) for project branding guidelines.

## Links

- [Repository](https://github.com/z3lc/MIRU)
- [MIRU Server](https://github.com/z3lc/MIRU-SERVER)
- [Releases](https://github.com/z3lc/MIRU/releases)
- [Issues](https://github.com/z3lc/MIRU/issues)
