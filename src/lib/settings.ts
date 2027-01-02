import { SOURCES } from "../booru";
import type { Settings } from "../types/settings";

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  quality: "medium",
  sources: Object.fromEntries(SOURCES.map(source => [source, ["Danbooru", "Yande.re", "Konachan", "Safebooru", "Wallpaper Engine"].includes(source)])),
  sourceOptions: { Wallhaven: { resolution: "", ratios: "", categories: "111", purity: "111", sorting: "date_added" } },
  nsfw: false,
  ratingPreference: "general",
  nightMode: false,
  nightDim: 45,
  compactGallery: false,
  reduceMotion: false,
  showSource: true,
  cacheSizeMb: 512,
  blacklistedTags: [],
  tagAliases: {},
  wallpaperUrl: "",
  wallpaperDim: 55,
  glassBlur: 24,
  photoPrismUrl: "",
  photoPrismUsername: "",
  warpEnabled: false,
  wireguardEnabled: false,
  dnsProvider: "system",
  dnsCustomEndpoint: "",
  autoFavouriteSaved: false,
  autoFavouriteDownloaded: false,
  autoFavouriteCollections: false,
  downloadFilenameTemplate: "{source}-{id}",
};

function normalizeTagAliases(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [tag, aliases] of Object.entries(value as Record<string, unknown>)) {
    if (!tag.trim() || !Array.isArray(aliases)) continue;
    const cleaned = [...new Set(aliases.filter((alias): alias is string => typeof alias === "string").map(alias => alias.trim()).filter(Boolean))];
    if (cleaned.length) result[tag] = cleaned;
  }
  return result;
}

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
      ratingPreference: ["general", "sensitive", "questionable", "explicit"].includes(saved.ratingPreference) ? saved.ratingPreference : (saved.nsfw ? "explicit" : "general"),
      tagAliases: normalizeTagAliases(saved.tagAliases),
      dnsProvider: ["system", "cloudflare", "quad9", "adguard", "uncensored", "custom"].includes(saved.dnsProvider) ? saved.dnsProvider : "system",
      dnsCustomEndpoint: typeof saved.dnsCustomEndpoint === "string" ? saved.dnsCustomEndpoint : "",
      downloadFilenameTemplate: typeof saved.downloadFilenameTemplate === "string" && saved.downloadFilenameTemplate.trim() ? saved.downloadFilenameTemplate : DEFAULT_SETTINGS.downloadFilenameTemplate,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
