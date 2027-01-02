export type Quality = "full" | "medium" | "low";
export type SettingsSection = "appearance" | "sources" | "content" | "tags" | "integrations" | "networking" | "about" | "updates" | "developer" | "miru-server" | "security" | "library";
export type Theme = "light" | "dark" | "oled";

export type Settings = {
  theme: Theme;
  quality: Quality;
  sources: Record<string, boolean>;
  sourceOptions: Record<string, Record<string, string>>;
  nsfw: boolean;
  ratingPreference: "general" | "sensitive" | "questionable" | "explicit";
  nightMode: boolean;
  nightDim: number;
  compactGallery: boolean;
  reduceMotion: boolean;
  showSource: boolean;
  cacheSizeMb: number;
  blacklistedTags: string[];
  tagAliases: Record<string, string[]>;
  wallpaperUrl: string;
  wallpaperDim: number;
  glassBlur: number;
  photoPrismUrl: string;
  photoPrismUsername: string;
  warpEnabled: boolean;
  wireguardEnabled: boolean;
  dnsProvider: string;
  dnsCustomEndpoint: string;
  autoFavouriteSaved: boolean;
  autoFavouriteDownloaded: boolean;
  autoFavouriteCollections: boolean;
  downloadFilenameTemplate: string;
};

export type WarpStatus = {
  enabled: boolean;
  starting: boolean;
  connected: boolean;
  message: string;
  lastLog: string;
};
