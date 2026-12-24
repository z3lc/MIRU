import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { searchBoorus, BOORU_CONFIGS, getAvailableBooruConfigs, type BooruDefinition, type BooruPost, type SearchPagination } from "../booru";
import { postKey } from "../lib/media";
import { isIos } from "../lib/platform";
import type { Settings } from "../types/settings";

function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch { return fallback; }
}
const MAX_CACHED_SEARCH_VIEWS = 3;
const MAX_CACHED_SEARCH_PAGES = 2;

function interleaveProviderResults(results: Array<{ posts: BooruPost[] }>, page: number, nsfw: boolean): BooruPost[] {
  const queues = results.map(result => result.posts);
  const positions = queues.map(() => 0);
  const seen = new Set<string>();
  const merged: BooruPost[] = [];
  if (queues.length === 0) return merged;
  // Rotate the starting provider each page so the first configured source does
  // not always win ties. Each source contributes one result per round.
  const start = (Math.max(1, page) - 1) % queues.length;
  let remaining = true;
  while (remaining) {
    remaining = false;
    for (let offset = 0; offset < queues.length; offset++) {
      const index = (start + offset) % queues.length;
      const post = queues[index][positions[index]++];
      if (!post) continue;
      remaining = true;
      if (!nsfw && !["g", "s", "safe"].includes(post.rating?.toLowerCase())) continue;
      const key = postKey(post);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(post);
    }
  }
  return merged;
}

function setBounded<K, V>(cache: Map<K, V>, key: K, value: V, limit: number) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

const emptyPagination = (page: number): SearchPagination => ({ page, hasMore: false, hasResults: false, endReached: false });

