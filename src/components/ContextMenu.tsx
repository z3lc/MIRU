import { useEffect, useState } from "react";
import type { BooruPost } from "../booru";
import type { FavouriteCollection } from "../hooks/useLibraryTools";
import { invoke } from "@tauri-apps/api/core";
import { displayMediaUrl, imageReferrerPolicy, postKey } from "../lib/media";

type ContextMenuState = { post: BooruPost; x: number; y: number; origin?: "viewer"; collectionId?: string };
type Props = {
  contextMenu: ContextMenuState | null; setContextMenu: (value: ContextMenuState | null) => void;
  saveImage: (post: BooruPost) => Promise<void>; addToPhotoPrism: (post: BooruPost) => Promise<void>;
  saveSelectedToFile: (posts: BooruPost[]) => Promise<void>; addSelectedToPhotoPrism: (posts: BooruPost[]) => Promise<void>;
  scrapePageToZip: (posts: BooruPost[]) => Promise<void>;
  selectedPosts: BooruPost[]; pagePosts: BooruPost[];
  toggleFavourite: (post: BooruPost) => void; favourites: string[]; saved: string[]; toggleSaved: (post: BooruPost) => void;
  hidePost: (post: BooruPost) => void; removeFromCollection: (collectionId: string, post: BooruPost) => void; isFollowingArtist: (artist: string) => boolean;
  toggleFollowArtist: (post: BooruPost) => void; collections: FavouriteCollection[]; addToCollection: (post: BooruPost, id: string) => void; addPostsToCollection: (posts: BooruPost[], id: string) => void; createCollection: (post: BooruPost, name: string) => void; createPostsCollection: (posts: BooruPost[], name: string) => void;
};

