<p align="center">
  <img src="assets/logo.png" alt="MIRU" width="160">
</p>

# MIRU

A native desktop application for browsing and discovering artwork across multiple booru image sources.


## Features

- Search across 11 image sources.
- Browse images, GIFs and videos.
- Favourites, saved posts and recent searches.
- Content filtering and personalised recommendations.
- Media downloads and wallpapers.
- Optional PhotoPrism integration.
- Optional Cloudflare WARP integration.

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

## Privacy

- No MIRU account or central server required.
- Application data is stored locally.
- Credentials are stored using the system keyring where supported.
- Searches and media requests are sent to the selected providers.
- PhotoPrism uploads are sent to your configured server.

## Roadmap

Planned improvements and features for MIRU.

- [ ] **Cloud sync**: Synchronise favourites, saved posts and settings between devices.
- [ ] **Search performance**: Backend improvements to make searches faster and more efficient.
- [ ] **Windows support**: Build and test Windows desktop releases.
- [ ] **iOS support**: Improve the existing iOS build and prepare device releases.
- [ ] **Android support**: Develop an Android version.
- [ ] **Additional providers**: Add support for more image sources.
- [ ] **Bug fixes**: Ongoing stability, compatibility and performance improvements.
- [ ] **UI improvements**: Further polish to the interface and overall experience.

This roadmap is subject to change. Features and release timelines may be adjusted as development progresses.


## Third-party software

MIRU is an independent project and is not affiliated with its integrated services.

The WARP integration uses [Aether](https://github.com/CluvexStudio/Aether), licensed under AGPL-3.0-only. Third-party licences and notices are included in `src-tauri/resources/aether/LICENSES/`.

## License

MIRU is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).

Forks and modifications are welcome under the terms of the license.
See [TRADEMARKS.md](TRADEMARKS.md) for project branding guidelines.

## Links

- [Repository](https://github.com/z3lc/MIRU)
- [Releases](https://github.com/z3lc/MIRU/releases)
- [Issues](https://github.com/z3lc/MIRU/issues)