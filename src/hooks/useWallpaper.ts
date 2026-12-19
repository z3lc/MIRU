import { useCallback, useEffect, useRef, useState } from "react";
import { searchBoorus, SOURCES, type BooruPost } from "../booru";
import { imageReferrerPolicy } from "../lib/media";
import type { Settings } from "../types/settings";

export function useWallpaper(settings: Settings, warpInitialised: boolean, warpConnected: boolean) {
  const [wallpaperLayers, setWallpaperLayers] = useState({ a: "", b: "" });
  const [activeWallpaperLayer, setActiveWallpaperLayer] = useState<"a" | "b">("a");
  const wallpaperLayerRef = useRef(false);
  const showWallpaper = useCallback((url: string) => {
    const nextIsA = !wallpaperLayerRef.current;
    wallpaperLayerRef.current = nextIsA;
    const layer = nextIsA ? "a" : "b";
    const image = new Image();
    image.referrerPolicy = imageReferrerPolicy(url) ?? "strict-origin-when-cross-origin";
    image.onload = () => {
      setWallpaperLayers(current => ({ ...current, [layer]: url }));
      requestAnimationFrame(() => setActiveWallpaperLayer(layer));
    };
    image.onerror = () => console.warn("MIRU wallpaper failed to load:", url);
    image.src = url;
  }, []);

useEffect(() => {
  const url = settings.wallpaperUrl.trim();

  if (url) {
    showWallpaper(url);
  }
}, [settings.wallpaperUrl, showWallpaper]);


useEffect(() => {
  if (
    !warpInitialised ||
    (settings.warpEnabled && !warpConnected)
  ) {
    return;
  }

  if (settings.wallpaperUrl.trim()) return;

  let cancelled = false;
  let searching = false;

  const loadWallpaper = async () => {
  console.log("MIRU: Automatic wallpaper refresh triggered.");
    if (searching || cancelled) return;

    const enabledSources = SOURCES.filter(
      name => settings.sources[name]
    );

    if (enabledSources.length === 0) {
      console.warn("MIRU: No wallpaper sources enabled.");
      return;
    }

    searching = true;

    try {
      // Try increasingly broad searches if providers return nothing.
      const queries = ["wallpaper", "landscape", "scenery"];
      let candidates: BooruPost[] = [];

      for (const query of queries) {
        if (cancelled) return;

        const results = await Promise.all(
          enabledSources.map(name =>
            searchBoorus(
              name,
              query,
              1,
              settings.cacheSizeMb
            )
          )
        );

        if (cancelled) return;

        const found = results.flatMap(result => result.posts);

        candidates = found.filter(post => {
          const rating = post.rating?.toLowerCase().trim() || "";

          // Never use explicitly adult or questionable artwork.
          const unsafe = [
            "e",
            "q",
            "explicit",
            "questionable",
            "nsfw",
          ].includes(rating);

          // Prefer still images.
          const stillImage =
            post.mediaKind !== "video" &&
            post.mediaKind !== "gif";

          // Prefer landscape images, but don't reject posts
          // just because a provider omitted their dimensions.
const hasDimensions = (post.width || 0) > 0 && (post.height || 0) > 0;

const desktopWallpaper =
  hasDimensions &&
  post.width >= 1920 &&
  post.height >= 1080 &&
  post.width / post.height >= 1.6;

return !unsafe && stillImage && desktopWallpaper && Boolean(post.imageUrl
          );
        });

        console.log(
          `MIRU wallpaper: "${query}" found ${found.length} posts, ${candidates.length} usable.`
        );

        if (candidates.length > 0) break;
      }

      if (cancelled) return;

      if (candidates.length === 0) {
        console.warn("MIRU: No suitable automatic wallpapers found.");
        return;
      }

      // Mix high-scoring images with some randomness.
      candidates.sort(
        (a, b) => (b.score || 0) - (a.score || 0)
      );

      const shortlist = candidates.slice(
        0,
        Math.min(30, candidates.length)
      );

      const chosen =
        shortlist[Math.floor(Math.random() * shortlist.length)];

if (chosen) {
  console.log("MIRU: New wallpaper selected:", chosen.imageUrl);
  showWallpaper(chosen.imageUrl);
} else {
  console.warn("MIRU: No wallpaper selected.");
}
    } catch (error) {
      console.error("MIRU wallpaper search failed:", error);
    } finally {
      searching = false;
    }
  };

  void loadWallpaper();

  const interval = window.setInterval(() => {
    void loadWallpaper();
  }, 180000);

  return () => {
    cancelled = true;
    window.clearInterval(interval);
  };
}, [
  settings.wallpaperUrl,
  settings.sources,
  settings.cacheSizeMb,
  showWallpaper,
  warpInitialised,
  settings.warpEnabled,
  warpConnected,
]);



  return { wallpaperLayers, activeWallpaperLayer, showWallpaper };
}
