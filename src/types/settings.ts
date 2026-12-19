export type Quality = "full" | "medium" | "low";
export type SettingsSection = "appearance" | "sources" | "content" | "integrations";

export type Settings = {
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

export type WarpStatus = {
  enabled: boolean;
  starting: boolean;
  connected: boolean;
  message: string;
  lastLog: string;
};
