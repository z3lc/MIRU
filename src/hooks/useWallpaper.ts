import { useCallback, useEffect, useRef, useState } from "react";
import { searchBoorus, type BooruPost } from "../booru";
import { displayMediaUrl, imageReferrerPolicy, postKey } from "../lib/media";
import type { Settings } from "../types/settings";

function suitable(post: BooruPost): boolean {
  const rating = post.rating?.toLowerCase().trim() || "";
  const safe = !["e", "q", "explicit", "questionable", "nsfw"].includes(rating);
  return safe && post.mediaKind !== "video" && post.mediaKind !== "gif" &&
    post.width >= 1920 && post.height >= 1080 && post.width / post.height >= 1.6 && Boolean(post.imageUrl);
}

async function findWallpaper(sources: string[], cacheSizeMb: number, sourceOptions: Settings["sourceOptions"], rejected?: BooruPost): Promise<BooruPost | null> {
  if (!sources.length) return null;
  const enabled = new Set(sources);
  for (const query of ["wallpaper", "landscape", "scenery"]) {
    const results = await Promise.all(sources.map(name => searchBoorus(name, query, 1, cacheSizeMb, sourceOptions, false)));
    const candidates = results.flatMap(result => result.posts).filter(post => enabled.has(post.source) && suitable(post)).filter(post =>
      !rejected || (postKey(post) !== postKey(rejected) && post.imageUrl !== rejected.imageUrl)
    );
    if (candidates.length) {
      candidates.sort((a, b) => (b.score || 0) - (a.score || 0));
      const shortlist = candidates.slice(0, Math.min(30, candidates.length));
      return shortlist[Math.floor(Math.random() * shortlist.length)] ?? null;
    }
  }
  return null;
}

export function useWallpaper(settings: Settings, warpInitialised: boolean, warpConnected: boolean) {
  const [wallpaperLayers, setWallpaperLayers] = useState({ a: "", b: "" });
  const [activeWallpaperLayer, setActiveWallpaperLayer] = useState<"a" | "b">("a");
  const [currentAutomaticWallpaper, setCurrentAutomaticWallpaper] = useState<BooruPost | null>(null);
  const activeRef = useRef<"a" | "b">("a");
  const currentRef = useRef<BooruPost | null>(null);
  const showSequence = useRef(0);
  const requestSequence = useRef(0);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;

  const showWallpaper = useCallback((url: string, automaticPost: BooruPost | null = null) => {
    const displayUrl = automaticPost ? displayMediaUrl(url, automaticPost.source) : url;
    const sequence = ++showSequence.current;
    const layer = activeRef.current === "a" ? "b" : "a";
    const image = new Image();
    image.referrerPolicy = imageReferrerPolicy(displayUrl) ?? "strict-origin-when-cross-origin";
    image.onload = () => {
      if (sequence !== showSequence.current) return;
      // Only commit the post identity once its replacement image is ready. The current
      // layer remains visible on load failure, avoiding a flash or a blank background.
      currentRef.current = automaticPost;
      setCurrentAutomaticWallpaper(automaticPost);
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

  const enabledSources = Object.entries(settings.sources)
    .filter(([, enabled]) => enabled)
    .map(([name]) => name);

  const rejectAutomaticWallpaper = useCallback(async () => {
    const rejected = currentRef.current;
    if (!rejected || settings.wallpaperUrl.trim() || !enabledSources.length) return false;
    const request = ++requestSequence.current;
    try {
      const replacement = await findWallpaper(enabledSources, settings.cacheSizeMb, settings.sourceOptions, rejected);
      // The enabled set or selected background could have changed while requests ran.
      const live = latestSettings.current;
      const stillEnabled = replacement && live.sources[replacement.source] === true;
      if (request !== requestSequence.current || !replacement || !stillEnabled || live.wallpaperUrl.trim() || currentRef.current === null || postKey(currentRef.current) !== postKey(rejected)) return false;
      showWallpaper(replacement.imageUrl, replacement);
      return true;
    } catch (error) {
      console.error("MIRU wallpaper replacement failed:", error);
      return false;
    }
  }, [enabledSources.join("\u0000"), settings.sources, settings.wallpaperUrl, settings.cacheSizeMb, settings.sourceOptions, showWallpaper]);

  useEffect(() => {
    if (!warpInitialised || (settings.warpEnabled && !warpConnected) || settings.wallpaperUrl.trim()) return;
    let cancelled = false;
    const loadWallpaper = async () => {
      if (!enabledSources.length) return;
      const request = ++requestSequence.current;
      try {
        const chosen = await findWallpaper(enabledSources, settings.cacheSizeMb, settings.sourceOptions);
        if (!cancelled && request === requestSequence.current && chosen && latestSettings.current.sources[chosen.source] === true && !latestSettings.current.wallpaperUrl.trim()) showWallpaper(chosen.imageUrl, chosen);
      } catch (error) {
        if (!cancelled) console.error("MIRU wallpaper search failed:", error);
      }
    };
    void loadWallpaper();
    const interval = window.setInterval(() => { void loadWallpaper(); }, 180000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [settings.wallpaperUrl, settings.sources, settings.cacheSizeMb, settings.sourceOptions, settings.warpEnabled, warpInitialised, warpConnected, enabledSources.join("\u0000"), showWallpaper]);

  return { wallpaperLayers, activeWallpaperLayer, currentAutomaticWallpaper, rejectAutomaticWallpaper };
}
