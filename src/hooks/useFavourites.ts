import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";

type FavouriteRecord = { post: BooruPost; offlineAvailable: boolean; mimeType: string };

function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch { return fallback; }
}

export function useFavourites() {
  const legacyPosts = useRef<BooruPost[]>(Array.from(new Map(
    readStored<BooruPost[]>("miru-favourite-posts", [])
      .filter(post => post && typeof post.source === "string" && (typeof post.id === "string" || typeof post.id === "number"))
      .map(post => [postKey(post), post]),
  ).values()));
  const [favouritePosts, setFavouritePosts] = useState<BooruPost[]>(legacyPosts.current);
  const [favourites, setFavourites] = useState<string[]>(() => Array.from(new Set(
    readStored<string[]>("miru-favourites", []).filter(item => typeof item === "string"),
  )));
  const [offlineFavourites, setOfflineFavourites] = useState<string[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const favouritesRef = useRef(favourites);
  const attemptedSync = useRef(new Set<string>());
  const removedDuringSync = useRef(new Set<string>());
  const syncing = useRef(false);
  favouritesRef.current = favourites;

  // Older MIRU versions stored complete favourite posts separately. Treat
  // those records as explicit favourites during migration, then let the
  // existing ID index and server sync carry them forward without duplicates.
  useEffect(() => {
    const legacyKeys = legacyPosts.current.map(postKey);
    if (legacyKeys.length) setFavourites(current => Array.from(new Set([...current, ...legacyKeys])));
  }, []);

  useEffect(() => {
    try { localStorage.setItem("miru-favourites", JSON.stringify(favourites)); window.dispatchEvent(new Event("miru-server-local-change")); }
    catch (error) { console.warn("MIRU could not save favourite IDs:", error); }
  }, [favourites]);

  useEffect(() => {
    const onRemote = (event: Event) => {
      const key = (event as CustomEvent<{key:string}>).detail?.key;
      if (key === "miru-favourites") {
        try { const value: unknown = JSON.parse(localStorage.getItem("miru-favourites") || "[]"); setFavourites(Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []); }
        catch { setFavourites([]); }
      }
      if (key === "miru-favourite-posts") {
        try { const value: unknown = JSON.parse(localStorage.getItem("miru-favourite-posts") || "[]"); if (Array.isArray(value)) setFavouritePosts(value as BooruPost[]); }
        catch { /* Ignore malformed remote favourites. */ }
      }
    };
    window.addEventListener("miru-server-storage", onRemote);
    return () => window.removeEventListener("miru-server-storage", onRemote);
  }, []);

  useEffect(() => {
    try { localStorage.setItem("miru-favourite-posts", JSON.stringify(favouritePosts)); window.dispatchEvent(new Event("miru-server-local-change")); }
    catch (error) { console.warn("MIRU could not persist favourite metadata:", error); }
  }, [favouritePosts]);

  useEffect(() => {
    let active = true;
    invoke<FavouriteRecord[]>("favourite_list").then(records => {
      if (!active) return;
      const stored = new Map(records.map(record => [postKey(record.post), record.post]));
      const merged = new Map<string, BooruPost>();
      for (const post of legacyPosts.current) merged.set(postKey(post), post);
      const activeKeys = new Set(favouritesRef.current);
      for (const [key, post] of stored) if (activeKeys.has(key)) merged.set(key, post);
      setFavouritePosts(current => {
        const order = current.map(post => postKey(post));
        const orderedKeys = new Set(order);
        const ordered = order.map(key => merged.get(key)).filter((post): post is BooruPost => Boolean(post));
        for (const [key, post] of merged) if (!orderedKeys.has(key)) ordered.push(post);
        return ordered;
      });
      setOfflineFavourites(records.filter(record => record.offlineAvailable).map(record => postKey(record.post)));
      // The encrypted vault also stores collection-only media. Only the explicit favourite index belongs in Favourites.
      setStorageReady(true);
    }).catch(error => {
      console.warn("MIRU could not open encrypted favourites:", error);
      if (active) setStorageReady(true);
    });
  }, []);

  useEffect(() => {
    if (!storageReady || syncing.current) return;
    // Build indexes once per sync pass instead of scanning both arrays for every post.
    const favouriteKeys = new Set(favourites);
    const offlineKeys = new Set(offlineFavourites);
    const missing = favouritePosts.filter(post => {
      const key = postKey(post);
      return favouriteKeys.has(key) && !offlineKeys.has(key) && !attemptedSync.current.has(key);
    });
    if (!missing.length) return;

    syncing.current = true;
    void (async () => {
      // Do not burn through the one-shot sync attempts while the saved
      // WireGuard configuration is still restoring its userspace tunnel.
      // A disabled tunnel is fine: MIRU's normal direct/WARP routing applies.
      let network = await invoke<{ enabled: boolean; connected: boolean }>("wireguard_status");
      if (network.enabled && !network.connected) {
        console.info("MIRU favourites: waiting for the WireGuard tunnel before syncing offline images...");
      }
      while (network.enabled && !network.connected) {
        await new Promise(resolve => window.setTimeout(resolve, 1000));
        network = await invoke<{ enabled: boolean; connected: boolean }>("wireguard_status");
      }
      for (const post of missing) {
        const key = postKey(post);
        if (!favouritesRef.current.includes(key)) continue;
        attemptedSync.current.add(key);
        try {
          await invoke<FavouriteRecord>("favourite_store", { post });
        } catch (error) {
          console.warn(`MIRU could not create an offline copy of ${key}:`, error);
        }
        if (!favouritesRef.current.includes(key) || removedDuringSync.current.has(key)) {
          try { await invoke("favourite_remove", { key }); }
          catch (error) { console.warn(`MIRU could not remove ${key} from offline storage:`, error); }
        }
      }

      try {
        const records = await invoke<FavouriteRecord[]>("favourite_list");
        const stored = new Map(records.map(record => [postKey(record.post), record.post]));
        setOfflineFavourites(records.filter(record => record.offlineAvailable).map(record => postKey(record.post)));
        setFavouritePosts(current => current.map(post => stored.get(postKey(post)) ?? post));
        const legacyKeys = legacyPosts.current.map(postKey);
        if (legacyKeys.every(key => stored.has(key))) {

          legacyPosts.current = [];
        }
      } catch (error) {
        console.warn("MIRU could not refresh encrypted favourites:", error);
      }
    })().catch(error => {
      console.warn("MIRU could not check network readiness before favourite sync:", error);
    }).finally(() => {
      syncing.current = false;
    });

  }, [storageReady, favouritePosts, favourites, offlineFavourites]);

  function toggleFavourite(post: BooruPost) {
    const key = postKey(post);
    const alreadySaved = favouritesRef.current.includes(key);
    if (alreadySaved) {
      setFavourites(current => current.filter(item => item !== key));
      setFavouritePosts(current => current.filter(item => postKey(item) !== key));
      const collections = readStored<{ posts: BooruPost[] }[]>("miru-favourite-collections", []);
      const stillInCollection = collections.some(collection => collection.posts?.some(post => postKey(post) === key));
      if (!stillInCollection) setOfflineFavourites(current => current.filter(item => item !== key));
      attemptedSync.current.delete(key);
      removedDuringSync.current.add(key);
      if (!stillInCollection) void invoke("favourite_remove", { key }).catch(error => {
        console.warn(`MIRU could not remove encrypted favourite ${key}:`, error);
      });
    } else {
      removedDuringSync.current.delete(key);
      attemptedSync.current.delete(key);
      setFavourites(current => [...current, key]);
      setFavouritePosts(current => [post, ...current.filter(item => postKey(item) !== key)]);
    }
  }

  const ensureOffline = async (post: BooruPost) => {
    const key = postKey(post);
    if (offlineFavourites.includes(key)) return;
    try {
      await invoke<FavouriteRecord>("favourite_store", { post });
      setOfflineFavourites(current => current.includes(key) ? current : [...current, key]);
    } catch (error) { console.warn(`MIRU could not encrypt collection image ${key}:`, error); }
  };

  return { favourites, favouritePosts, offlineFavourites, storageReady, toggleFavourite, ensureOffline };
}
