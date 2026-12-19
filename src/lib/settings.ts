import { SOURCES } from "../booru";
import type { Settings } from "../types/settings";

export const DEFAULT_SETTINGS: Settings = {
  quality: "medium",
  sources: Object.fromEntries(SOURCES.map(source => [source, ["Danbooru", "Yande.re", "Konachan", "Safebooru"].includes(source)])),
  sourceOptions: { Wallhaven: { resolution: "", ratios: "", categories: "111", purity: "100", sorting: "date_added" } },
  nsfw: false,
  nightMode: false,
  nightDim: 45,
  compactGallery: false,
  reduceMotion: false,
  showSource: true,
  cacheSizeMb: 512,
  blacklistedTags: [],
  wallpaperUrl: "",
  wallpaperDim: 55,
  glassBlur: 24,
  photoPrismUrl: "https://example.com/ or http://IP:PORT/",
  photoPrismUsername: "admin",
  warpEnabled: false,
  autoFavouriteSaved: false,
  autoFavouriteDownloaded: false,
};

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem("miru-settings") || "{}");
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      sources: { ...DEFAULT_SETTINGS.sources, ...saved.sources },
      sourceOptions: { ...DEFAULT_SETTINGS.sourceOptions, ...saved.sourceOptions },
      blacklistedTags: Array.isArray(saved.blacklistedTags) ? saved.blacklistedTags : [],
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
