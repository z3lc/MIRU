<p align="center">
  <img src="assets/logo.png" alt="MIRU" width="160">
</p>

# MIRU

A native desktop application for browsing and discovering artwork across multiple booru image sources.

> ⚠️ **AI-assisted development disclosure**
>
> MIRU uses AI-assisted code as part of its development. That does not mean the app is simply generated and shipped on hopes and dreams. Human thought goes into the ideas, design decisions and implementation, and the app is reviewed and extensively tested across different devices. AI is a tool in the development process, not a replacement for human judgement, responsibility or testing.
>
> I’m not an AI Bro and I understand that using apps with AI assisted code is simply not in everyone’s interest.
>
> I want to be transparent about this so you can make an informed decision about whether MIRU is right for you.

## Features

MIRU brings a whole constellation of image boards into one fast, native-feeling app. Search, discover, collect and keep your favourite media close, without juggling a dozen tabs.

### One search, 15 sources

- **15 integrated sources:** Danbooru, Yande.re, Konachan, Safebooru, Gelbooru, Rule34, TBIB, e621, e926, Sakugabooru, Wallhaven, Xbooru, Genboard, HypnoHub and Bing Wallpapers.
- **Unified search:** Search **All** enabled sources together, or narrow things down to one provider whenever you want.
- **Made for booru search:** Tag-based queries, tag autocomplete, category-aware suggestions and provider-aware results help you get from an idea to the right post.
- **Search your way:** Keep up to 12 independent search tabs, each with its own query, source and page.
- **Provider controls:** Enable or disable sources individually, configure provider-specific options, and securely store API credentials where a source requires them.
- **More than still images:** Browse images, animated GIFs and video, with pagination and a full-screen media viewer.

### Your personal collection

- **Favourites that go offline:** Favourite a post and MIRU can fetch a local copy for offline viewing. Favourite media and metadata are encrypted with AES-256-GCM, with the encryption key held in your device's secure keychain.
- **Saved-post tracking:** MIRU keeps track of posts you've already downloaded locally or saved to PhotoPrism. Use it as a record of what you already have, so you don't waste time or storage saving the same image again.
- **Follow artists:** Follow artists you like and keep your own artist list.
- **Downloads:** Save media locally when you want the actual file, not just a bookmark.
- **Recent searches:** Pick up where you left off without rebuilding your queries.

### Your MIRU, your setup

- **A proper personalisation toolkit:** Light, dark and OLED themes, gallery density and image quality controls, reduced motion, night mode, wallpaper dimming and more.
- **Automatic wallpapers:** Discover rotating wallpapers from your enabled sources, with support for high-resolution landscape images and Bing's daily wallpaper feed. Or use your own wallpaper.
- **Content controls:** Configure content visibility and maintain a blacklist of tags you would rather not see.
- **Built-in media handling:** A dedicated media proxy helps load provider images reliably inside the app.
- **PhotoPrism integration:** Connect your own PhotoPrism server for your personal photo library workflow.

### Your network, your rules

- **Cloudflare WARP:** Optionally route MIRU's booru requests through the WARP tunnel using Aether on supported desktop platforms.
- **WireGuard built in:** Import your own WireGuard configuration and route MIRU traffic through a userspace BoringTun tunnel. It does not take over your device's system-wide VPN routing.
- **Connection checks:** Test the tunnel and verify the public IP MIRU sees. WireGuard configuration is stored securely on the device.
- **Platform-aware networking:** VPN preferences can sync without forcing an unsupported tunnel onto a platform that cannot run it.

### Your devices, your data

- **Self-hosted MIRU Server:** Pair your own server with a QR code or one-time code and keep your MIRU devices in sync.
- **Automatic two-way sync:** Favourites, favourite post metadata, saved-post tracking, followed artists and app settings sync when the server is reachable.
- **Your media stays yours:** MIRU Server syncs post metadata and source URLs, not image or video files. Each device fetches and stores its own offline favourite copies locally.
- **Change propagation:** Updates and removals are synchronised between paired devices.
- **No central MIRU account:** Use your own server and network. Keep it on your trusted LAN or Tailscale, or use HTTPS for remote access.
- **Bring your own server:** The [MIRU-SERVER implementation](https://github.com/z3lc/MIRU-SERVER) is separately licensed under 0BSD, so you can fork it, adapt it, or build your own compatible server, including for commercial use. This does not change the MIRU client licence.

### Built for your desktop

- Native desktop app powered by Tauri, with a Rust backend and a React interface.
- Local-first storage for your collections and preferences.
- Provider credentials and private tunnel configurations are kept in secure device storage where supported.
- Linux x86_64, Windows 10/11 x64 and iOS builds. iOS releases are distributed as unsigned IPAs that you sign with your preferred sideloading tool.

## Screenshots

![MIRU screenshot](assets/screenshot.png)

## Linux

MIRU currently supports Linux x86_64.

Pre-built releases will be available on the [GitHub Releases](https://github.com/z3lc/MIRU/releases) page.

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

MIRU's Windows x64 build is being prepared for Windows 10 and 11. It bundles the official Aether Windows executable for the optional Cloudflare WARP connection.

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

The matching `.sha256` file is provided so you can verify the downloaded IPA. MIRU is not distributed through the Apple App Store.

## Privacy

- No MIRU account or central server required.
- Application data is stored locally.
- Credentials are stored using the system keyring where supported.
- Searches and media requests are sent to the selected providers.
- PhotoPrism uploads are sent to your configured server.

## Roadmap

Planned improvements and features for MIRU.

- [x] **Cloud sync**: Synchronise favourites, saved posts and settings between devices.
- [x] **Search performance**: Backend improvements to make searches faster and more efficient.
- [ ] **Windows support**: Complete Windows 10/11 x64 testing and polish.
- [ ] **iOS polish**: Continue improving the iPhone and iPad experience, compatibility and installation guidance.
- [ ] **Android support**: Develop an Android version.
- [ ] **Additional providers**: Add support for more image sources.
- [x] **Bug fixes**: Ongoing stability, compatibility and performance improvements.
- [x] **UI improvements**: Further polish to the interface and overall experience.

This roadmap is subject to change. Features and release timelines may be adjusted as development progresses.


## Third-party software

MIRU is an independent project and is not affiliated with its integrated services.

The WARP integration uses [Aether](https://github.com/CluvexStudio/Aether), licensed under AGPL-3.0-only. Third-party licences and notices are included in `src-tauri/resources/aether/LICENSES/`.

## License

MIRU is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).

Forks and modifications are welcome under the terms of the license. The separate [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER) implementation uses the permissive 0BSD license and can be reused independently.
See [TRADEMARKS.md](TRADEMARKS.md) for project branding guidelines.

## Links

- [Repository](https://github.com/z3lc/MIRU)
- [MIRU Server](https://github.com/z3lc/MIRU-SERVER)
- [Releases](https://github.com/z3lc/MIRU/releases)
- [Issues](https://github.com/z3lc/MIRU/issues)