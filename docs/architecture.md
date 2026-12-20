# MIRU Architecture Documentation

## Overview

MIRU is a Tauri application combining a Rust backend with a React frontend, built to browse and discover artwork from multiple booru image sources. The app uses localStorage for settings persistence and includes optional integrations with Cloudflare WARP (proxy) and PhotoPrism (AI tagging).

## Directory Structure

```
MIRU/
├── src-tauri/                 # Rust backend
│   ├── Cargo.toml            # Rust dependencies
│   ├── build.rs              # Build script
│   ├── tauri.conf.json       # Tauri application config
│   ├── binaries/             # External binaries (Aether for WARP)
│   └── src/
│       ├── lib.rs            # Main module with all Tauri commands
│       ├── main.rs           # Binary entry point
│       ├── warp.rs           # WARP integration logic
│       ├── media_proxy.rs    # Media caching proxy
│       └── photoprism_filename.rs  # PhotoPrism metadata
├── src/                       # React frontend
│   ├── components/           # Reusable UI components
│   ├── features/             # Feature modules (WARP, PhotoPrism)
│   ├── hooks/                # Custom React hooks
│   ├── lib/                  # Utility functions
│   ├── settings/             # Settings panels
│   ├── types/                # TypeScript type definitions
│   ├── App.tsx               # Main application component
│   ├── style.css             # Global styles and theming
│   └── vite-env.d.ts         # Vite environment declarations
├── src-tauri/target/         # Build artifacts (generated)
├── node_modules/             # npm dependencies (ignored in git)
├── dist/                     # Built frontend (generated)
└── .opencode/                # OpenCode agent configuration
```

## Frontend Stack

- **React 18** with TypeScript
- **Vite** as build tool and dev server
- **CSS custom properties** for theming
- **localStorage** for data persistence
- No external state management library - pure React hooks

### Build Commands
```bash
npm ci                 # Install dependencies
npm run dev            # Start dev server (vite)
npm run build          # Production build
npm run tauri dev     # Run Tauri with hot reload
npm run tauri build   # Build app for distribution
```

## Backend Stack

- **Rust** as primary language
- **Tauri v2** for desktop integration
- **reqwest** for HTTP requests to boorus
- **rusqlite** for local SQLite storage
- **keyring** for credential storage
- **External binary**: Aether (WARP proxy management)

### Tauri Commands

All frontend-to-backend communication happens via `invoke()` calls registered in `src-tauri/src/lib.rs`. Commands are exposed with proper TypeScript types for type safety.

## Component Model

Components follow a composition pattern where:

1. **App.tsx** initializes global hooks and state
2. **NavigationDrawer** provides sidebar navigation
3. **GalleryPage** displays search results with toolbar
4. **Gallery** renders the image grid
5. **ImageViewer** shows full-screen images as overlay
6. **ContextMenu** handles right-click actions

Components are typically small, focused units that receive props from parent hooks rather than maintaining their own complex state.

## State Management Pattern

```typescript
// Hook definition
function useFeature(initialState: T) {
  const [state, setState] = useState<T>(initialState);
  
  return { state, setState };
}

// Usage in component
const { state, setState } = useFeature(initialValue);
setState(newValue);
```

All hooks persist to localStorage automatically via `useSettings`, while feature-specific data (search results, downloads) are kept in memory and cleared on app restart.

## Theming System

MIRU uses CSS custom properties defined in `src/style.css`:

```css
:root {
  --bg: #0d0b13;
  --accent: #c4a6ff;
  --text: #f1edf8;
  /* ... additional variables */
}

.theme-light { /* light theme overrides */ }
.theme-oled { /* pure black background */ }
.night-mode { /* dark overlay */ }
```

Themes are applied via React class names on the `<main>` element, with dynamic CSS variables injected through the `style` prop.

## External Dependencies

### Frontend (package.json)
- `@tauri-apps/api` - Tauri IPC communication
- `lucide-react` - Icon component library

### Backend (Cargo.toml)
- `reqwest` - HTTP client
- `rusqlite` - SQLite database
- `keyring` - System credential storage
- `serde`, `serde_json` - JSON serialization
- `uuid` - UUID generation
- `base64` - Base64 encoding

## Security Considerations

- No central server - all data local
- Credentials stored via keyring or user-provided passwords
- Content filter: NSFW toggle for age-restricted sources
- CSP (Content Security Policy) set to null for booru image flexibility
