import { useCallback, useEffect, useRef, useState } from "react";
import { searchBoorus, type BooruPost } from "../booru";
import { displayMediaUrl, imageReferrerPolicy, postKey } from "../lib/media";
import { isIos } from "../lib/platform";
import type { Settings } from "../types/settings";
import { createMaterialPalettes, type MaterialPalettes } from "../lib/materialTheme";

const WALLPAPER_QUERIES = [
  "wallpaper", "landscape", "scenery", "nature", "cityscape", "sky",
  "sunset", "mountains", "ocean", "night", "forest", "space",
  "architecture", "clouds", "stars", "water", "sakura",
];

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function suitable(post: BooruPost): boolean {
  const rating = post.rating?.toLowerCase().trim() || "";
  const safe = !["e", "q", "explicit", "questionable", "nsfw"].includes(rating);
  if (!safe || post.mediaKind !== "image" || !post.imageUrl) return false;

  // Bing's feed supplies full-HD images but its normalised records do not
  // include dimensions. Other providers must report real landscape dimensions.
  if (post.source === "Bing Wallpapers") return true;
  return post.width >= 1920 && post.height >= 1080 && post.width / post.height >= 1.6;
}

async function findWallpaper(
  sources: string[],
  sourceOptions: Settings["sourceOptions"],
  recentKeys: string[],
): Promise<BooruPost | null> {
  if (!sources.length) return null;

  const results = await Promise.allSettled(sources.map(async source => {
    const query = source === "Bing Wallpapers" ? "" : randomItem(WALLPAPER_QUERIES).trim();
    const page = source === "Bing Wallpapers" ? 1 : 1 + Math.floor(Math.random() * 8);
    const options = source === "Wallhaven"
      ? { ...sourceOptions, Wallhaven: { ...sourceOptions.Wallhaven, sorting: "random", resolution: "1920x1080" } }
      : sourceOptions;

    // Wallpaper discovery should not reuse the ordinary search cache. In
    // particular, Wallhaven's random sort must reach its API on every refresh.
    const result = await searchBoorus(source, query, page, 0, options, false);
    const matches = result.posts.filter(suitable);
    if (matches.length || page === 1 || source === "Bing Wallpapers") return matches;

    // Sparse tags can have fewer than eight pages. Retry the first page rather
    // than letting one unlucky page number leave the app without a background.
    const fallback = await searchBoorus(source, query, 1, 0, options, false);
    return fallback.posts.filter(suitable);
  }));

  const candidates = results.flatMap(result => result.status === "fulfilled" ? result.value : []);
  if (!candidates.length) return null;

  const recent = new Set(recentKeys);
  const fresh = candidates.filter(post => !recent.has(postKey(post)));
  const pool = fresh.length ? fresh : candidates;
  return randomItem(pool) ?? null;
}

