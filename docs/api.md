# MIRU Public API Documentation

## TypeScript Type Definitions

### Core Types (`src/types/settings.ts`)

```typescript
export type Quality = "full" | "medium" | "low";
export type SettingsSection = 
  | "appearance" 
  | "sources" 
  | "content" 
  | "integrations" 
  | "about" 
  | "developer";
export type Theme = "light" | "dark" | "oled";

export type Settings = {
  theme: Theme;
  quality: Quality;
  sources: Record<string, boolean>;
  sourceOptions: Record<string, Record<string, string>>;
  nsfw: boolean;
  nightMode: boolean;
  nightDim: number;
  compactGallery: boolean;
  reduceMotion: boolean;
  showSource: boolean;
  cacheSizeMb: number;
  blacklistedTags: string[];
  wallpaperUrl: string;
  wallpaperDim: number;
  glassBlur: number;
  photoPrismUrl: string;
  photoPrismUsername: string;
  warpEnabled: boolean;
  autoFavouriteSaved: boolean;
  autoFavouriteDownloaded: boolean;
};
```

### Booru Post Type (`src/booru.ts`)

```typescript
export type MediaKind = "image" | "gif" | "video";

export type BooruPost = {
  id: number;
  sourceId?: string;
  source: string;
  postUrl: string;
  imageUrl: string;
  sampleUrl: string;
  previewUrl: string;
  tags: string[];
  rating: "s" | "q" | "g" | "e";
  score: number;
  artist: string;
  width: number;
  height: number;
  fileType: "IMAGE" | "GIF" | "VIDEO";
  mediaKind: MediaKind;
  tagCategories?: Record<string, string[]>;
  md5?: string;
  colors?: string[];
};

export type SearchPagination = {
  page: number;
  totalPages?: number;
  hasMore: boolean;
  hasResults: boolean;
  endReached: boolean;
};
```

### Warp Status Type (`src/types/settings.ts`)

```typescript
export type WarpStatus = {
  enabled: boolean;
  starting: boolean;
  connected: boolean;
  message: string;
  lastLog: string;
};
```

## Rust Backend Commands (`src-tauri/src/lib.rs`)

### Command Exports

All commands are registered via `tauri::plugin::Command` in the main Tauri plugin. They're invoked from frontend using `invoke("command_name")`.

#### Search Commands
- **`search_boorus(source, query, page, ...)`**: Fetch images from booru sources
- **`search_sources()`**: Get list of available booru sources

#### WARP Commands  
- **`warp_start()`**: Start Cloudflare WARP proxy
- **`warp_stop()`**: Stop WARP proxy
- **`warp_status()`**: Check WARP connection status

#### Media Proxy Commands
- **`media_proxy_fetch(url)`**: Fetch image through media cache proxy
- **`media_proxy_store(image_data, original_url)`**: Store cached image

#### PhotoPrism Commands
- **`photo_prism_add_image(file_path)`**: Send image to PhotoPrism for AI tagging
- **`photo_prism_get_tags(photo_id)`**: Get AI-generated tags

#### Other Utilities
- **`photoprism_filename(filename)`**: Parse PhotoPrism metadata filename
- Various system commands (platform detection, etc.)

## Frontend Hooks API

### useSettings()
Returns current settings and update functions.

```typescript
const { settings, setSettings, updateSettings } = useSettings();
```

### useBooruSearch(settings, warpInitialised, warpConnected)
Handles search logic including multi-source requests, pagination, and caching.

```typescript
const {
  query, setQuery,
  source, setSource, selectSource,
  posts, errors, loading, page, setPage,
  showForYou, setShowForYou, openForYou, resetSearch,
  recentSearches, recommendationQueries, submitSearch, validationMessage
} = useBooruSearch(settings, warpInitialised, warpConnected);
```

### useWarp(settings, updateSettings)
Manages WARP proxy connection state and status.

```typescript
const {
  warpStatus, setWarpStatus,
  warpInitialised, warpBusy, warpTesting,
  changeWarpEnabled, testWarpConnection
} = useWarp(settings, updateSettings);
```

### useFavourites()
Handles favourite posts storage and toggling.

```typescript
const { favouritePosts, favourites, toggleFavourite } = useFavourites();
```

### useSaved()
Manages saved downloads with auto-favourite automation option.

```typescript
const { saved, toggleSaved, markSaved } = useSaved();
```

### useWallpaper(settings, warpInitialised, warpConnected)
Handles automatic wallpaper installation and layers.

```typescript
const { 
  wallpaperLayers, activeWallpaperLayer, 
  currentAutomaticWallpaper, rejectAutomaticWallpaper 
} = useWallpaper(settings, warpInitialised, warpConnected);
```

### usePhotoPrism(settings)
Manages PhotoPrism integration with authentication state.

```typescript
const {
  password, setPassword, status, setStatus,
  saveConnection, testConnection, addToPhotoPrism, saveImage,
  message, setMessage, passwordSaved, setPasswordSaved
} = usePhotoPrism(settings);
```

## Utility Functions (`src/lib/`)

### src/lib/media.ts

```typescript
// Get unique key for deduplication
export function postKey(post: BooruPost): string;

// Handle Yande.re no-referrer requirement
export function imageReferrerPolicy(url: string): "no-referrer" | undefined;

// Convert external URL to proxy:// format for caching
export function displayMediaUrl(url: string, source?: string): string;

// Determine resolution quality (4K, 2K, 1080p, LOW)
export function getResolution(post: BooruPost): string | null;

// Get media badge (IMAGE/GIF/VIDEO)
export function getMediaBadge(post: BooruPost): string;

// Format bytes as human-readable
export function formatBytes(bytes: number): string;

// Get image URL based on quality setting
export function getImageForPost(post: BooruPost, quality: Quality): string;
```

### src/lib/settings.ts

```typescript
export const DEFAULT_SETTINGS: Settings; // Default settings object
export function loadSettings(): Settings; // Load with localStorage fallback
```

### src/lib/platform.ts

```typescript
export function isIos(): boolean; // Check if running on iOS
```

## Settings Sections (`src/types/settings.ts`)

Available settings sections for UI panels:

- **`appearance`**: Theme, wallpapers, glass blur, compact mode
- **`sources`**: Enable/disable booru sources, configure options (e.g., Wallhaven categories)
- **`content`**: NSFW toggle, cache size, blacklisted tags, search history
- **`integrations`**: PhotoPrism and WARP connection settings
- **`about`**: Credits and links
- **`developer`**: Debug tools and advanced options
