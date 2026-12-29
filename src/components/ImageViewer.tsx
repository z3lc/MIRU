import { useEffect, useLayoutEffect, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { BooruPost } from "../booru";
import { imageReferrerPolicy, postKey } from "../lib/media";
import { deactivateGalleryMediaPreviews } from "./GalleryMedia";

type SteamPreviewRequest = {
  promise: Promise<string>;
  consumers: number;
  path: string | null;
};

const steamPreviewRequests = new Map<string, SteamPreviewRequest>();

function acquireSteamPreview(postId: string) {
  let request = steamPreviewRequests.get(postId);
  if (!request) {
    request = { promise: Promise.resolve(""), consumers: 0, path: null };
    const current = request;
    current.promise = invoke<string>("steam_workshop_preview", { publishedFileId: postId })
      .then(path => {
        current.path = path;
        if (current.consumers === 0) {
          steamPreviewRequests.delete(postId);
          void invoke("steam_workshop_preview_cleanup", { path }).catch(error =>
            console.warn("Could not clean up an unused Steam preview:", error)
          );
        }
        return path;
      })
      .catch(error => {
        steamPreviewRequests.delete(postId);
        throw error;
      });
    steamPreviewRequests.set(postId, current);
  }

  request.consumers += 1;
  let released = false;
  return {
    promise: request.promise,
    release: () => {
      if (released) return;
      released = true;
      request!.consumers = Math.max(0, request!.consumers - 1);
      if (request!.consumers === 0 && request!.path) {
        steamPreviewRequests.delete(postId);
        void invoke("steam_workshop_preview_cleanup", { path: request!.path }).catch(error =>
          console.warn("Could not clean up the temporary Steam preview:", error)
        );
      }
    },
  };
}

type Props = {
  selected: BooruPost | null;
  imageFor: (post: BooruPost) => string;
  closeViewer: () => void;
  moveViewer: (direction: number) => void;
  changeQuery: (value: string) => string;
  submitSearch: (value?: string) => void;
  setShowForYou: (value: boolean) => void;
  setShowFavourites: (value: boolean) => void;
  setShowFollowing: (value: boolean) => void;
  setShowReverseImageSearch: (value: boolean) => void;
  toggleFavourite: (post: BooruPost) => void;
  favourites: string[];
  saveImage: (post: BooruPost) => Promise<void>;
  addToPhotoPrism: (post: BooruPost) => Promise<void>;
  openPostActions: (post: BooruPost) => void;
  isFollowingArtist: (artist: string) => boolean;
  toggleFollowArtist: (post: BooruPost) => void;
};

export function ImageViewer({
  selected,
  imageFor,
  closeViewer,
  moveViewer,
  changeQuery,
  submitSearch,
  setShowForYou,
  setShowFavourites,
  setShowFollowing,
  setShowReverseImageSearch,
  toggleFavourite,
  favourites,
  addToPhotoPrism,
  saveImage,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [steamPreview, setSteamPreview] = useState<{ postId: string; path: string; url: string } | null>(null);
  const [steamPreviewState, setSteamPreviewState] = useState<"idle" | "loading" | "error">("idle");
  const [steamPreviewRetry, setSteamPreviewRetry] = useState(0);
  const [steamPlaybackError, setSteamPlaybackError] = useState(false);
  const [steamPlaybackRetry, setSteamPlaybackRetry] = useState(0);

  useLayoutEffect(() => {
    if (selected) deactivateGalleryMediaPreviews();
    setZoom(1);
    setRotation(0);
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, closeViewer]);

  useEffect(() => {
    if (!selected || selected.source !== "Wallpaper Engine") {
      setSteamPreview(null);
      setSteamPreviewState("idle");
      return;
    }

    let active = true;
    const postId = selected.sourceId || String(selected.id);
    const preview = acquireSteamPreview(postId);
    setSteamPreview(null);
    setSteamPreviewState("loading");
    setSteamPlaybackError(false);

    void preview.promise
      .then(path => {
        if (!active) return;
        setSteamPreview({ postId, path, url: convertFileSrc(path) });
        setSteamPreviewState("idle");
      })
      .catch(error => {
        if (active) {
          console.error("Could not load the Wallpaper Engine preview:", error);
          setSteamPreviewState("error");
        }
      });

    return () => {
      active = false;
      preview.release();
    };
  }, [selected?.source, selected?.sourceId, selected?.id, steamPreviewRetry]);

  if (!selected) return null;

  const favourite = favourites.includes(postKey(selected));
  const isWallpaperEngine = selected.source === "Wallpaper Engine";
  const mediaUrl = isWallpaperEngine
    ? (steamPreview?.postId === (selected.sourceId || String(selected.id)) ? steamPreview.url : "")
    : imageFor(selected);

  const searchFor = (tag: string) => {
    const nextQuery = changeQuery(tag);
    setShowForYou(false);
    setShowFavourites(false);
    setShowFollowing(false);
    setShowReverseImageSearch(false);
    closeViewer();
    submitSearch(nextQuery);
  };

  return (
    <div className="viewer" onClick={closeViewer}>
      <section
        className="viewer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Post ${selected.id} from ${selected.source}`}
        onClick={event => event.stopPropagation()}
      >
        <div className="viewer-workspace">
          <div className="viewer-image-card">
            <div className="viewer-media-frame">
              {!isWallpaperEngine && selected.mediaKind !== "video" && <div className="viewer-image-tools" onClick={event => event.stopPropagation()}>
                <button type="button" onClick={() => setZoom(value => Math.max(.5, Math.round((value - .25) * 100) / 100))} title="Zoom out">−</button>
                <span>{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom(value => Math.min(4, Math.round((value + .25) * 100) / 100))} title="Zoom in">＋</button>
                <button type="button" onClick={() => setRotation(value => (value + 90) % 360)} title="Rotate 90°">↻</button>
                <button type="button" onClick={() => { setZoom(1); setRotation(0); }} title="Reset view">Reset</button>
              </div>}
              {isWallpaperEngine ? (
                mediaUrl && !steamPlaybackError ? (
                  <video
                    key={`${mediaUrl}-${steamPlaybackRetry}`}
                    controls
                    autoPlay
                    muted
                    playsInline
                    preload="auto"
                    poster={imageFor(selected)}
                    onError={() => setSteamPlaybackError(true)}
                  >
                    <source
                      src={mediaUrl}
                      type={selected.fileType === "WEBM" ? "video/webm" : selected.fileType === "MP4" ? "video/mp4" : undefined}
                    />
                  </video>
                ) : steamPlaybackError ? (
                  <div className="viewer-media-loading viewer-media-error">
                    <img src={imageFor(selected)} alt="" />
                    <p>This video couldn't be played by the system's media player.</p>
                    <button type="button" onClick={() => { setSteamPlaybackError(false); setSteamPlaybackRetry(value => value + 1); }}>Retry playback</button>
                  </div>
                ) : (
                  <div className="viewer-media-loading" role="status">
                    {steamPreviewState === "error" ? (
                      <>
                        <p>Couldn't download this Workshop video.</p>
                        <button type="button" onClick={() => setSteamPreviewRetry(value => value + 1)}>Retry download</button>
                      </>
                    ) : "Downloading wallpaper…"}
                  </div>
                )
              ) : selected.mediaKind === "video" ? (
                <video src={mediaUrl} controls autoPlay playsInline />
              ) : (
                <img
                  src={mediaUrl}
                  referrerPolicy={imageReferrerPolicy(mediaUrl)}
                  alt={selected.title || selected.tags.join(", ")}
                  style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                />
              )}
            </div>
          </div>

          <aside className="viewer-info-card">
            <div className="viewer-info-heading">
              <span className="viewer-source-icon miru-symbol" aria-hidden="true">{isWallpaperEngine ? "wallpaper" : selected.mediaKind === "video" ? "movie" : "image"}</span>
              <div className="viewer-post-identity">
                <strong>{selected.title || `Post #${selected.id}`}</strong>
                <span>{selected.source} · #{selected.id}</span>
              </div>
            </div>
            <div className="viewer-info-section">
              <span className="viewer-info-label">POST DETAILS</span>
              <div className="viewer-info-detail"><span>Source</span><strong>{selected.source}</strong></div>
              <div className="viewer-info-detail"><span>Post ID</span><strong>#{selected.id}</strong></div>
              <div className="viewer-info-detail"><span>Format</span><strong>{selected.fileType || (selected.mediaKind === "video" ? "Video" : "Image")}</strong></div>
            </div>
            {selected.tags.length > 0 && (
              <div className="viewer-info-section viewer-tag-section">
                <span className="viewer-info-label">TAGS · {selected.tags.length}</span>
                <div className="viewer-tags" aria-label="Post tags">
                  {selected.tags.map(tag => (
                    <button key={tag} onClick={() => searchFor(tag)} title={`Search for ${tag.replace(/_/g, " ")}`}>
                      {tag.replace(/_/g, " ")}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="viewer-info-navigation">
              <button type="button" className="viewer-nav-button" onClick={() => moveViewer(-1)} aria-label="Previous image" title="Previous image (←)">
                <span className="miru-symbol" aria-hidden="true">chevron_left</span> Previous
              </button>
              <button type="button" className="viewer-nav-button" onClick={() => moveViewer(1)} aria-label="Next image" title="Next image (→)">
                Next <span className="miru-symbol" aria-hidden="true">chevron_right</span>
              </button>
              <button type="button" className="viewer-nav-button viewer-close-button" onClick={closeViewer} aria-label="Close preview" title="Close preview (Esc)">
                <span className="miru-symbol" aria-hidden="true">close</span>
              </button>
            </div>
          </aside>
        </div>

        <footer className="viewer-controls">
          <div className="viewer-quick-actions">
            <button className="viewer-action-secondary" onClick={() => void saveImage(selected).catch(error => console.error("Could not save image:", error))}><span className="miru-symbol" aria-hidden="true">download</span>Save to file</button>
            <button className="viewer-action-secondary" onClick={() => { void navigator.clipboard.writeText(selected.imageUrl); }}><span className="miru-symbol" aria-hidden="true">content_copy</span>Copy image URL</button>
            <button
              className={`viewer-action-favourite ${favourite ? "saved" : ""}`}
              onClick={() => toggleFavourite(selected)}
            >
              <span className="miru-symbol" aria-hidden="true">favorite</span>
              {favourite ? "Favourited" : "Favourite"}
            </button>
            {selected.source !== "Wallpaper Engine" && (
              <button className="viewer-action-secondary" onClick={() => void addToPhotoPrism(selected).catch(error => console.error("PhotoPrism upload failed:", error))}>
                <span className="miru-symbol" aria-hidden="true">cloud_upload</span>
                Save to PhotoPrism
              </button>
            )}
            <a className="viewer-source-link" href={selected.postUrl} target="_blank" rel="noreferrer">
              <span className="miru-symbol" aria-hidden="true">open_in_new</span>
              View source
            </a>
          </div>
        </footer>
      </section>
    </div>
  );
}
