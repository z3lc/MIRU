import { useEffect, useRef, useState } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";

export type SavedSearch = { id: string; name: string; query: string; source: string };
export type FavouriteCollection = { id: string; name: string; posts: BooruPost[]; system?: "favourites" | "saved" };
const FAVOURITES_ID = "miru-system-favourites";
const SAVED_ID = "miru-system-saved";
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
function unique(posts: BooruPost[]) {
  return Array.from(new Map(posts.map(post => [postKey(post), post])).values());
}

export function useLibraryTools() {
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>(() => read("miru-saved-searches", []));
  const [favouriteTags, setFavouriteTags] = useState<string[]>(() => read("miru-favourite-tags", []));
  const [collections, setCollections] = useState<FavouriteCollection[]>(() => {
    const initial = read<FavouriteCollection[]>("miru-favourite-collections", []);
    console.info("[MIRU collections] initialise", { origin: window.location.origin, count: initial.length, names: initial.map(item => item.name) });
    return initial;
  });
  const collectionsRef = useRef(collections);

  // Keep the in-memory state and durable library entry in lockstep. The effect
  // below remains as a safety net, but collection actions must save immediately.
  function updateCollections(updater: (current: FavouriteCollection[]) => FavouriteCollection[]) {
    const previous = collectionsRef.current;
    const next = updater(previous);
    collectionsRef.current = next;
    console.info("[MIRU collection debug] state update", {
      origin: window.location.origin,
      before: previous.map(item => item.name),
      after: next.map(item => item.name),
      count: next.length,
    });
    try {
      const serialized = JSON.stringify(next);
      const beforeWrite = localStorage.getItem("miru-favourite-collections");
      console.info("[MIRU collection debug] before localStorage write", {
        origin: window.location.origin,
        keyExists: beforeWrite !== null,
        previousStoredLength: beforeWrite?.length ?? null,
        newLength: serialized.length,
        storageKeys: localStorage.length,
      });
      localStorage.setItem("miru-favourite-collections", serialized);
      const persisted = localStorage.getItem("miru-favourite-collections");
      console.info("[MIRU collection debug] after localStorage write", {
        origin: window.location.origin,
        verified: persisted === serialized,
        storedLength: persisted?.length ?? null,
        storedPreview: persisted?.slice(0, 500) ?? null,
      });
      window.dispatchEvent(new Event("miru-server-local-change"));
      console.info("[MIRU collection debug] sync event dispatched");
    } catch (error) {
      console.error("[MIRU collection debug] localStorage write threw", {
        origin: window.location.origin,
        error,
        name: error instanceof Error ? error.name : typeof error,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    setCollections(next);
  }

  useEffect(() => {
    for (const [key, value] of [["miru-saved-searches", savedSearches], ["miru-favourite-tags", favouriteTags], ["miru-favourite-collections", collections]] as const) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { console.warn("MIRU could not save library data:", error); }
    }
    window.dispatchEvent(new Event("miru-server-local-change"));
  }, [savedSearches, favouriteTags, collections]);

  useEffect(() => {
    const sync = (event: Event) => {
      const key = (event as CustomEvent<{ key?: string }>).detail?.key;
      if (key === "miru-saved-searches") setSavedSearches(read("miru-saved-searches", []));
      if (key === "miru-favourite-tags") setFavouriteTags(read("miru-favourite-tags", []));
      if (key === "miru-favourite-collections") {
        const next = read<FavouriteCollection[]>("miru-favourite-collections", []);
        console.info("[MIRU collection debug] storage sync received", {
          origin: window.location.origin,
          count: next.length,
          names: next.map(item => item.name),
        });
        collectionsRef.current = next;
        setCollections(next);
      }
    };
    window.addEventListener("miru-server-storage", sync);
    return () => window.removeEventListener("miru-server-storage", sync);
  }, []);

  function saveSearch(query: string, source: string, name?: string) {
    const clean = query.trim();
    if (!clean) return;
    setSavedSearches(current => current.some(item => item.query === clean && item.source === source)
      ? current : [{ id: crypto.randomUUID(), name: name?.trim() || clean.slice(0, 36), query: clean, source }, ...current]);
  }
  function removeSearch(id: string) { setSavedSearches(current => current.filter(item => item.id !== id)); }
  function addTag(raw: string) {
    const tag = raw.trim();
    if (tag && !favouriteTags.some(item => item.toLowerCase() === tag.toLowerCase())) setFavouriteTags(current => [...current, tag]);
  }
  function removeTag(tag: string) { setFavouriteTags(current => current.filter(item => item !== tag)); }
  function addPostsToCollection(posts: BooruPost[], collectionId: string) {
    const collection = collections.find(item => item.id === collectionId || item.name.toLowerCase() === collectionId.toLowerCase());
    if (!collection || collection.system) return;
    const incoming = unique(posts);
    if (!incoming.length) return;
    updateCollections(current => current.map(item => item.id === collection.id
      ? { ...item, posts: [...incoming, ...item.posts.filter(saved => !incoming.some(post => postKey(post) === postKey(saved)))] } : item));
  }
  function addToCollection(post: BooruPost, collectionId: string) { addPostsToCollection([post], collectionId); }
  function createCollectionWithPosts(posts: BooruPost[], name: string) {
    const clean = name.trim();
    const incoming = unique(posts);
    console.info("[MIRU collections] create requested", { origin: window.location.origin, name: clean, posts: incoming.length, currentCount: collectionsRef.current.length });
    if (!clean || !incoming.length) {
      console.warn("[MIRU collections] create aborted: missing name or posts", { name: clean, posts: incoming.length });
      return;
    }
    const existing = collectionsRef.current.find(item => item.name.toLowerCase() === clean.toLowerCase());
    if (existing) { addPostsToCollection(incoming, existing.id); return; }
    updateCollections(current => [...current, { id: crypto.randomUUID(), name: clean, posts: incoming }]);
  }
  function createCollection(post: BooruPost, name: string) { createCollectionWithPosts([post], name); }
  function ensureSystemCollections(favourites: BooruPost[], saved: BooruPost[]) {
    updateCollections(current => {
      const next = current.filter(item => item.id !== FAVOURITES_ID && item.id !== SAVED_ID);
      next.unshift({ id: FAVOURITES_ID, name: "Favourites", system: "favourites", posts: unique(favourites) });
      next.splice(1, 0, { id: SAVED_ID, name: "Saved", system: "saved", posts: unique(saved) });
      return next;
    });
  }
  function removeFromCollection(collectionId: string, post: BooruPost) {
    updateCollections(current => current.map(item => item.id === collectionId
      ? { ...item, posts: item.posts.filter(saved => postKey(saved) !== postKey(post)) } : item));
  }
  function removeCollection(id: string) {
    if (id === FAVOURITES_ID || id === SAVED_ID) return;
    updateCollections(current => current.filter(item => item.id !== id));
  }
  function exportLibrary() {
    const storage = Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter((key): key is string => Boolean(key?.startsWith("miru-"))).map(key => [key, localStorage.getItem(key) ?? ""]));
    const payload = { version: 2, exportedAt: new Date().toISOString(), savedSearches, favouriteTags, collections, storage };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "miru-library-backup.json"; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importLibrary(file: File) {
    const parsed = JSON.parse(await file.text()) as Partial<{ version: number; savedSearches: SavedSearch[]; favouriteTags: string[]; collections: FavouriteCollection[]; storage: Record<string, string> }>;
    if (parsed.version !== 1 && parsed.version !== 2) throw new Error("Unsupported MIRU backup version.");
    if (parsed.version === 2 && parsed.storage) {
      if (!window.confirm("Restore the full MIRU backup? This replaces local settings, searches and library data with the backup.")) return;
      for (const [key, value] of Object.entries(parsed.storage)) if (key.startsWith("miru-") && typeof value === "string") localStorage.setItem(key, value);
      window.location.reload(); return;
    }
    if (Array.isArray(parsed.savedSearches)) setSavedSearches(current => [...parsed.savedSearches!, ...current.filter(item => !parsed.savedSearches!.some(incoming => incoming.query === item.query && incoming.source === item.source))]);
    if (Array.isArray(parsed.favouriteTags)) setFavouriteTags(current => Array.from(new Set([...current, ...parsed.favouriteTags!])));
    if (Array.isArray(parsed.collections)) updateCollections(current => [...current, ...parsed.collections!.filter(incoming => !current.some(item => item.name.toLowerCase() === incoming.name.toLowerCase()))]);
  }
  return { savedSearches, favouriteTags, collections, saveSearch, removeSearch, addTag, removeTag, addToCollection, addPostsToCollection, createCollection, createCollectionWithPosts, ensureSystemCollections, removeFromCollection, removeCollection, exportLibrary, importLibrary };
}
