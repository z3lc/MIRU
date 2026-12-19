# MIRU prototype

A responsive, glassy booru-aggregator UI prototype built with React, TypeScript and Vite. It currently uses mock post data; no booru APIs are connected yet.

## 1. Requirements

- Node.js 20.19+ or 22.12+
- npm
- VS Code

## 2. Open and run

Open this folder in VS Code, then open **Terminal → New Terminal** and run:

```bash
npm install
npm run dev
```

Vite will print a local address, normally `http://localhost:1420`. Open it in Brave/Firefox/Chrome. Changes to the source files hot-reload automatically.

To stop the server, press `Ctrl+C` in the terminal.

## 3. What to try

- Search for `blue`, `clouds`, `rain`, `original`, or an artist name.
- Use the source dropdown to filter by booru.
- Click a tag chip to search that tag.
- Click a post to open its detail view.
- Heart posts to add/remove favourites.
- Switch to Favourites in the sidebar.

The images are illustrative remote placeholders, not real booru results. One placeholder URL may fail and simply leave its card blank.

## 4. Add Tauri 2 (after the web prototype works)

On Arch/CachyOS, install the Linux system dependencies:

```bash
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg patchelf
```

Install Rust if it is not already installed:

```bash
sudo pacman -S --needed rustup
rustup default stable
```

Then initialise Tauri in this project:

```bash
npm run tauri init
```

Suggested answers:
- App name: `MIRU`
- Window title: `MIRU`
- Web assets: `../dist`
- Dev server URL: `http://localhost:1420`
- Frontend dev command: `npm run dev`
- Frontend build command: `npm run build`

Then add these scripts to `package.json`:

```json
"tauri:dev": "tauri dev",
"tauri:build": "tauri build"
```

Run the native desktop app:

```bash
npm run tauri:dev
```

Build a distributable package:

```bash
npm run build
npm run tauri:build
```

Tauri's Linux prerequisites can change; if a package name is unavailable on your CachyOS/Arch setup, check the current Tauri v2 Linux prerequisites:
https://v2.tauri.app/start/prerequisites/

## 5. Project structure

```text
miru/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig*.json
└── src/
    ├── App.tsx       # prototype UI and interactions
    ├── main.tsx      # React entry point
    └── style.css     # glass design system and responsive layouts
```

## Important

This is a frontend prototype, not a functioning aggregator yet. The next engineering step is to add source adapters (one per booru API), normalise their post formats, then connect the search UI to those adapters. Keep API credentials out of frontend code.
