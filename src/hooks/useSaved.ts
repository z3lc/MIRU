import { useEffect, useState } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";

function readSaved(): BooruPost[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem("miru-saved-posts") || "[]");
    return Array.isArray(value) ? value as BooruPost[] : [];
  } catch {
    return [];
  }
}

export function useSaved() {
  const [savedPosts, setSavedPosts] = useState<BooruPost[]>(readSaved);
  const saved = savedPosts.map(postKey);

  useEffect(() => {
    localStorage.setItem("miru-saved-posts", JSON.stringify(savedPosts));
    window.dispatchEvent(new Event("miru-server-local-change"));
  }, [savedPosts]);

  useEffect(() => {
    const onRemote = (event: Event) => {
      if ((event as CustomEvent<{key:string}>).detail?.key === "miru-saved-posts") setSavedPosts(readSaved());
    };
    window.addEventListener("miru-server-storage", onRemote);
    return () => window.removeEventListener("miru-server-storage", onRemote);
  }, []);

  function toggleSaved(post: BooruPost) {
    const key = postKey(post);
    setSavedPosts(current => current.some(item => postKey(item) === key)
      ? current.filter(item => postKey(item) !== key)
      : [post, ...current]);
  }

  function markSaved(post: BooruPost) {
    setSavedPosts(current => current.some(item => postKey(item) === postKey(post))
      ? current
      : [post, ...current]);
  }

  return { saved, savedPosts, toggleSaved, markSaved };
}
