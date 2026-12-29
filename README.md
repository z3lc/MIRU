<p align="center">
  <img src="assets/miru_logo.png" alt="MIRU" width="180">
</p>

<h1 align="center">MIRU</h1>

<p align="center">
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

MIRU brings image boards, discovery tools and your personal collection into one focused app. Search across providers, explore artists, save media for offline viewing and sync your library through a server you control.

The interface is built around **Material 3 Expressive**: thoughtful motion, tactile surfaces, clear hierarchy and a cohesive design that feels at home on both desktop and mobile.

<p align="center">
  <img src="assets/screenshot_fullscreen.png" alt="MIRU full interface" width="360">
</p>

Browse a unified feed without juggling tabs or websites. Open posts, inspect tags and move between sources in a consistent interface.

- Search across built-in booru and wallpaper providers.
- Browse a discovery feed and posts from followed artists.
- View post details, ratings, tags and source information.
- Keep up to 12 independent search tabs, each with its own query and state.

<table>
  <tr>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_search.png" alt="MIRU search interface" width="280">
    </td>
    <td width="58%" valign="middle">
      <p>Search enabled providers together or focus on a single source. MIRU understands booru-style tag queries and offers autocomplete and provider-aware suggestions where supported.</p>
      <ul>
        <li>Tag categories and suggestions</li>
        <li>Independent search tabs and pagination</li>
        <li>Recent searches</li>
        <li>Reverse Image Search through IQDB</li>
      </ul>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="58%" valign="middle">
      <p>Keep the artists and posts you care about close. Favourites can be stored for offline viewing, while saved-post tracking helps avoid duplicate downloads and uploads.</p>
      <ul>
        <li>Offline favourites and downloads</li>
        <li>User-created collections, synced across paired devices</li>
        <li>Followed artists and the For You feed</li>
        <li>PhotoPrism uploads</li>
        <li>Optional sync with your own MIRU Server</li>
      </ul>
    </td>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_sidebar.png" alt="MIRU navigation and library sidebar" width="280">
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_pin.png" alt="MIRU PIN and security screen" width="280">
    </td>
    <td width="58%" valign="middle">
      <p>MIRU is local-first. Sensitive credentials and encryption keys use your operating system's secure credential store.</p>
      <ul>
        <li>AES-256-GCM encrypted favourite media and metadata</li>
        <li>Device-held encryption keys</li>
        <li>Secure storage for provider credentials and tunnel configurations</li>
        <li>No central MIRU account or mandatory cloud</li>
      </ul>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="58%" valign="middle">
      <p>Fine-tune the look, content and behaviour of MIRU. Provider-specific options and known limitations are available where you need them.</p>
      <ul>
        <li>Light, dark and OLED themes</li>
        <li>Content ratings and tag blacklist</li>
        <li>Gallery density, image quality and reduced motion</li>
        <li>Wallpaper backgrounds and dimming</li>
        <li>Source and provider settings</li>
        <li>Optional text removal with local background fill</li>
      </ul>
    </td>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_settings.png" alt="MIRU settings screen" width="280">
    </td>
  </tr>
</table>

<p align="center"><strong>Providers Currently Available:</strong></p>
<table align="center">
  <tr>
    <td width="50%" valign="top">
      <ul>
        <li>Anime-Pictures.net</li>
        <li>Bing Wallpapers</li>
        <li>Danbooru</li>
        <li>Derpibooru</li>
        <li>e621</li>
        <li>e926</li>
        <li>Gelbooru</li>
        <li>Genboard</li>
        <li>HypnoHub</li>
        <li>IIBooru</li>
        <li>Konachan</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <ul>
        <li>Ponybooru</li>
        <li>Rule34</li>
        <li>Safebooru</li>
        <li>Sakugabooru</li>
        <li>TBIB</li>
        <li>Twibooru</li>
        <li>Wallhaven</li>
        <li>Wallpaper Engine</li>
        <li>Xbooru</li>
        <li>Yande.re</li>
      </ul>
    </td>
  </tr>
</table>

<p align="center">
  <img src="assets/screenshot_desktop.png" alt="MIRU running on desktop" width="820">
</p>

MIRU is built with Tauri 2, Rust and React, with platform-aware features rather than a one-size-fits-all experience.

- **Linux and Windows:** native desktop app, optional Cloudflare WARP routing through Aether, and built-in WireGuard using BoringTun.
- **Android:** native Android APK for ARM64 (arm64-v8a) devices, with built-in WireGuard support.
- **iOS:** iPhone and iPad builds distributed as unsigned IPAs for sideloading.
- **Self-hosted sync:** pair your own MIRU Server and sync collections, favourites, artists, settings, searches and more.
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

For Android, install Android Studio, the Android SDK and NDK, and Java 17. Initialise and build the ARM64 APK:

```sh
npm run tauri -- android init
npm run tauri -- android build --apk --target aarch64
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

The optional desktop WARP integration uses [Aether](https://github.com/CluvexStudio/Aether), licensed under AGPL-3.0-only. Aether is bundled with Linux and Windows builds; it is not included or available on Android or iOS. Third-party Aether notices are included in src-tauri/resources/aether/LICENSES/.

MIRU bundles **Google Sans Flex** and **Roboto Flex** under the SIL Open Font License 1.1. Their licence texts and copyright notices are included alongside the font files in src/assets/fonts/GOOGLE-SANS-FLEX-OFL.txt and src/assets/fonts/ROBOTO-FLEX-OFL.txt.

MIRU also bundles **Material Symbols Rounded** by Google under the Apache License 2.0; its licence is included at src/assets/fonts/LICENSE.


MIRU is independent and is not affiliated with Google or the font authors. MIRU also integrates with independent image-board providers, IQDB, PhotoPrism, Steam Workshop and user-operated WireGuard endpoints. Each service remains subject to its own terms and policies.

## License

MIRU is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). Forks and modifications are welcome under its terms.

The separate [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER) implementation is licensed under 0BSD and can be reused independently. See [TRADEMARKS.md](TRADEMARKS.md) for project branding guidelines.

## Links

- **Source:** [github.com/z3lc/MIRU](https://github.com/z3lc/MIRU)
- **Releases:** [Download MIRU](https://github.com/z3lc/MIRU/releases)
- **Server:** [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER)
- **Issues and feedback:** [GitHub Issues](https://github.com/z3lc/MIRU/issues)
- **Custom booru sources:** [Provider configuration guide](src/boorus/README.md)