export function useBooruSearch(settings: Settings, warpInitialised: boolean, warpConnected: boolean, followedArtists: string[] = [], onSearchStart: () => void = () => {}) {
  const [booruConfigs, setBooruConfigs] = useState<BooruDefinition[]>(BOORU_CONFIGS);
  const availableSources = booruConfigs.map(config => config.name);
  useEffect(() => { getAvailableBooruConfigs().then(setBooruConfigs).catch(() => setBooruConfigs(BOORU_CONFIGS)); }, []);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [searchRevision, setSearchRevision] = useState(0);
  const [validationMessage, setValidationMessage] = useState("");
  const lastSubmission = useRef("");
  const [source, setSource] = useState("All");
  const [posts, setPosts] = useState<BooruPost[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<SearchPagination>(() => emptyPagination(1));
  const [knownPages, setKnownPages] = useState<number[]>([1]);
  const [showForYou, setShowForYou] = useState(false);
  const [showFollowing, setShowFollowing] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readStored("miru-recent-searches", []));
  const [searchCounts, setSearchCounts] = useState<Record<string, number>>(() => readStored("miru-search-counts", {}));
  const lastCountedQuery = useRef("");
  const activeQueries = showForYou ? Object.entries(searchCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => s) : showFollowing ? followedArtists.map(artist => `artist:${artist}`) : [submittedQuery.trim()];
  const recommendationQueries = useMemo(() => Object.entries(searchCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([search]) => search), [searchCounts]);
  const hasUserSearch = !showFollowing && !showForYou && /(?:^|\s)(?:user|profile):[^\s]+/i.test(submittedQuery.trim());
  const manuallySelectedSources = source === "All" ? availableSources.filter(name => settings.sources[name]) : source.split("|").filter(name => availableSources.includes(name) && settings.sources[name]);
  const selectedSources = hasUserSearch
    ? (manuallySelectedSources.includes("Danbooru") ? ["Danbooru"] : [])
    : manuallySelectedSources;
  const submitSearch = useCallback((value = query) => {
    const clean = value.trim();
    setShowForYou(false);
    setShowFollowing(false);
    const tagCount = clean ? clean.split(/[\s,]+/).filter(Boolean).length : 0;
    if (selectedSources.length === 1 && selectedSources[0] === "Danbooru" && tagCount > 2) { setValidationMessage("Danbooru only supports searches with 2 or fewer tags."); return; }
    const key = `${source}\u0000${clean}`;
    if (key === lastSubmission.current && page === 1 && !loading) return;
    lastSubmission.current = key;
    setValidationMessage(""); setSubmittedQuery(clean); setPage(1); setSearchRevision(revision => revision + 1);
  }, [query, source, submittedQuery, page, loading, selectedSources.join("|")]);
  const identity = JSON.stringify([source, selectedSources, activeQueries, showFollowing, settings.nsfw, settings.cacheSizeMb, (settings.warpEnabled && !isIos()), settings.sourceOptions]);
  const appliedIdentity = useRef(identity);
  const pageCache = useRef(new Map<string, Map<number, { posts: BooruPost[]; errors: string[]; pagination: SearchPagination }>>());
  const viewCache = useRef(new Map<string, { page: number; posts: BooruPost[]; errors: string[]; pagination: SearchPagination; knownPages: number[] }>());
  const navigationLock = useRef(false);
  const processedRevision = useRef(0);

  const restoreSession = useCallback((session: { query: string; source: string; page: number }) => {
    const clean = session.query.trim();
    setQuery(clean);
    setSubmittedQuery(clean);
    setSource(session.source);
    setShowForYou(false);
    setShowFollowing(false);
    setValidationMessage("");
    lastSubmission.current = `${session.source}\u0000${clean}`;
    setPage(Math.max(1, session.page));
    setSearchRevision(revision => revision + 1);
  }, []);

  const selectSource = useCallback((value: string) => {
    const current = source === "All" ? availableSources.filter(name => settings.sources[name]) : source.split("|").filter(name => availableSources.includes(name) && settings.sources[name]);
    let next: string[];
    if (value === "All") {
      next = availableSources.filter(name => settings.sources[name]);
    } else if (source === "All") {
      next = [value];
    } else {
      next = current.includes(value) ? current.filter(name => name !== value) : [...current, value];
      if (next.length === 0) next = availableSources.filter(name => settings.sources[name]);
    }
    const allSelected = availableSources.filter(name => settings.sources[name]).every(name => next.includes(name));
    const nextSource = allSelected ? "All" : next.join("|");
    setSource(nextSource);
    setValidationMessage("");
    if (showForYou) {
      setSearchRevision(revision => revision + 1);
      return;
    }
    const clean = submittedQuery.trim();
    if (!clean) return;
    const tagCount = clean.split(/[\s,]+/).filter(Boolean).length;
    if (next.length === 1 && next[0] === "Danbooru" && tagCount > 2) {
      setPosts([]);
      setErrors([]);
      setValidationMessage("Danbooru only supports searches with 2 or fewer tags.");
      return;
    }
    lastSubmission.current = `${nextSource}\u0000${clean}`;
    setSearchRevision(revision => revision + 1);
  }, [showForYou, submittedQuery, source, settings.sources, availableSources]);

  const openForYou = useCallback(() => {
    setShowFollowing(false);
    setShowForYou(true);
    setValidationMessage("");
    lastSubmission.current = "";
    if (recommendationQueries.length === 0) {
      // Let the identity switch save the current gallery before showing an empty For You view.
      setSearchRevision(revision => revision + 1);
      return;
    }
    setSearchRevision(revision => revision + 1);
  }, [recommendationQueries.length]);

  const openFollowing = useCallback(() => {
    setSource("All");
    setShowForYou(false);
    setShowFollowing(true);
    setValidationMessage("");
    lastSubmission.current = "";
    setPage(1);
    setSearchRevision(revision => revision + 1);
  }, []);

  const resetSearch = useCallback(() => {
    lastSubmission.current = "";
    processedRevision.current = 0;
    navigationLock.current = false;
    setShowForYou(false);
    setShowFollowing(false);
    setQuery("");
    setSubmittedQuery("");
    setSearchRevision(0);
    setValidationMessage("");
    setPosts([]);
    setErrors([]);
    setLoading(false);
    setPage(1);
    setKnownPages([1]);
    setPagination(emptyPagination(1));
  }, []);

  useEffect(() => {
    localStorage.setItem("miru-recent-searches", JSON.stringify(recentSearches));
    window.dispatchEvent(new Event("miru-server-local-change"));
  }, [recentSearches]);
  useEffect(() => {
    const onRemoteStorage = (event: Event) => {
      const key = (event as CustomEvent<{key?:string}>).detail?.key;
      if (key !== "miru-recent-searches") return;
      try {
        const value:unknown=JSON.parse(localStorage.getItem("miru-recent-searches")||"[]");
        if(Array.isArray(value)) setRecentSearches(value.filter((item):item is string=>typeof item==="string").slice(0,50));
      } catch { /* Ignore malformed remote history. */ }
    };
    window.addEventListener("miru-server-storage",onRemoteStorage);
    return ()=>window.removeEventListener("miru-server-storage",onRemoteStorage);
  }, []);
  const removeRecentSearch = useCallback((value:string) => setRecentSearches(current => current.filter(item => item !== value)), []);
  useEffect(() => localStorage.setItem("miru-search-counts", JSON.stringify(searchCounts)), [searchCounts]);

  useEffect(() => {
    if (appliedIdentity.current === identity) return;
    setBounded(viewCache.current, appliedIdentity.current, { page, posts, errors, pagination, knownPages }, MAX_CACHED_SEARCH_VIEWS);
    appliedIdentity.current = identity;
    navigationLock.current = false;
    const cachedView = viewCache.current.get(identity);
    if (cachedView) {
      setPage(cachedView.page);
      setPosts(cachedView.posts);
      setErrors(cachedView.errors);
      setPagination(cachedView.pagination);
      setKnownPages(cachedView.knownPages);
    } else {
      setPage(1);
      setPosts([]);
      setErrors([]);
      setPagination(emptyPagination(1));
      setKnownPages([1]);
    }
    // Keep pageCache intact so a temporarily hidden view can be restored instantly.
    setSearchRevision(revision => revision + 1);
  }, [identity]);

  const navigateToPage = useCallback((requested: number) => {
    const target = Math.max(1, pagination.totalPages ? Math.min(requested, pagination.totalPages) : requested);
    if (target === page || loading || navigationLock.current) return;
    navigationLock.current = true;
    setLoading(true);
    setPage(target); setSearchRevision(revision => revision + 1);
  }, [loading, page, pagination.totalPages]);

  useEffect(() => {
    if (searchRevision === 0 || processedRevision.current === searchRevision) return;
    if (appliedIdentity.current !== identity) return;
    if (!warpInitialised || (settings.warpEnabled && !isIos() && !warpConnected)) { setLoading(false); navigationLock.current = false; return; }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const cached = pageCache.current.get(identity)?.get(page);
      if (cached) {
        processedRevision.current = searchRevision;
        setPosts(cached.posts); setErrors(cached.errors); setPagination(cached.pagination); setLoading(false); navigationLock.current = false;
        return;
      }
      setLoading(true); setPosts([]); setErrors([]); onSearchStart();
      if (!showForYou && !showFollowing) {
        const normalised = submittedQuery.trim().toLowerCase();
        if (normalised && normalised !== lastCountedQuery.current) {
          lastCountedQuery.current = normalised;
          setSearchCounts(current => ({ ...current, [normalised]: (current[normalised] || 0) + 1 }));
          setRecentSearches(current => [normalised, ...current.filter(item => item !== normalised)].slice(0, 50));
        }
      }
      if (!activeQueries.length || !activeQueries[0] || !selectedSources.length) { processedRevision.current = searchRevision; setLoading(false); navigationLock.current = false; return; }
      try {
      const tagCount = !showFollowing && !showForYou && submittedQuery.trim() ? submittedQuery.trim().split(/[\s,]+/).filter(Boolean).length : 0;
      const sourcesToSearch = selectedSources.filter(name => !(name === "Danbooru" && tagCount > 2));
      if (sourcesToSearch.length === 0) { processedRevision.current = searchRevision; setPosts([]); setErrors([]); setLoading(false); navigationLock.current = false; return; }
      const taskSpecs = sourcesToSearch.flatMap(name => activeQueries.map(search => ({ name, search })));
      const resultsByIndex: Array<Awaited<ReturnType<typeof searchBoorus>> | null> = taskSpecs.map(() => null);
      let cutoffReached = false;
      const publish = (final: boolean) => {
        if (cancelled) return;
        const completed = resultsByIndex.filter((result): result is Awaited<ReturnType<typeof searchBoorus>> => result !== null);
        const found = interleaveProviderResults(completed, page, settings.nsfw);
        const resultErrors = completed.flatMap(result => result.errors);
        const metadata = completed.map(result => result.pagination);
        const allDone = completed.length === taskSpecs.length;
        if (final && allDone && page > 1 && found.length === 0 && resultErrors.length === 0) {
          const prior = pageCache.current.get(identity)?.get(page - 1);
          if (prior) {
            const capped = { ...prior, pagination: { ...prior.pagination, hasMore: false, endReached: true } };
            pageCache.current.get(identity)?.set(page - 1, capped);
            setPage(page - 1); setPosts(capped.posts); setErrors([]); setPagination(capped.pagination);
            setKnownPages(current => current.filter(value => value < page));
            setLoading(false); navigationLock.current = false;
            return;
          }
        }
        const exact = allDone && resultErrors.length === 0 && taskSpecs.length === 1 && metadata[0]?.totalPages !== undefined
          ? metadata[0].totalPages : undefined;
        const nextPagination: SearchPagination = {
          page,
          ...(exact !== undefined ? { totalPages: exact } : {}),
          hasResults: found.length > 0,
          hasMore: !allDone || metadata.some(item => item.hasMore),
          endReached: allDone && resultErrors.length === 0 && metadata.length > 0 && metadata.every(item => item.endReached),
        };
        setPosts(found);
        setErrors(resultErrors);
        setPagination(nextPagination);
        if (found.length) setKnownPages(current => current.includes(page) ? current : [...current, page].sort((a, b) => a - b));
        if (final && allDone && resultErrors.length === 0) {
          const bucket = pageCache.current.get(identity) ?? new Map();
          setBounded(bucket, page, { posts: found, errors: [], pagination: nextPagination }, MAX_CACHED_SEARCH_PAGES);
          setBounded(pageCache.current, identity, bucket, MAX_CACHED_SEARCH_VIEWS);
        }
      };
      const tasks = taskSpecs.map(async (spec, index) => {
        try {
          resultsByIndex[index] = await searchBoorus(spec.name, spec.search, page, settings.cacheSizeMb, settings.sourceOptions, settings.nsfw);
        } catch (error) {
          resultsByIndex[index] = {
            posts: [],
            errors: [`${spec.name}: ${error instanceof Error ? error.message : String(error)}`],
            pagination: emptyPagination(page),
          };
        }
        if (cutoffReached && !cancelled) publish(resultsByIndex.every(result => result !== null));
        return resultsByIndex[index]!;
      });
      const allResults = Promise.all(tasks);
      let cutoffTimer: number | undefined;
      const cutoff = new Promise<void>(resolve => { cutoffTimer = window.setTimeout(resolve, 900); });
      await Promise.race([allResults.then(() => undefined), cutoff]);
      if (cutoffTimer !== undefined) window.clearTimeout(cutoffTimer);
      if (cancelled) return;
      cutoffReached = true;
      processedRevision.current = searchRevision;
      publish(resultsByIndex.every(result => result !== null));
      setLoading(false);
      navigationLock.current = false;
      // Late providers join the visible page, but incomplete pages are never cached.
      void allResults.then(() => {
        if (!cancelled) publish(true);
      });
      } catch (error) {
        if (!cancelled) { processedRevision.current = searchRevision; console.error("MIRU search failed:", error); setErrors(["Search failed. Check the app console for details."]); setPagination(emptyPagination(page)); }
      } finally {
        if (!cancelled) {
          setLoading(false);
          navigationLock.current = false;
        }
      }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [searchRevision, identity, submittedQuery, source, page, settings.sources, settings.nsfw, settings.cacheSizeMb, settings.warpEnabled, showForYou, showFollowing, followedArtists.join("\\u0000"), activeQueries.join("\u0000"), selectedSources.join("\u0000"), warpInitialised, warpConnected, onSearchStart]);

  return { query, setQuery, source, setSource, selectSource, availableSources, booruConfigs, posts, setPosts, errors, loading, page, setPage, pagination, knownPages, navigateToPage,
    showForYou, setShowForYou, showFollowing, setShowFollowing, openForYou, openFollowing, resetSearch, recentSearches, removeRecentSearch, recommendationQueries, submitSearch, validationMessage, restoreSession };
}
