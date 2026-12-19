import { useMemo } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";
import type { Settings } from "../types/settings";

export function useGalleryPosts({posts,favouritePosts,favourites,showFavourites,showForYou,settings}:{posts:BooruPost[];favouritePosts:BooruPost[];favourites:string[];showFavourites:boolean;showForYou:boolean;settings:Settings}) {
  return useMemo(() => {
    const blacklist = new Set(settings.blacklistedTags.map(tag => tag.toLowerCase()));
    const filtered = (showFavourites ? favouritePosts : posts).filter(post => !post.tags.some(tag => blacklist.has(tag.toLowerCase())));
    return showForYou ? filtered.filter(post => !favourites.includes(postKey(post))) : filtered;
  }, [posts,favouritePosts,favourites,showFavourites,showForYou,settings.blacklistedTags]);
}
