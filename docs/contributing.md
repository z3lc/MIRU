# Contributing to MIRU

Thanks for taking an interest in MIRU. Contributions are welcome, whether that's a bug report, a fix, a documentation improvement, or a carefully considered feature.

This guide describes the repository as it exists today. If something here doesn't match the code, please open an issue so the guide can be corrected.

## Before you start

### Read the project licence

MIRU is licensed under the **PolyForm Noncommercial License 1.0.0**. Read the [licence](../LICENSE) before contributing, especially if you intend to use, distribute, or build on the project commercially.

MIRU also includes Aether as a separate third-party component under **AGPL-3.0-only**, along with its bundled third-party notices. See [Third-party software in the README](../README.md#third-party-software) and `src-tauri/resources/aether/LICENSES/`.

### Check existing work first

- Search [open issues](https://github.com/z3lc/MIRU/issues) before starting a substantial change.
- For larger features or architectural changes, open an issue first so the approach can be discussed before you spend time implementing it.
- Keep pull requests focused. A small, understandable change is easier to review and safer to merge.

## What you're working with

MIRU is a **Tauri 2** application with a React and TypeScript frontend and a Rust backend.

| Area | Location | Responsibility |
| --- | --- | --- |
| React application | `src/` | App UI, views, settings and client-side state |
| Reusable UI | `src/components/` | Shared interface components |
| Feature modules | `src/features/` | Feature-specific frontend code, such as PhotoPrism, WARP and WireGuard |
| React hooks | `src/hooks/` | Search, settings, collections, wallpaper and MIRU Server integration |
| Frontend types and utilities | `src/types/`, `src/lib/` | Shared TypeScript models and helpers |
| Booru source definitions | `src/booru.ts` | Frontend source list, source information and typed search interface |
| Tauri and Rust backend | `src-tauri/src/` | Tauri commands, provider requests, media handling, networking and native functionality |
| Native app configuration | `src-tauri/` | Cargo manifest, Tauri configuration, icons and platform resources |
| Build and release automation | `.github/workflows/` | Linux packages and iOS IPA builds |

The provider implementations and Tauri commands live primarily in `src-tauri/src/lib.rs`. Supporting native modules include:

- `media_proxy.rs`: media proxy functionality.
- `favourites.rs`: encrypted favourite data handling.
- `warp.rs` and `warp_ios.rs`: platform-specific WARP handling.
- `wireguard.rs`: the userspace WireGuard tunnel.
- `photoprism_filename.rs`: PhotoPrism filename handling.

The frontend calls native functionality through Tauri's `invoke` API. When changing a command, check both its Rust implementation and every TypeScript caller.

## Supported platforms

- **Linux x86_64** is the primary desktop release target. The release workflow builds Debian, RPM and pacman packages.
- **iOS** has an experimental build. The release workflow builds an unsigned IPA on macOS and attaches it to the draft versioned release. The separate manual iOS workflow publishes an experimental build.
- Other Tauri platforms may be possible, but should not be described as supported or release-ready unless they have actually been built and tested.

Platform-specific behavior matters. The iOS app uses Apple's WebKit environment and has different native capabilities from the Linux desktop app. WARP handling is platform-specific, and native file access, networking, permissions and lifecycle behavior should be checked on the platform being changed.

## Development setup

### Requirements

- **Node.js:** 20.19+ or 22.12+. The GitHub Actions workflows currently use Node.js 22.
- **npm:** included with Node.js.
- **Rust:** stable toolchain, with Rust 1.92 or newer to satisfy the backend manifest.
- **Tauri 2 system dependencies:** install the prerequisites for your operating system using the [Tauri v2 prerequisite guide](https://v2.tauri.app/start/prerequisites/).

For Linux development, install the Tauri Linux prerequisites before building. These include the WebKitGTK development libraries and the other packages listed in Tauri's documentation.

### Clone and install

Use the repository's `master` branch as the base for your work:

```sh
git clone https://github.com/z3lc/MIRU.git
cd MIRU
npm ci
```

### Run the frontend

```sh
npm run dev
```

This starts the Vite development server. It is useful for frontend-only work, but native Tauri commands and operating-system integrations require the desktop application.

### Run the desktop application

```sh
npm run tauri -- dev
```

Tauri starts the native application and the Vite development server together.

### Build the frontend

```sh
npm run build
```

This runs the TypeScript project build and Vite production build.

### Build the native application

```sh
npm run tauri -- build
```

The available bundle targets are configured in `src-tauri/tauri.conf.json`. On Linux, the project currently configures Debian, RPM and pacman bundles.

## Checks before opening a pull request

Run the checks that apply to your change. From the repository root:

```sh
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml
```

- `npm run build` checks the TypeScript build and produces the Vite frontend bundle.
- `cargo fmt ... --check` checks Rust formatting without changing files.
- `cargo test ...` runs the Rust test suite.

The package currently does not define separate npm test, lint or formatting scripts. Don't assume that `npm test`, `npm run lint` or `npm run format` are available.

A successful frontend build does **not** prove that native commands, provider requests, VPN tunnels or platform-specific behavior work. Run the app and test the affected functionality wherever possible. If you cannot test on a particular platform or service, say so clearly in your pull request.

## Working on the code

### Frontend

- Use TypeScript and keep types accurate. Avoid introducing `any` where a real type can be defined.
- Use React components for UI and hooks for reusable stateful behavior.
- Keep feature-specific code in the relevant feature directory rather than adding unrelated logic to a large shared component.
- Follow the existing naming and import conventions in nearby files.
- Keep settings defaults and persisted settings types in sync. Check `src/types/settings.ts` and `src/lib/settings.ts` when adding a setting.
- Check desktop and iOS behavior when changing platform-sensitive UI or APIs.

### Rust and Tauri

- Keep native functionality in the Rust backend.
- Tauri commands exposed to the frontend must be registered in the application builder and called with matching argument and return types.
- Use `serde` types for data passed between Rust and TypeScript, and preserve the existing camelCase serialization conventions where applicable.
- Return useful errors instead of silently swallowing failures.
- Be careful with asynchronous work, shared state, process lifecycle and tunnel startup or shutdown.
- Avoid logging secrets, API keys, private WireGuard configuration or authentication tokens.

### Adding or changing a booru source

A source is not added by changing the frontend list alone. The frontend and backend need to agree.

1. Implement the provider request and response parsing in the Rust provider/search implementation in `src-tauri/src/lib.rs`.
2. Add the source name to the `SOURCES` list in `src/booru.ts`.
3. Add an appropriate `SOURCE_INFO` entry in the same file, including any known limitations and required credential fields.
4. Add or update provider-specific settings UI and validation if the source needs credentials or options. See `src/settings/SourcesSettings.tsx`.
5. Check how the provider handles pagination, tag syntax, ratings, media URLs, previews, artists and errors. Map its results into the shared `BooruPost` shape.
6. Test real searches and media loading, including empty results, invalid credentials, rate limits and unavailable responses where practical.

Respect each provider's terms, rate limits and API requirements. Use an appropriate User-Agent where required. Do not add credentials, bypass access controls, or make assumptions that a provider's website HTML is a stable API.

### Adding or changing settings

Settings have several connected pieces. Check all of them rather than only adding a control to the UI:

- The settings type in `src/types/settings.ts`.
- Default values and persistence in `src/lib/settings.ts`.
- The relevant settings page under `src/settings/`.
- The hook or feature that reads and applies the setting.
- Platform-specific behavior and migration/default behavior for existing installations.

Do not make an existing user's settings disappear or reset without a clear reason and an intentional migration.

### Favourites, saved posts and MIRU Server sync

MIRU is local-first. Favourites, saved-post tracking, followed artists and settings are stored by the client. The optional MIRU Server integration synchronises supported metadata between paired clients.

**The server syncs post metadata and source references, not image or video bytes.** Each client fetches and manages its own local media copies. Preserve that distinction when changing sync behavior.

When changing synced data, consider:

- How a new client pairs and performs its initial merge.
- Additions, updates and deletions across multiple devices.
- Offline clients reconnecting later.
- Stable item identity and conflict handling.
- Existing installations with older local data.
- Avoiding accidental uploads of local media files or credentials.

Test with more than one client when changing sync behavior. A single-client happy path is not enough to validate two-way synchronisation.

### Networking, WARP and WireGuard

MIRU can route booru traffic directly or through its supported tunnel integrations. WARP and WireGuard are separate tunnel implementations, and the backend prevents them from being active together.

When changing networking:

- Check direct, WARP and WireGuard request paths.
- Preserve clear failure behavior when a tunnel is enabled but disconnected. Requests should not silently fall back to a direct connection.
- Check proxy handling, DNS behavior, redirects and media loading.
- Keep PhotoPrism and MIRU Server behavior intentional rather than assuming every request should use the booru tunnel.
- Check iOS separately. The desktop Aether sidecar is not the iOS WARP implementation.

Never include a real tunnel configuration, private key or account credential in a commit or issue.

## Testing checklist

Choose the relevant checks for your change. This is a practical guide, not a claim that every item is covered by automated tests.

### Search and media

- [ ] Search an individual provider.
- [ ] Search across **All** enabled providers if the change affects unified search.
- [ ] Check pagination, empty results and provider errors.
- [ ] Check tag autocomplete if affected.
- [ ] Open full-size images and verify GIF/video behavior if affected.
- [ ] Check duplicate handling and media URLs.

### Collections and settings

- [ ] Favourite and unfavourite a post.
- [ ] Save a post and verify saved-post tracking.
- [ ] Restart the app and verify persisted data.
- [ ] Check existing settings are preserved.
- [ ] Verify offline behavior where relevant.

### Integrations and platform behavior

- [ ] Check PhotoPrism authentication and upload behavior if affected.
- [ ] Check MIRU Server pairing and two-way sync if affected.
- [ ] Check tunnel connect, disconnect and failure states if networking is affected.
- [ ] Test on each platform affected by the change, especially iOS when changing platform-specific code.

Include the actual checks you performed in your pull request. Do not tick off tests you did not run.

## Pull requests

1. Create a branch from the current `master` branch:

   ```sh
   git switch master
   git pull
   git switch -c fix/short-description
   ```

2. Make the smallest coherent change that solves the problem.
3. Run the relevant checks and test the behavior.
4. Commit with a clear message describing the change.
5. Push your branch and open a pull request against `master`.

A useful pull request description includes:

- **What changed:** a concise summary.
- **Why:** the problem or use case it addresses.
- **How it was tested:** commands, devices, platforms and services actually tested.
- **Limitations:** anything not tested or any known trade-offs.
- **Screenshots or recordings:** include these for visible UI changes where useful.

Please avoid mixing unrelated refactors, formatting changes and feature work into one pull request. If a change affects stored data, networking, security or sync, explain the compatibility and failure behavior.

## AI-assisted contributions

MIRU is developed with AI assistance, alongside human ideas, implementation decisions, review and testing. AI tools may be used while preparing a contribution, but the person submitting it remains responsible for understanding and checking the result.

Do not submit generated code that you have not reviewed. Make sure you can explain what your change does, why it is needed, and what its failure cases are. Contributions still need to meet the same standards for correctness, security, maintainability and testing.

## Security and responsible disclosure

Please do not publish vulnerabilities, private credentials, API keys, session tokens, personal data or private tunnel configurations in public issues or pull requests.

For a security-sensitive problem, contact the project maintainer privately through the contact options available on the maintainer's GitHub profile rather than posting exploit details publicly.

## Useful references

- [MIRU repository](https://github.com/z3lc/MIRU)
- [Issues and bug reports](https://github.com/z3lc/MIRU/issues)
- [GitHub Releases](https://github.com/z3lc/MIRU/releases)
- [Tauri 2 documentation](https://v2.tauri.app/)
- [React documentation](https://react.dev/)
- [Rust documentation](https://doc.rust-lang.org/)
- [MIRU README](../README.md)
