<p align="center">
  <img src="assets/miru_logo.png" alt="MIRU" width="180">
</p>

<h1 align="center">MIRU</h1>

<p align="center">
  <strong>One window. A whole world of art.</strong><br>
  A cross-platform image-board browser built for discovery, collecting and control.
</p>

<p align="center">
  <a href="https://github.com/z3lc/MIRU/releases">Releases</a> ·
  <a href="https://github.com/z3lc/MIRU-SERVER">MIRU Server</a> ·
  <a href="https://github.com/z3lc/MIRU/issues">Issues</a>
</p>

> ⚠️ **AI-assisted development disclosure**
>
> MIRU uses AI-assisted code as part of its development. That does not mean the app is simply generated and shipped on hopes and dreams. Human thought goes into the ideas, design decisions and implementation, and the app is reviewed and tested across different devices. AI is a tool in the development process, not a replacement for human judgement, responsibility or testing.
>
> I’m not an AI Bro and I understand that using apps with AI-assisted code is simply not in everyone’s interest.
>
> I want to be transparent about this so you can make an informed decision about whether MIRU is right for you.

## A better way to browse

MIRU brings image boards, discovery tools and your personal collection into one focused app. Search across providers, explore artists, save media for offline viewing and sync your library through a server you control.

The interface is built around **Material 3 Expressive**: thoughtful motion, tactile surfaces, clear hierarchy and a cohesive design that feels at home on both desktop and mobile.

## Made to explore

<p align="center">
  <img src="assets/screenshot_fullscreen.png" alt="MIRU full interface" width="560">
</p>

Browse a unified feed without juggling tabs or websites. Open posts, inspect tags and move between sources in a consistent interface.

- Search across built-in booru and wallpaper providers.
- Browse a discovery feed and posts from followed artists.
- View post details, ratings, tags and source information.
- Keep up to 12 independent search tabs, each with its own query and state.

## Search without the tab chaos

<table>
  <tr>
    <td width="48%" align="center">
      <img src="assets/screenshot_search.png" alt="MIRU search interface" width="300">
    </td>
    <td valign="middle">
      **One search, many sources**

      Search enabled providers together or focus on a single source. MIRU understands booru-style tag queries and offers autocomplete and provider-aware suggestions where supported.

      - Tag categories and suggestions
      - Independent search tabs and pagination
      - Recent searches
      - Reverse Image Search through IQDB
    </td>
  </tr>
</table>

## Your collection, in one place

<table>
  <tr>
    <td valign="middle">
      **A personal library that travels with you**

      Keep the artists and posts you care about close. Favourites can be stored for offline viewing, while saved-post tracking helps avoid duplicate downloads and uploads.

      - Offline favourites and downloads
      - Followed artists and the For You feed
      - PhotoPrism uploads
      - Optional sync with your own MIRU Server
    </td>
    <td width="48%" align="center">
      <img src="assets/screenshot_sidebar.png" alt="MIRU navigation and library sidebar" width="300">
    </td>
  </tr>
</table>

## Security by design

<table>
  <tr>
    <td width="48%" align="center">
      <img src="assets/screenshot_pin.png" alt="MIRU PIN and security screen" width="300">
    </td>
    <td valign="middle">
      **Your data stays yours**

      MIRU is local-first. Sensitive credentials and encryption keys use your operating system's secure credential store.

      - AES-256-GCM encrypted favourite media and metadata
      - Device-held encryption keys
      - Secure storage for provider credentials and tunnel configurations
      - No central MIRU account or mandatory cloud
    </td>
  </tr>
</table>

## Tuned to your setup

<table>
  <tr>
    <td valign="middle">
      **Make the experience yours**

      Fine-tune the look, content and behaviour of MIRU. Provider-specific options and known limitations are available where you need them.

      - Light, dark and OLED themes
      - Content ratings and tag blacklist
      - Gallery density, image quality and reduced motion
      - Wallpaper backgrounds and dimming
      - Source and provider settings
    </td>
    <td width="48%" align="center">
      <img src="assets/screenshot_settings.png" alt="MIRU settings screen" width="300">
    </td>
  </tr>
</table>

## Desktop power, mobile comfort

<p align="center">
  <img src="assets/screenshot_desktop.png" alt="MIRU running on desktop" width="900">
</p>

MIRU is built with Tauri 2, Rust and React, with platform-aware features rather than a one-size-fits-all experience.

- **Linux and Windows:** native desktop app, optional Cloudflare WARP routing through Aether, and built-in WireGuard using BoringTun.
- **iOS:** iPhone and iPad builds distributed as unsigned IPAs for sideloading.
- **Self-hosted sync:** pair your own MIRU Server and sync favourites, artists, settings, searches and more.
- **Wallpaper Engine:** browse Steam Workshop wallpapers; desktop downloads support original video files.
- **Custom sources:** add compatible provider configs without rebuilding the app.

Some integrations and provider capabilities vary by platform. See Settings → Sources for provider-specific requirements.

## How to build

**Requirements:** Node.js 20.19+ or 22.12+, npm, Rust and the platform prerequisites for Tauri 2.

```sh
git clone https://github.com/z3lc/MIRU.git
cd MIRU
npm ci
npm run tauri -- dev
```

Build a production app:

```sh
npm run tauri -- build
```

For Windows, install the MSVC toolchain, Visual Studio Build Tools with the C++ workload and the WebView2 Runtime. Fetch the verified Aether sidecar before running:

```powershell
./src-tauri/binaries/fetch-aether.ps1
npm ci
npm run tauri -- dev
```

For detailed platform prerequisites and iOS sideloading instructions, see the [Tauri documentation](https://v2.tauri.app/) and the [GitHub Releases](https://github.com/z3lc/MIRU/releases) page.

## Third-party software

MIRU is an independent project and is not affiliated with its integrated services.

The optional WARP integration uses [Aether](https://github.com/CluvexStudio/Aether), licensed under AGPL-3.0-only. Third-party licences and notices are included in `src-tauri/resources/aether/LICENSES/`.

MIRU also integrates with independent image-board providers, IQDB, PhotoPrism, Steam Workshop and user-operated WireGuard endpoints. Each service remains subject to its own terms and policies.

## License

MIRU is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). Forks and modifications are welcome under its terms.

The separate [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER) implementation is licensed under 0BSD and can be reused independently. See [TRADEMARKS.md](TRADEMARKS.md) for project branding guidelines.

## Links

- **Source:** [github.com/z3lc/MIRU](https://github.com/z3lc/MIRU)
- **Releases:** [Download MIRU](https://github.com/z3lc/MIRU/releases)
- **Server:** [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER)
- **Issues and feedback:** [GitHub Issues](https://github.com/z3lc/MIRU/issues)
- **Custom booru sources:** [Provider configuration guide](src/boorus/README.md)
