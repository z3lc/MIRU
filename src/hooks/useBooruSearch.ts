import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { searchBoorus, BOORU_CONFIGS, getAvailableBooruConfigs, type BooruDefinition, type BooruPost, type SearchPagination } from "../booru";
import { postKey } from "../lib/media";
import { expandTagAliases } from "../lib/tagAliases";
import { isIos } from "../lib/platform";
import type { Settings } from "../types/settings";

function countSearchTags(query: string): number {
  const tokens: string[] = [];
  let token = "";
  let quoted = false;
  for (const character of query) {
    if (character === '"') {
      quoted = !quoted;
      token += character;
    } else if (!quoted && (character === "," || /\s/.test(character))) {
      if (token) tokens.push(token);
      token = "";
    } else {
      token += character;
    }
  }
  if (token) tokens.push(token);
  const meta = new Set(["score", "rating", "order", "user", "profile", "id", "source", "width", "height", "mpixels", "date", "filetype", "md5", "parent", "pool", "fav", "status", "duration", "ratio", "limit", "page"]);
  return tokens.filter(value => {
    const normalized = value.replace(/^[~-]/, "");
    const separator = normalized.indexOf(":");
    return separator < 0 || !meta.has(normalized.slice(0, separator).toLowerCase());
  }).length;
}

function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch { return fallback; }
}
const MAX_CACHED_SEARCH_VIEWS = 3;
const VIRTUAL_PAGE_SIZE = 60;
const TBIB_API_PAGE_SIZE = 100;
const MAX_SESSION_PAGES = 50;
const MAX_EMPTY_PROVIDER_PAGES = 20;
type ProviderBuffer = {
  source: string;
  query: string;
  nextPage: number;
  buffer: BooruPost[];
  exhausted: boolean;
  failed: boolean;
  emptyPages: number;
  skipRawPosts: number;
  errors: string[];
};
type VirtualPage = { posts: BooruPost[]; errors: string[]; pagination: SearchPagination };
type UnifiedSearchSession = {
  providers: ProviderBuffer[];
  seen: Set<string>;
  pages: Map<number, VirtualPage>;
  nextVirtualPage: number;
  buildPromise: Promise<void> | null;
};