export function ContextMenu(props: Props) {
  const { contextMenu, setContextMenu } = props;
  const [confirmAction, setConfirmAction] = useState<"zip" | "photoprism" | null>(null);
  const [showCollectionInput, setShowCollectionInput] = useState(false);
  const [showExistingCollections, setShowExistingCollections] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  useEffect(() => { setConfirmAction(null); setShowCollectionInput(false); setShowExistingCollections(false); setCollectionName(""); }, [contextMenu?.post.id, contextMenu?.post.source]);
  if (!contextMenu) return null;
  const post = contextMenu.post;
  const selected = props.selectedPosts;
  const hasSelection = selected.length > 0 && selected.some(item => postKey(item) === postKey(post));
  const close = () => { setContextMenu(null); setConfirmAction(null); };
  const run = (action: () => Promise<void>) => { void action().catch(error => console.error("MIRU bulk action failed:", error)); close(); };
  const pageItems = props.pagePosts.filter(item => item.source !== "Wallpaper Engine" || item.downloadUrl);
  return <div className="context-backdrop" onClick={close} onContextMenu={event => { event.preventDefault(); close(); }}>
    <div className="context-menu" style={{ left: Math.max(12, Math.min(contextMenu.x, window.innerWidth - 296)), top: Math.max(12, Math.min(contextMenu.y, window.innerHeight - 360)) }} onClick={event => event.stopPropagation()}>
      <div className="context-preview">
        <img src={displayMediaUrl(post.previewUrl || post.imageUrl, post.source)} referrerPolicy={imageReferrerPolicy(displayMediaUrl(post.previewUrl || post.imageUrl, post.source))} alt="" />
        <div><strong>{post.source}</strong><small>Post #{post.id}{hasSelection ? ` · ${selected.length} selected` : ""}</small></div>
      </div>
      <div className="context-divider" />
      {hasSelection && <>
        <button type="button" onClick={() => run(() => props.saveSelectedToFile(selected))}><span className="miru-symbol">download</span>Save Selected to File<small>{selected.length}</small></button>
        <button type="button" disabled={selected.every(item => item.source === "Wallpaper Engine")} onClick={() => run(() => props.addSelectedToPhotoPrism(selected.filter(item => item.source !== "Wallpaper Engine")))}><span className="miru-symbol">cloud_upload</span>Save Selected to PhotoPrism<small>{selected.filter(item => item.source !== "Wallpaper Engine").length}</small></button>
        <div className="context-divider" />
      </>}
      {post.source !== "Wallpaper Engine" && post.artist && post.artist !== "unknown" && <button type="button" onClick={() => { props.toggleFollowArtist(post); close(); }}><span className="miru-symbol">person</span>{props.isFollowingArtist(post.artist) ? "Unfollow artist" : "Follow artist"}</button>}
      <button type="button" onClick={() => { props.toggleSaved(post); close(); }}><span className="miru-symbol">check</span>{props.saved.includes(postKey(post)) ? "Remove saved status" : "Mark as Saved"}</button>
      <button type="button" onClick={() => run(() => props.saveImage(post))}><span className="miru-symbol">download</span>{post.source === "Wallpaper Engine" ? "Download video" : "Save image"}</button>
      {post.source !== "Wallpaper Engine" && <button type="button" onClick={() => run(() => props.addToPhotoPrism(post))}><span className="miru-symbol">cloud_upload</span>Add to PhotoPrism<small>Upload original</small></button>}
      <button type="button" onClick={() => { props.toggleFavourite(post); close(); }}><span className="miru-symbol">favorite</span>{props.favourites.includes(postKey(post)) ? "Remove favourite" : "Add to favourites"}</button>
      <button type="button" onClick={() => setShowExistingCollections(value => !value)}><span className="miru-symbol">collections_bookmark</span>{showExistingCollections ? "Hide collections" : hasSelection ? `Add ${selected.length} selected to collection` : "Add to existing collection"}</button>
      {showExistingCollections && <div className="context-collection-options">{props.collections.filter(collection => !collection.system).map(collection => <button type="button" key={collection.id} onClick={() => { props.addPostsToCollection(hasSelection ? selected : [post], collection.id); close(); }}>{collection.name}<small>{collection.posts.length}</small></button>)}</div>}
      <button type="button" onClick={() => setShowCollectionInput(value => !value)}><span className="miru-symbol">add_box</span>{showCollectionInput ? "Cancel new collection" : hasSelection ? `Add ${selected.length} selected to new collection` : "Add to new collection"}</button>
      {showCollectionInput && <form className="context-collection-form" onSubmit={event => { event.preventDefault(); const posts = hasSelection ? selected : [post]; console.info("[MIRU collection debug] form submitted", { name: collectionName, trimmedName: collectionName.trim(), hasSelection, selectedCount: selected.length, post: { source: post.source, id: post.id }, postsCount: posts.length, origin: window.location.origin }); if (collectionName.trim()) { console.info("[MIRU collection debug] calling createPostsCollection"); props.createPostsCollection(posts, collectionName); } else { console.warn("[MIRU collection debug] submit ignored: empty name"); } close(); }}><input autoFocus value={collectionName} onChange={event => setCollectionName(event.target.value)} placeholder="Collection name" /><button type="submit" disabled={!collectionName.trim()}>Create</button></form>}
      <button type="button" onClick={() => { window.open(post.imageUrl, "_blank", "noopener,noreferrer"); close(); }}><span className="miru-symbol">open_in_new</span>{post.source === "Wallpaper Engine" ? "Open thumbnail" : "Open full image"}</button>
      <button type="button" onClick={() => { if (contextMenu.origin === "viewer") void invoke("plugin:shell|open", { path: post.postUrl, with: null }); else window.open(post.postUrl, "_blank", "noopener,noreferrer"); close(); }}><span className="miru-symbol">description</span>View original post</button>
      <button type="button" onClick={() => { void navigator.clipboard.writeText(post.imageUrl); close(); }}><span className="miru-symbol">content_copy</span>Copy image URL</button>
      <div className="context-divider" />
      <div className="context-bulk-danger-zone">
        <small>PAGE TOOLS · {pageItems.length} POSTS</small>
        <button type="button" className="context-page-action" onClick={() => {
          if (confirmAction !== "zip") { setConfirmAction("zip"); return; }
          run(() => props.scrapePageToZip(pageItems));
        }}><span className="miru-symbol">folder_zip</span>{confirmAction === "zip" ? "Are you sure? Click again" : "Scrape Entire Page to .zip"}</button>
        <button type="button" className="context-page-action" onClick={() => {
          if (confirmAction !== "photoprism") { setConfirmAction("photoprism"); return; }
          run(() => props.addSelectedToPhotoPrism(pageItems.filter(item => item.source !== "Wallpaper Engine")));
        }} disabled={!pageItems.some(item => item.source !== "Wallpaper Engine")}><span className="miru-symbol">cloud_upload</span>{confirmAction === "photoprism" ? "Are you sure? Click again" : "Scrape Entire Page to PhotoPrism"}</button>
      </div>
      <div className="context-divider" />
      {contextMenu.collectionId && <button type="button" className="context-danger context-remove-collection" onClick={() => { props.removeFromCollection(contextMenu.collectionId!, post); close(); }}><span className="miru-symbol">remove</span>Remove from this collection</button>}
      <button type="button" className="context-danger" onClick={() => props.hidePost(post)}><span className="miru-symbol">visibility_off</span>Hide this post</button>
    </div>
  </div>;
}
