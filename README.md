<p align="center">
  <img src="assets/miru_logo.png" alt="MIRU" width="132">
</p>

<h1 align="center">MIRU</h1>

<p align="center">
  An image-board browser for finding things, keeping things, and making the whole experience feel a bit nicer.
</p>

<p align="center">
  <a href="https://github.com/z3lc/MIRU/releases"><img src="https://img.shields.io/github/v/release/z3lc/MIRU?display_name=tag&style=for-the-badge&color=7C9CFF" alt="Latest release"></a>
  <a href="https://github.com/z3lc/MIRU/stargazers"><img src="https://img.shields.io/github/stars/z3lc/MIRU?style=for-the-badge&color=E7B75A" alt="GitHub stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-PolyForm_Noncommercial-8A7DCE?style=for-the-badge" alt="PolyForm Noncommercial license"></a>
  <img src="https://img.shields.io/badge/platforms-Linux%20%7C%20Windows%20%7C%20Android%20%7C%20iOS-579B87?style=for-the-badge" alt="Linux, Windows, Android and iOS">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri 2">
  <img src="https://img.shields.io/badge/Rust-backend-CE6B43?style=flat-square&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 18">
  <img src="https://img.shields.io/badge/TypeScript-frontend-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
</p>

<p align="center">
  <a href="https://github.com/z3lc/MIRU/releases">releases</a> ·
  <a href="https://github.com/z3lc/MIRU-SERVER">server</a> ·
  <a href="https://github.com/z3lc/MIRU/issues">issues</a>
</p>

> **A quick note on AI-assisted development**
>
> AI tools have been used during MIRU's development. They're part of the toolbox, not the person steering it. The ideas, design decisions, review, testing and responsibility for the project remain human.
>
> I know AI-assisted code isn't for everyone, so I'd rather be upfront about it and let you make your own call.

<h2 align="center">• about •</h2>

MIRU brings image boards, wallpaper sources and your personal collection into one app. Search across providers, find artists, save posts for offline viewing and keep your library in sync with a server you control.

The interface uses **Material 3 Expressive**, with animated details, tactile surfaces and a layout that adapts across desktop and mobile. It's meant to feel like an app, not a stack of websites wearing a trench coat.

<table>
  <tr>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_search.png" alt="MIRU search interface" width="280">
    </td>
    <td width="58%" valign="middle">
      <strong>find your next favourite</strong>
      <p>Search providers together or narrow things down to one source. Booru-style queries, suggestions and autocomplete help get you where you're going.</p>
      <ul>
        <li>Multiple independent search tabs</li>
        <li>Tag categories and suggestions</li>
        <li>Recent searches and pagination</li>
        <li>Reverse image search through IQDB</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="58%" valign="middle">
      <strong>your collection, your way</strong>
      <p>Keep posts and artists close, organise them into collections and take favourites offline. Pair a MIRU Server when you want your library to follow you between devices.</p>
      <ul>
        <li>Encrypted offline favourites and downloads</li>
        <li>User-created, synced collections</li>
        <li>Followed artists and the For You feed</li>
        <li>PhotoPrism uploads and saved-post tracking</li>
      </ul>
    </td>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_sidebar.png" alt="MIRU navigation and library sidebar" width="280">
    </td>
  </tr>
  <tr>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_pin.png" alt="MIRU PIN and security screen" width="280">
    </td>
    <td width="58%" valign="middle">
      <strong>private by default</strong>
      <p>MIRU is local-first. Your keys stay on your device and sensitive data is protected rather than casually left lying around.</p>
      <ul>
        <li>AES-256-GCM encrypted favourite media and metadata</li>
        <li>Device-held encryption keys</li>
        <li>Secure credential storage</li>
        <li>No central MIRU account or mandatory cloud</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="58%" valign="middle">
      <strong>make it yours</strong>
      <p>Tweak the look, content and behaviour without having to fight the interface.</p>
      <ul>
        <li>Light, dark and OLED themes</li>
        <li>Content ratings and tag blacklist</li>
        <li>Gallery density, image quality and reduced motion</li>
        <li>Wallpaper backgrounds and dimming</li>
        <li>Provider settings and optional text removal</li>
      </ul>
    </td>
    <td width="42%" valign="middle">
      <img src="assets/screenshot_settings.png" alt="MIRU settings screen" width="280">
    </td>
  </tr>
