import { SOURCES } from "../booru";
import type { Settings } from "../types/settings";

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  quality: "medium",
  sources: Object.fromEntries(SOURCES.map(source => [source, ["Danbooru", "Yande.re", "Konachan", "Safebooru", "Wallpaper Engine"].includes(source)])),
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
  photoPrismUrl: "",
  photoPrismUsername: "",
  warpEnabled: false,
  wireguardEnabled: false,
  autoFavouriteSaved: false,
  autoFavouriteDownloaded: false,
  autoFavouriteCollections: false,
  downloadFilenameTemplate: "{source}-{id}",
};

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem("miru-settings") || "{}");
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      theme: saved.theme === "light" || saved.theme === "oled" || saved.theme === "dark" ? saved.theme : "dark",
      sources: { ...DEFAULT_SETTINGS.sources, ...saved.sources },
      sourceOptions: { ...DEFAULT_SETTINGS.sourceOptions, ...saved.sourceOptions },
      blacklistedTags: Array.isArray(saved.blacklistedTags) ? saved.blacklistedTags : [],
      downloadFilenameTemplate: typeof saved.downloadFilenameTemplate === "string" && saved.downloadFilenameTemplate.trim() ? saved.downloadFilenameTemplate : DEFAULT_SETTINGS.downloadFilenameTemplate,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
