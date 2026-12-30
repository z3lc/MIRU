import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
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
    return initial;
  });
  const collectionsRef = useRef(collections);

  // Keep the in-memory state and durable library entry in lockstep. The effect
  // below remains as a safety net, but collection actions must save immediately.
  function updateCollections(updater: (current: FavouriteCollection[]) => FavouriteCollection[]) {
    const next = updater(collectionsRef.current);
    collectionsRef.current = next;
    try {
      const serialized = JSON.stringify(next);
      localStorage.setItem("miru-favourite-collections", serialized);
      window.dispatchEvent(new Event("miru-server-local-change"));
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
    if (!clean || !incoming.length) {
      return;
    }
    const existing = collectionsRef.current.find(item => item.name.toLowerCase() === clean.toLowerCase());
    if (existing) { addPostsToCollection(incoming, existing.id); return; }
    updateCollections(current => [...current, { id: crypto.randomUUID(), name: clean, posts: incoming }]);
  }
  function createCollection(post: BooruPost, name: string) { createCollectionWithPosts([post], name); }
  function ensureSystemCollections(favourites: BooruPost[], saved: BooruPost[]) {
    const nextFavourites = unique(favourites);
    const nextSaved = unique(saved);
    const samePosts = (left: BooruPost[] = [], right: BooruPost[]) => left.length === right.length && left.every((post, index) => postKey(post) === postKey(right[index]));
    const currentFavourites = collectionsRef.current.find(item => item.id === FAVOURITES_ID);
    const currentSaved = collectionsRef.current.find(item => item.id === SAVED_ID);
    if (samePosts(currentFavourites?.posts, nextFavourites) && samePosts(currentSaved?.posts, nextSaved)) return;
    updateCollections(current => {
      const next = current.filter(item => item.id !== FAVOURITES_ID && item.id !== SAVED_ID);
      next.unshift({ id: FAVOURITES_ID, name: "Favourites", system: "favourites", posts: nextFavourites });
      next.splice(1, 0, { id: SAVED_ID, name: "Saved", system: "saved", posts: nextSaved });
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
  async function exportLibrary() {
    const path = await save({
      title: "Export MIRU backup",
      defaultPath: "miru-library-backup.json",
      filters: [{ name: "MIRU backup", extensions: ["json"] }],
    });
    if (!path) return false;
    const storage = Object.fromEntries(Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).filter((key): key is string => Boolean(key?.startsWith("miru-"))).map(key => [key, localStorage.getItem(key) ?? ""]));
    const payload = { version: 2, exportedAt: new Date().toISOString(), savedSearches, favouriteTags, collections, storage };
    await invoke("write_backup_file", { path, contents: JSON.stringify(payload, null, 2) });
    return true;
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