export function useWallpaper(settings: Settings, warpInitialised: boolean, warpConnected: boolean) {
  const [wallpaperLayers, setWallpaperLayers] = useState({ a: "", b: "" });
  const [activeWallpaperLayer, setActiveWallpaperLayer] = useState<"a" | "b">("a");
  const [currentAutomaticWallpaper, setCurrentAutomaticWallpaper] = useState<BooruPost | null>(null);
  const [materialPalettes, setMaterialPalettes] = useState<MaterialPalettes | null>(null);
  const activeRef = useRef<"a" | "b">("a");
  const currentRef = useRef<BooruPost | null>(null);
  const recentWallpaperKeys = useRef<string[]>([]);
  const showSequence = useRef(0);
  const requestSequence = useRef(0);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;

  const showWallpaper = useCallback((url: string, automaticPost: BooruPost | null = null) => {
    // Keep allowlisted remote backgrounds on MIRU's same-origin media proxy even
    // after an automatic wallpaper is pinned as a manual background. The proxy
    // supplies the CORS header required by Material You's canvas colour sampler.
    const displayUrl = displayMediaUrl(url, automaticPost?.source);
    const sequence = ++showSequence.current;
    const layer = activeRef.current === "a" ? "b" : "a";
    const image = new Image();
    image.referrerPolicy = imageReferrerPolicy(displayUrl) ?? "strict-origin-when-cross-origin";
    image.onload = () => {
      if (sequence !== showSequence.current) return;
      const paletteImage = new Image();
      paletteImage.crossOrigin = "anonymous";
      const applyPalette = () => {
        if (sequence !== showSequence.current) return;
        void createMaterialPalettes(paletteImage).then(nextPalettes => {
          if (sequence === showSequence.current) setMaterialPalettes(nextPalettes);
        });
      };
      paletteImage.onload = applyPalette;
      paletteImage.onerror = applyPalette;
      paletteImage.src = displayUrl;
      currentRef.current = automaticPost;
      setCurrentAutomaticWallpaper(automaticPost);
      if (automaticPost) {
        const key = postKey(automaticPost);
        recentWallpaperKeys.current = [key, ...recentWallpaperKeys.current.filter(item => item !== key)].slice(0, 40);
      }
      setWallpaperLayers(current => ({ ...current, [layer]: displayUrl }));
      activeRef.current = layer;
      requestAnimationFrame(() => setActiveWallpaperLayer(layer));
    };
    image.onerror = () => console.warn("MIRU wallpaper failed to load:", displayUrl);
    image.src = displayUrl;
  }, []);

  useEffect(() => {
    const url = settings.wallpaperUrl.trim();
    if (url) showWallpaper(url, null);
  }, [settings.wallpaperUrl, showWallpaper]);

  useEffect(() => {
    const palette = materialPalettes?.[settings.theme === "light" ? "light" : "dark"];
    if (!palette) return;
    document.querySelectorAll<HTMLElement>(".app").forEach(target => {
      for (const [token, value] of Object.entries(palette)) target.style.setProperty(token, value);
    });
  }, [materialPalettes, settings.theme]);

  const enabledSources = Object.entries(settings.sources)
    .filter(([, enabled]) => enabled)
    .map(([name]) => name);

  const rejectAutomaticWallpaper = useCallback(async () => {
    const rejected = currentRef.current;
    if (!rejected || settings.wallpaperUrl.trim() || !enabledSources.length) return false;
    const request = ++requestSequence.current;
    try {
      const recent = [...recentWallpaperKeys.current, postKey(rejected)];
      const replacement = await findWallpaper(enabledSources, settings.sourceOptions, recent);
      const live = latestSettings.current;
      const stillEnabled = replacement && live.sources[replacement.source] === true;
      if (request !== requestSequence.current || !replacement || !stillEnabled || live.wallpaperUrl.trim() || currentRef.current === null || postKey(currentRef.current) !== postKey(rejected)) return false;
      showWallpaper(replacement.imageUrl, replacement);
      return true;
    } catch (error) {
      console.error("MIRU wallpaper replacement failed:", error);
      return false;
    }
  }, [enabledSources.join("\u0000"), settings.sources, settings.wallpaperUrl, settings.sourceOptions, showWallpaper]);

  useEffect(() => {
    if (!warpInitialised || (settings.warpEnabled && !isIos() && !warpConnected) || settings.wallpaperUrl.trim()) return;
    let cancelled = false;
    const loadWallpaper = async () => {
      if (!enabledSources.length) return;
      const request = ++requestSequence.current;
      try {
        const chosen = await findWallpaper(enabledSources, settings.sourceOptions, recentWallpaperKeys.current);
        if (!cancelled && request === requestSequence.current && chosen && latestSettings.current.sources[chosen.source] === true && !latestSettings.current.wallpaperUrl.trim()) {
          showWallpaper(chosen.imageUrl, chosen);
        }
      } catch (error) {
        if (!cancelled) console.error("MIRU wallpaper search failed:", error);
      }
    };
    void loadWallpaper();
    const interval = window.setInterval(() => { void loadWallpaper(); }, 180000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [settings.wallpaperUrl, settings.sources, settings.sourceOptions, settings.warpEnabled, warpInitialised, warpConnected, enabledSources.join("\u0000"), showWallpaper]);

  return { wallpaperLayers, activeWallpaperLayer, currentAutomaticWallpaper, rejectAutomaticWallpaper };
}