function providerContributionWeight(post: BooruPost, query: string): number {
  const tags = new Set(post.tags.map(tag => tag.toLowerCase()));
  const terms = query.toLowerCase().split(/\s+/).flatMap(raw => {
    if (raw.startsWith("-")) return [];
    const separator = raw.indexOf(":");
    if (separator >= 0) {
      const namespace = raw.slice(0, separator).replace(/^~/, "");
      if (["rating", "order", "score", "id", "user", "source"].includes(namespace)) return [];
      return [raw.slice(separator + 1).replace(/^~/, "")];
    }
    return [raw.replace(/^~/, "")];
  }).filter(term => term.length > 1);
  const relevance = terms.length
    ? terms.filter(term => tags.has(term)).length / terms.length
    : 0.5;
  const pixels = Math.max(0, post.width * post.height);
  const resolution = pixels > 0 ? Math.min(1, Math.log10(pixels) / 7.2) : 0.45;
  const score = Math.min(1, Math.log1p(Math.max(0, post.score)) / Math.log(1001));
  const utility = relevance * 0.65 + resolution * 0.2 + score * 0.15;
  return utility >= 0.72 ? 2 : 1;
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
  const sessionCache = useRef(new Map<string, UnifiedSearchSession>());
  const viewCache = useRef(new Map<string, { page: number; posts: BooruPost[]; errors: string[]; pagination: SearchPagination; knownPages: number[] }>());
  const restoreTargetPage = useRef<number | null>(null);
  const lastCountedQuery = useRef("");
  const activeQueries = showForYou ? Object.entries(searchCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => s) : showFollowing ? followedArtists.map(artist => `artist:${artist}`) : [submittedQuery.trim()];
  const recommendationQueries = useMemo(() => Object.entries(searchCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([search]) => search), [searchCounts]);
  const hasUserSearch = !showFollowing && !showForYou && /(?:^|[\s,])(?:user|profile):[^\s,]+/i.test(submittedQuery.trim());
  const manuallySelectedSources = source === "All" ? availableSources.filter(name => settings.sources[name]) : source.split("|").filter(name => availableSources.includes(name) && settings.sources[name]);
  const selectedSources = hasUserSearch
    ? (manuallySelectedSources.includes("Danbooru") ? ["Danbooru"] : [])
    : manuallySelectedSources;
  const submitSearch = useCallback((value = query) => {
    const clean = value.trim();
    setShowForYou(false);
    setShowFollowing(false);
    const tagCount = countSearchTags(clean);
    if (selectedSources.length === 1 && selectedSources[0] === "Danbooru" && tagCount > 2) { setValidationMessage("Danbooru only supports searches with 2 or fewer tags."); return; }
    const key = `${source}\u0000${clean}`;
    if (key === lastSubmission.current && page === 1 && !loading && errors.length === 0) return;
    sessionCache.current.clear();
    viewCache.current.clear();
    lastSubmission.current = key;
    setValidationMessage(""); setSubmittedQuery(clean); setPage(1); setSearchRevision(revision => revision + 1);
  }, [query, source, submittedQuery, page, loading, errors.length, selectedSources.join("|")]);
  const identity = JSON.stringify([source, selectedSources, activeQueries, showFollowing, settings.ratingPreference, settings.nsfw, settings.blacklistedTags, settings.tagAliases, settings.cacheSizeMb, (settings.warpEnabled && !isIos()), settings.sourceOptions]);
  const appliedIdentity = useRef(identity);
  const navigationLock = useRef(false);
  const processedRevision = useRef(0);

  const restoreSession = useCallback((session: { query: string; source: string; page: number }) => {
    const clean = session.query.trim();
    restoreTargetPage.current = Math.min(MAX_SESSION_PAGES, Math.max(1, session.page));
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
    sessionCache.current.clear();
    viewCache.current.clear();
    restoreTargetPage.current = null;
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
    const restoredPage = restoreTargetPage.current;
    const initialPage = Math.min(MAX_SESSION_PAGES, restoredPage ?? cachedView?.page ?? 1);
    restoreTargetPage.current = null;
    const session = sessionCache.current.get(identity);
    const cachedPage = session?.pages.get(initialPage);
    if (cachedPage) {
      setPage(initialPage);
      setPosts(cachedPage.posts);
      setErrors(cachedPage.errors);
      setPagination(cachedPage.pagination);
      setKnownPages([...session!.pages.keys()].sort((a, b) => a - b));
    } else if (cachedView && session) {
      setPage(initialPage);
      setPosts(cachedView.posts);
      setErrors(cachedView.errors);
      setPagination(cachedView.pagination);
      setKnownPages(cachedView.knownPages);
    } else {
      setPage(initialPage);
      setPosts([]);
      setErrors([]);
      setPagination(emptyPagination(initialPage));
      setKnownPages([1]);
    }
    // Sessions retain validated provider buffers and completed virtual pages in memory.
    // On app restart they are rebuilt from page 1, so ephemeral cursors are never trusted.
    setSearchRevision(revision => revision + 1);
  }, [identity]);

  const navigateToPage = useCallback((requested: number) => {
    if (requested > MAX_SESSION_PAGES && !pagination.totalPages) {
      setValidationMessage(`A search session is limited to ${MAX_SESSION_PAGES} virtual pages to keep memory and provider replay bounded.`);
      return;
    }
    const target = Math.min(MAX_SESSION_PAGES, Math.max(1, pagination.totalPages ? Math.min(requested, pagination.totalPages) : requested));
    if (target === page || loading || navigationLock.current) return;
    if (import.meta.env.DEV) console.warn("[MIRU pagination] navigate", { from: page, requested, target });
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
      restoreTargetPage.current = null;
      const tagCount = !showFollowing && !showForYou ? countSearchTags(submittedQuery.trim()) : 0;
      const invalidDanbooru = selectedSources.length === 1 && selectedSources[0] === "Danbooru" && tagCount > 2;
      const sourcesToSearch = selectedSources.filter(name => !(name === "Danbooru" && tagCount > 2));
      const taskSpecs = sourcesToSearch.flatMap(name => activeQueries.flatMap(search => expandTagAliases(search, settings.tagAliases).map(expanded => ({ name, search: expanded }))));
      if (!activeQueries.length || !activeQueries[0] || !selectedSources.length || taskSpecs.length === 0 || invalidDanbooru) {
        processedRevision.current = searchRevision;
        if (invalidDanbooru) setValidationMessage("Danbooru only supports searches with 2 or fewer tags.");
        setLoading(false);
        navigationLock.current = false;
        return;
      }

      const cachedSession = sessionCache.current.get(identity);
      let session = cachedSession;
      if (!session) {
        session = {
          providers: taskSpecs.map(({ name, search }) => ({
            source: name, query: search, nextPage: 1, buffer: [],
            exhausted: false, failed: false, emptyPages: 0, skipRawPosts: 0, errors: [],
          })),
          seen: new Set<string>(),
          pages: new Map<number, VirtualPage>(),
          nextVirtualPage: 1,
          buildPromise: null,
        };
        setBounded(sessionCache.current, identity, session, MAX_CACHED_SEARCH_VIEWS);
      } else {
        setBounded(sessionCache.current, identity, session, MAX_CACHED_SEARCH_VIEWS);
      }
      // TBIB supports stable offset pagination. When it is the sole selected
      // source, seek directly to the API page containing the requested gallery
      // page instead of fetching every preceding virtual page. Reset the single
      // provider's transient buffer when seeking to an uncached page.
      if (session.providers.length === 1 && session.providers[0].source === "TBIB" && !session.pages.has(page)) {
        const provider = session.providers[0];
        const rawOffset = (page - 1) * VIRTUAL_PAGE_SIZE;
        provider.nextPage = Math.floor(rawOffset / TBIB_API_PAGE_SIZE) + 1;
        provider.buffer = [];
        provider.exhausted = false;
        provider.failed = false;
        provider.emptyPages = 0;
        provider.skipRawPosts = rawOffset % TBIB_API_PAGE_SIZE;
        provider.errors = [];
        session.seen.clear();
        session.nextVirtualPage = page;
      }

      const publishPage = (virtualPage: number, pageState: VirtualPage, final: boolean) => {
        if (final) session!.pages.set(virtualPage, pageState);
        if (!cancelled && virtualPage === page) {
          setPosts([...pageState.posts]);
          setErrors([...pageState.errors]);
          setPagination(pageState.pagination);
          setKnownPages([...session!.pages.keys()].sort((a, b) => a - b));
        }
      };

      const buildPage = async (virtualPage: number): Promise<VirtualPage> => {
        const existing = session!.pages.get(virtualPage);
        if (existing) return existing;
        const pageState: VirtualPage = {
          posts: [],
          errors: [],
          pagination: emptyPagination(virtualPage),
        };
        const sourceCounts = new Map<string, number>();
        let rotation = (virtualPage - 1) % Math.max(1, session!.providers.length);

        const drainBuffers = () => {
          let progressed = true;
          while (pageState.posts.length < VIRTUAL_PAGE_SIZE && progressed) {
            progressed = false;
            for (let offset = 0; offset < session!.providers.length && pageState.posts.length < VIRTUAL_PAGE_SIZE; offset++) {
              const index = (rotation + offset) % session!.providers.length;
              const provider = session!.providers[index];
              const post = provider.buffer.shift();
              if (!post) continue;
              pageState.posts.push(post);
              sourceCounts.set(provider.source, (sourceCounts.get(provider.source) ?? 0) + 1);
              // High-confidence, high-quality providers may contribute a second
              // result in this round; every available provider still gets a turn.
              if (providerContributionWeight(post, provider.query) === 2 && pageState.posts.length < VIRTUAL_PAGE_SIZE) {
                const bonus = provider.buffer.shift();
                if (bonus) {
                  pageState.posts.push(bonus);
                  sourceCounts.set(provider.source, (sourceCounts.get(provider.source) ?? 0) + 1);
                }
              }
              progressed = true;
            }
            rotation = (rotation + 1) % Math.max(1, session!.providers.length);
          }
        };

        while (pageState.posts.length < VIRTUAL_PAGE_SIZE) {
          drainBuffers();
          if (pageState.posts.length >= VIRTUAL_PAGE_SIZE) break;
          const providersToFetch = session!.providers.filter(provider =>
            !provider.failed && !provider.exhausted && provider.buffer.length === 0
          );
          if (providersToFetch.length === 0) break;

          const tasks = providersToFetch.map(async provider => {
            const providerPage = provider.nextPage++;
            try {
              const result = await searchBoorus(
                provider.source, provider.query, providerPage,
                settings.cacheSizeMb, settings.sourceOptions, settings.ratingPreference !== "general"
              );
              if (result.errors.length > 0) {
                provider.failed = true;
                provider.exhausted = true;
                provider.errors.push(...result.errors.map(error =>
                  error.startsWith(`${provider.source}:`) ? error : `${provider.source}: ${error}`
                ));
              } else {
                const blacklist = new Set(settings.blacklistedTags.map(tag => tag.toLowerCase()));
                let accepted = 0;
                let ratingFiltered = 0;
                let blacklistFiltered = 0;
                let duplicateFiltered = 0;
                for (const post of result.posts) {
                  if (provider.skipRawPosts > 0) {
                    provider.skipRawPosts--;
                    continue;
                  }
                  const providerConfig = booruConfigs.find(config => config.name === post.source);
                  if (providerConfig?.rating_map) {
                    const ratingOrder: Record<string, number> = { general: 0, safe: 0, sensitive: 1, questionable: 2, explicit: 3 };
                    const actual = ratingOrder[post.rating?.toLowerCase() ?? "unknown"];
                    if (actual == null || actual > ratingOrder[settings.ratingPreference]) { ratingFiltered++; continue; }
                  }
                  if (post.tags.some(tag => blacklist.has(tag.toLowerCase()))) {
                    blacklistFiltered++;
                    continue;
                  }
                  const key = postKey(post);
                  if (session!.seen.has(key)) {
                    duplicateFiltered++;
                    continue;
                  }
                  session!.seen.add(key);
                  provider.buffer.push(post);
                  accepted++;
                }
                if (import.meta.env.DEV) console.debug("[MIRU search diagnostics]", {
                  source: provider.source, page: providerPage, normalized: result.posts.length,
                  ratingFiltered, blacklistFiltered, duplicateFiltered, accepted,
                  hasMore: result.pagination.hasMore,
                });
                provider.emptyPages = accepted === 0 ? provider.emptyPages + 1 : 0;
                provider.exhausted = !result.pagination.hasMore || provider.emptyPages >= MAX_EMPTY_PROVIDER_PAGES;
                if (provider.emptyPages >= MAX_EMPTY_PROVIDER_PAGES && result.pagination.hasMore) {
                  provider.errors.push(`${provider.source}: stopped scanning after ${MAX_EMPTY_PROVIDER_PAGES} pages without new eligible results (filtered or duplicate results).`);
                }
              }
            } catch (error) {
              provider.failed = true;
              provider.exhausted = true;
              provider.errors.push(`${provider.source}: ${error instanceof Error ? error.message : String(error)}`);
            }
          });

          let cutoffTimer: number | undefined;
          let batchFinished = false;
          const batchPromise = Promise.all(tasks).then(() => { batchFinished = true; });
          const cutoff = new Promise<void>(resolve => { cutoffTimer = window.setTimeout(resolve, 900); });
          await Promise.race([batchPromise, cutoff]);
          if (cutoffTimer !== undefined) window.clearTimeout(cutoffTimer);
          drainBuffers();
          pageState.errors = session!.providers.flatMap(provider => provider.errors);
          const hasPotential = session!.providers.some(provider =>
            provider.buffer.length > 0 || (!provider.failed && !provider.exhausted)
          );
          const interimPagination: SearchPagination = {
            page: virtualPage,
            hasResults: pageState.posts.length > 0,
            hasMore: hasPotential,
            endReached: !hasPotential,
          };
          pageState.pagination = interimPagination;
          // Publish after the short grace period. Slow providers can still fill
          // the remaining slots below, without blocking interaction with the gallery.
          publishPage(virtualPage, pageState, false);
          if (!batchFinished && !cancelled && virtualPage === page) {
            processedRevision.current = searchRevision;
            setLoading(false);
            navigationLock.current = false;
          }
          await batchPromise;
          drainBuffers();
          pageState.errors = session!.providers.flatMap(provider => provider.errors);
          if (pageState.posts.length < VIRTUAL_PAGE_SIZE) {
            const more = session!.providers.some(provider =>
              provider.buffer.length > 0 || (!provider.failed && !provider.exhausted)
            );
            pageState.pagination = { page: virtualPage, hasResults: pageState.posts.length > 0, hasMore: more, endReached: !more };
          }
          publishPage(virtualPage, pageState, false);
        }

        const providersHaveMore = session!.providers.some(provider =>
          provider.buffer.length > 0 || (!provider.failed && !provider.exhausted)
        );
        const hasFailedProvider = session!.providers.some(provider => provider.failed);
        const reachedSafetyLimit = virtualPage >= MAX_SESSION_PAGES && providersHaveMore;
        const hasMore = providersHaveMore && !reachedSafetyLimit;
        pageState.errors = session!.providers.flatMap(provider => provider.errors);

        // A provider can report "more" on a full final page, then return an
        // empty next page. Do not expose that empty fetch as a virtual page.
        if (virtualPage > 1 && pageState.posts.length === 0 && !providersHaveMore) {
          const previous = session!.pages.get(virtualPage - 1);
          if (previous) {
            previous.errors = pageState.errors;
            previous.pagination = {
              page: virtualPage - 1,
              ...(!hasFailedProvider ? { totalPages: virtualPage - 1 } : {}),
              hasResults: previous.posts.length > 0,
              hasMore: false,
              endReached: true,
            };
            publishPage(virtualPage - 1, previous, true);
            return previous;
          }
        }

        if (import.meta.env.DEV) console.warn("[MIRU gallery composition]", { virtualPage, posts: pageState.posts.length, bySource: Object.fromEntries(sourceCounts), remainingBuffers: Object.fromEntries(session!.providers.map(provider => [provider.source, provider.buffer.length])), providers: session!.providers.map(provider => ({ source: provider.source, exhausted: provider.exhausted, failed: provider.failed, nextApiPage: provider.nextPage })) });
        pageState.pagination = {
          page: virtualPage,
          ...(!providersHaveMore && !hasFailedProvider ? { totalPages: virtualPage } : {}),
          hasResults: pageState.posts.length > 0,
          hasMore,
          endReached: !providersHaveMore || reachedSafetyLimit,
        };
        session!.nextVirtualPage = Math.max(session!.nextVirtualPage, virtualPage + 1);
        publishPage(virtualPage, pageState, true);
        return pageState;
      };

      const buildRequestedPage = async () => {
        while (session!.nextVirtualPage <= page && session!.nextVirtualPage <= MAX_SESSION_PAGES) {
          const nextPage = session!.nextVirtualPage;
          if (import.meta.env.DEV) console.warn("[MIRU pagination] building virtual page", { requested: page, next: nextPage, cached: [...session!.pages.keys()] });
          const previousNextPage = session!.nextVirtualPage;
          const built = await buildPage(nextPage);
          if (session!.nextVirtualPage === previousNextPage) break;
          if (import.meta.env.DEV) console.warn("[MIRU pagination] built virtual page", { built: nextPage, requested: page, hasMore: built.pagination.hasMore, nextVirtualPage: session!.nextVirtualPage, posts: built.posts.length });
          if (nextPage < page && !built.pagination.hasMore) break;
          if (cancelled) break;
        }
      };

      setLoading(true);
      setPosts([]);
      setErrors([]);
      onSearchStart();
      if (!showForYou && !showFollowing) {
        const normalised = submittedQuery.trim().toLowerCase();
        if (normalised && normalised !== lastCountedQuery.current) {
          lastCountedQuery.current = normalised;
          setSearchCounts(current => ({ ...current, [normalised]: (current[normalised] || 0) + 1 }));
          setRecentSearches(current => [normalised, ...current.filter(item => item !== normalised)].slice(0, 50));
        }
      }
      const previousBuild = session.buildPromise ?? Promise.resolve();
      const currentBuild = previousBuild.then(buildRequestedPage);
      session.buildPromise = currentBuild;
      try {
        await currentBuild;
      } finally {
        if (session.buildPromise === currentBuild) session.buildPromise = null;
      }
      if (cancelled) return;

      let visiblePage = session.pages.get(page);
      if (!visiblePage) {
        const lastPage = Math.max(1, session.nextVirtualPage - 1);
        visiblePage = session.pages.get(lastPage);
        if (visiblePage && page !== lastPage) setPage(lastPage);
      }
      if (visiblePage) {
        setPosts(visiblePage.posts);
        setErrors(visiblePage.errors);
        setPagination(visiblePage.pagination);
        setKnownPages([...session.pages.keys()].sort((a, b) => a - b));
      }
      processedRevision.current = searchRevision;
      setLoading(false);
      navigationLock.current = false;
      setBounded(viewCache.current, identity, {
        page: visiblePage?.pagination.page ?? page,
        posts: visiblePage?.posts ?? [],
        errors: visiblePage?.errors ?? [],
        pagination: visiblePage?.pagination ?? emptyPagination(page),
        knownPages: [...session.pages.keys()].sort((a, b) => a - b),
      }, MAX_CACHED_SEARCH_VIEWS);
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };

  }, [searchRevision, identity, submittedQuery, source, page, settings.sources, settings.ratingPreference, settings.nsfw, settings.blacklistedTags, settings.tagAliases, settings.cacheSizeMb, settings.sourceOptions, settings.warpEnabled, showForYou, showFollowing, followedArtists.join("\\u0000"), activeQueries.join("\\u0000"), selectedSources.join("\\u0000"), warpInitialised, warpConnected, onSearchStart]);


  return { query, setQuery, source, setSource, selectSource, availableSources, booruConfigs, posts, setPosts, errors, loading, page, setPage, pagination, knownPages, navigateToPage,
    showForYou, setShowForYou, showFollowing, setShowFollowing, openForYou, openFollowing, resetSearch, recentSearches, removeRecentSearch, recommendationQueries, submitSearch, validationMessage, restoreSession };
}
