import { useEffect, useMemo, useState } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";
import { logDuplicatePostKeys } from "../lib/duplicatePostDiagnostics";
import type { Settings } from "../types/settings";

export type GallerySortMode = "newest" | "quality-high" | "quality-low" | "oldest";

function dateValue(post: BooruPost): number | null {
  if (post.createdAt === undefined || post.createdAt === null || post.createdAt === "") return null;
  const value = typeof post.createdAt === "number"
    ? (post.createdAt < 1e12 ? post.createdAt * 1000 : post.createdAt)
    : Date.parse(post.createdAt);
  return Number.isFinite(value) ? value : null;
}

function pixelCount(post: BooruPost): number | null {
  return post.width > 0 && post.height > 0 ? post.width * post.height : null;
}

export function useGalleryPosts({posts,favouritePosts,favourites,showFavourites,showForYou,settings}:{posts:BooruPost[];favouritePosts:BooruPost[];favourites:string[];showFavourites:boolean;showForYou:boolean;settings:Settings}) {
  const [sortMode, setSortMode] = useState<GallerySortMode>("newest");
  const filteredPosts = useMemo(() => {
    const blacklist = new Set(settings.blacklistedTags.map(tag => tag.toLowerCase()));
    const filtered = (showFavourites ? favouritePosts : posts).filter(post => !post.tags.some(tag => blacklist.has(tag.toLowerCase())));
    return showForYou ? filtered.filter(post => !favourites.includes(postKey(post))) : filtered;
  }, [posts,favouritePosts,favourites,showFavourites,showForYou,settings.blacklistedTags]);

  const galleryPosts = useMemo(() => filteredPosts
    .map((post, index) => ({ post, index, date: dateValue(post), pixels: pixelCount(post) }))
    .sort((a, b) => {
      if (sortMode === "newest" || sortMode === "oldest") {
        if (a.date === null) return b.date === null ? a.index - b.index : 1;
        if (b.date === null) return -1;
        const delta = sortMode === "newest" ? b.date - a.date : a.date - b.date;
        return delta || a.index - b.index;
      }
      if (a.pixels === null) return b.pixels === null ? a.index - b.index : 1;
      if (b.pixels === null) return -1;
      const pixelDelta = sortMode === "quality-high" ? b.pixels - a.pixels : a.pixels - b.pixels;
      if (pixelDelta) return pixelDelta;
      if (a.post.fileSize !== undefined && b.post.fileSize !== undefined && a.post.fileSize !== b.post.fileSize) {
        return sortMode === "quality-high" ? b.post.fileSize - a.post.fileSize : a.post.fileSize - b.post.fileSize;
      }
      return a.index - b.index;
    })
    .map(entry => entry.post), [filteredPosts, sortMode]);

  useEffect(() => {
    logDuplicatePostKeys(showFavourites ? "favourite-source-posts" : "search-source-posts", showFavourites ? favouritePosts : posts, { showFavourites });
    logDuplicatePostKeys("gallery-filtered-posts", galleryPosts, { showFavourites, showForYou, sortMode });
  }, [posts, favouritePosts, showFavourites, showForYou, galleryPosts, sortMode]);

  return { galleryPosts, sortMode, setSortMode };
}
