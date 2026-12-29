import { useState } from "react";
import type { BooruPost } from "../booru";
import { postKey } from "../lib/media";

export type ContextMenuState = { post: BooruPost; x: number; y: number; origin?: "viewer"; collectionId?: string };

export function useGalleryController(visiblePosts: BooruPost[], setPosts: (updater: (posts: BooruPost[]) => BooruPost[]) => void, selected: BooruPost | null, setSelected: (post: BooruPost | null) => void) {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  function openContextMenu(event: React.MouseEvent, post: BooruPost, collectionId?: string) {
    event.preventDefault();
    openContextMenuAt(event.clientX, event.clientY, post, collectionId);
  }
  function openContextMenuAt(x: number, y: number, post: BooruPost, collectionId?: string) {
    setContextMenu({ post, x: Math.max(8, Math.min(x, window.innerWidth - 234)), y: Math.max(8, Math.min(y, window.innerHeight - 320)), collectionId });
  }
  function hidePost(post: BooruPost) {
    setPosts(current => current.filter(item => postKey(item) !== postKey(post)));
    if (selected && postKey(selected) === postKey(post)) setSelected(null);
    setContextMenu(null);
  }
  function closeViewer() { setSelected(null); }
  function moveViewer(direction: number) {
    if (!selected) return;
    const index = visiblePosts.findIndex(post => postKey(post) === postKey(selected));
    const next = index + direction;
    if (next >= 0 && next < visiblePosts.length) setSelected(visiblePosts[next]);
  }
  return { selected, setSelected, contextMenu, setContextMenu, openContextMenu, openContextMenuAt, hidePost, closeViewer, moveViewer };
}