</table>

**Sources in the mix**

Anime-Pictures.net · Bing Wallpapers · Danbooru · Derpibooru · e621 · e926 · Gelbooru · Genboard · HypnoHub · IIBooru · Konachan · Ponybooru · Rule34 · Safebooru · Sakugabooru · TBIB · Twibooru · Wallhaven · Wallpaper Engine · Xbooru · Yande.re

Provider availability and features can vary by platform. Some sources may need extra configuration or age verification.

**Where it runs**

- **Linux and Windows:** native desktop app, optional Cloudflare WARP routing through Aether, and built-in WireGuard using BoringTun.
- **Android:** native ARM64 APK with built-in WireGuard support.
- **iOS:** iPhone and iPad builds distributed as unsigned IPAs for sideloading.
- **Self-hosted sync:** pair [MIRU Server](https://github.com/z3lc/MIRU-SERVER) to sync collections, favourites, artists, settings and more.
- **Wallpaper Engine:** browse Steam Workshop wallpapers; desktop downloads support original video files.
- **Custom sources:** add compatible provider configs without rebuilding the app.

<details>
  <summary><strong>Build it yourself</strong></summary>

  **Requirements:** Node.js 20.19+ or 22.12+, npm, Rust and the platform prerequisites for Tauri 2.

  ```sh
  git clone https://github.com/z3lc/MIRU.git
  cd MIRU
  npm ci
  npm run tauri -- dev
  ```

  Build a production app with:

  ```sh
  npm run tauri -- build
  ```

  For Android, install Android Studio, the Android SDK and NDK, and Java 17:

  ```sh
  npm run tauri -- android init
  npm run tauri -- android build --apk --target aarch64
  ```

  Windows builds need the MSVC toolchain, Visual Studio Build Tools with the C++ workload and the WebView2 Runtime. Fetch the verified Aether sidecar with `./src-tauri/binaries/fetch-aether.ps1` before building.

  See the [Tauri documentation](https://v2.tauri.app/) for platform prerequisites and [Releases](https://github.com/z3lc/MIRU/releases) for builds and iOS sideloading notes.
</details>

<h2 align="center">• stonks •</h2>

A little star appreciation chart. If you've found MIRU useful, a ⭐ is always appreciated.

<p align="center">
  <a href="https://star-history.com/#z3lc/MIRU&Date">
    <img src="https://api.star-history.com/svg?repos=z3lc/MIRU&type=Date" alt="MIRU GitHub stars over time" width="720">
  </a>
</p>

<h2 align="center">• licenses •</h2>

MIRU is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). Forks and modifications are welcome under its terms. The separate [MIRU-SERVER](https://github.com/z3lc/MIRU-SERVER) project is licensed under 0BSD.

**Third-party software**

- **Aether:** the optional desktop WARP integration uses [Aether](https://github.com/CluvexStudio/Aether), licensed under AGPL-3.0-only. It's bundled with Linux and Windows builds, and isn't included or available on Android or iOS. Notices are in `src-tauri/resources/aether/LICENSES/`.
- **Google Sans Flex** and **Roboto Flex:** bundled under the SIL Open Font License 1.1. Licence texts and copyright notices are alongside the fonts in `src/assets/fonts/`.
- **Material Symbols Rounded:** bundled under Apache License 2.0. The licence is at `src/assets/fonts/LICENSE`.
- **Wavy Slider:** [mahozad/wavy-slider](https://github.com/mahozad/wavy-slider), included under Apache License 2.0 with its notice in `THIRD_PARTY_LICENSES/`.
- **MICL:** included under its MIT licence with its notice in `THIRD_PARTY_LICENSES/`.

MIRU is independent and isn't affiliated with Google, the font authors or the integrated services. Image-board providers, IQDB, PhotoPrism, Steam Workshop and user-operated WireGuard endpoints each have their own terms and policies. See [TRADEMARKS.md](TRADEMARKS.md) for project branding guidelines.

<p align="center">
  <a href="https://github.com/z3lc/MIRU">source</a> ·
  <a href="https://github.com/z3lc/MIRU/releases">downloads</a> ·
  <a href="https://github.com/z3lc/MIRU-SERVER">MIRU Server</a> ·
  <a href="https://github.com/z3lc/MIRU/issues">feedback</a>
</p>
