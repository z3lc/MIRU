import type { BooruPost } from "../booru";
import { invoke } from "@tauri-apps/api/core";
import { displayMediaUrl, imageReferrerPolicy, postKey } from "../lib/media";
type ContextMenuState = { post:BooruPost; x:number; y:number; origin?:"viewer" };
type Props = { contextMenu:ContextMenuState|null; setContextMenu:(value:ContextMenuState|null)=>void; saveImage:(post:BooruPost)=>Promise<void>; addToPhotoPrism:(post:BooruPost)=>Promise<void>; toggleFavourite:(post:BooruPost)=>void; favourites:string[]; saved:string[]; toggleSaved:(post:BooruPost)=>void; hidePost:(post:BooruPost)=>void; isFollowingArtist:(artist:string)=>boolean; toggleFollowArtist:(post:BooruPost)=>void };
export function ContextMenu({contextMenu,setContextMenu,saveImage,addToPhotoPrism,toggleFavourite,favourites,saved,toggleSaved,hidePost,isFollowingArtist,toggleFollowArtist}:Props) {
  if (!contextMenu) return null;
  return (

        <div
          className="context-backdrop"
          onClick={() => setContextMenu(null)}
          onContextMenu={event => {
            event.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            className="context-menu"
            style={{
              left: Math.max(12, Math.min(contextMenu.x, window.innerWidth - 300)),
              top: Math.max(12, Math.min(contextMenu.y, window.innerHeight - 520)),
            }}
            onClick={event => event.stopPropagation()}
          >
            <div className="context-preview">
              <img
                src={displayMediaUrl(contextMenu.post.previewUrl || contextMenu.post.imageUrl, contextMenu.post.source)}
                referrerPolicy={imageReferrerPolicy(displayMediaUrl(contextMenu.post.previewUrl || contextMenu.post.imageUrl, contextMenu.post.source))}
                alt=""
              />

              <div>
                <strong>{contextMenu.post.source}</strong>
                <small>Post #{contextMenu.post.id}</small>
              </div>
            </div>

            <div className="context-divider" />

            {contextMenu.post.source !== "Wallpaper Engine" && contextMenu.post.artist && contextMenu.post.artist !== "unknown" && <button type="button" onClick={() => { toggleFollowArtist(contextMenu.post); setContextMenu(null); }}>
              <span className="miru-symbol" aria-hidden="true">person</span>
              {isFollowingArtist(contextMenu.post.artist) ? "Unfollow artist" : "Follow artist"}
            </button>}

            <button type="button"
              onClick={() => {
                toggleSaved(contextMenu.post);
                setContextMenu(null);
              }}
            >
              <span className="miru-symbol" aria-hidden="true">check</span>
              {saved.includes(postKey(contextMenu.post)) ? "Remove saved status" : "Mark as Saved"}
            </button>

            <button type="button"
              onClick={() => {
                void saveImage(contextMenu.post);
                setContextMenu(null);
              }}
            >
              <span className="miru-symbol" aria-hidden="true">download</span>
              {contextMenu.post.source === "Wallpaper Engine" ? "Download video" : "Save image"}
              <small>Download</small>
            </button>

            {contextMenu.post.source !== "Wallpaper Engine" && <button type="button"
  onClick={() => {
    void addToPhotoPrism(contextMenu.post);
    setContextMenu(null);
  }}
>
  <span className="miru-symbol" aria-hidden="true">cloud_upload</span>
  Add to PhotoPrism
  <small>Upload original</small>
</button>}

            <button type="button"
              onClick={() => {
                toggleFavourite(contextMenu.post);
                setContextMenu(null);
              }}
            >
              <span className="miru-symbol" aria-hidden="true">favorite</span>
              {favourites.includes(postKey(contextMenu.post))
                ? "Remove favourite"
                : "Add to favourites"}
            </button>

            <button type="button"
              onClick={() => {
                window.open(
                  contextMenu.post.imageUrl,
                  "_blank",
                  "noopener,noreferrer"
                );
                setContextMenu(null);
              }}
            >
              <span className="miru-symbol" aria-hidden="true">open_in_new</span>
              {contextMenu.post.source === "Wallpaper Engine" ? "Open thumbnail" : "Open full image"}
            </button>

            <button type="button"
              onClick={() => {
                if (contextMenu.origin === "viewer") {
                  void invoke("plugin:shell|open", { path: contextMenu.post.postUrl, with: null });
                } else {
                  window.open(contextMenu.post.postUrl, "_blank", "noopener,noreferrer");
                }
                setContextMenu(null);
              }}
            >
              <span className="miru-symbol" aria-hidden="true">description</span>
              View original post
            </button>

            <button type="button"
              onClick={() => {
                navigator.clipboard.writeText(contextMenu.post.imageUrl);
                setContextMenu(null);
              }}
            >
              <span className="miru-symbol" aria-hidden="true">content_copy</span>
              Copy image URL
            </button>

            <div className="context-divider" />

            <button type="button"
              className="context-danger"
              onClick={() => hidePost(contextMenu.post)}
            >
              <span className="miru-symbol" aria-hidden="true">visibility_off</span>
              Hide this post
            </button>
          </div>
        </div>
      
  );
}
