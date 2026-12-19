import { useEffect, useState } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";

function readStored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; }
  catch { return fallback; }
}

export function useFavourites() {
  const [favouritePosts, setFavouritePosts] = useState<BooruPost[]>(() => readStored("miru-favourite-posts", []));
  const [favourites, setFavourites] = useState<string[]>(() => readStored("miru-favourites", []));

  useEffect(() => localStorage.setItem("miru-favourites", JSON.stringify(favourites)), [favourites]);
  useEffect(() => localStorage.setItem("miru-favourite-posts", JSON.stringify(favouritePosts)), [favouritePosts]);

  function toggleFavourite(post: BooruPost) {
    const key = postKey(post);
    const alreadySaved = favourites.includes(key);
    setFavourites(current => alreadySaved ? current.filter(item => item !== key) : [...current, key]);
    setFavouritePosts(current => alreadySaved
      ? current.filter(item => postKey(item) !== key)
      : [post, ...current.filter(item => postKey(item) !== key)]);
  }

  return { favourites, favouritePosts, toggleFavourite };
}
