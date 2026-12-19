import { useEffect, useMemo, useRef, useState } from "react";
import { searchBoorus, SOURCES, type BooruPost } from "../booru";
import { postKey } from "../lib/media";
import type { Settings } from "../types/settings";

function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch { return fallback; }
}

export function useBooruSearch(settings: Settings, warpInitialised: boolean, warpConnected: boolean, onSearchStart: () => void = () => {}) {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("All");
  const [posts, setPosts] = useState<BooruPost[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [showForYou, setShowForYou] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readStored("miru-recent-searches", []));
  const [searchCounts, setSearchCounts] = useState<Record<string, number>>(() => readStored("miru-search-counts", {}));
  const lastCountedQuery = useRef("");

  useEffect(() => localStorage.setItem("miru-recent-searches", JSON.stringify(recentSearches)), [recentSearches]);
  useEffect(() => localStorage.setItem("miru-search-counts", JSON.stringify(searchCounts)), [searchCounts]);

  const recommendationQueries = useMemo(() => Object.entries(searchCounts)
    .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([search]) => search), [searchCounts]);

  useEffect(() => {
    if (!warpInitialised || (settings.warpEnabled && !warpConnected)) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const activeQueries = showForYou ? recommendationQueries : [query.trim()];
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setPosts([]);
      setErrors([]);
      onSearchStart();
      if (!showForYou) {
        const normalised = query.trim().toLowerCase();
        if (normalised && normalised !== lastCountedQuery.current) {
          lastCountedQuery.current = normalised;
          setSearchCounts(current => ({ ...current, [normalised]: (current[normalised] || 0) + 1 }));
          setRecentSearches(current => [normalised, ...current.filter(item => item !== normalised)].slice(0, 5));
        }
      }
      if (!activeQueries.length || !activeQueries[0]) { setLoading(false); return; }
      try {
        const selectedSources = source === "All"
          ? SOURCES.filter(name => settings.sources[name])
          : settings.sources[source] ? [source] : [];
        if (!selectedSources.length) { setLoading(false); return; }
        const results = await Promise.all(selectedSources.flatMap(name => activeQueries.map(search => searchBoorus(name, search, page, settings.cacheSizeMb))));
        if (!cancelled) {
          const seen = new Set<string>();
          setPosts(results.flatMap(result => result.posts).filter(post => {
            const key = postKey(post);
            if (seen.has(key)) return false;
            seen.add(key);
            return settings.nsfw || ["g", "s", "safe"].includes(post.rating?.toLowerCase());
          }));
          setErrors(results.flatMap(result => result.errors));
        }
      } catch (error) {
        if (!cancelled) {
          console.error("MIRU search failed:", error);
          setErrors(["Search failed. Check the app console for details."]);
        }
      } finally { if (!cancelled) setLoading(false); }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, source, page, settings.sources, settings.nsfw, settings.cacheSizeMb, settings.warpEnabled, showForYou, recommendationQueries, warpInitialised, warpConnected, onSearchStart]);

  return { query, setQuery, source, setSource, posts, setPosts, errors, loading, page, setPage,
    showForYou, setShowForYou, recentSearches, recommendationQueries };
}
