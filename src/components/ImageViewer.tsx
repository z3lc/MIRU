import { useEffect, useLayoutEffect, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { Hash, Download, CloudUpload, Heart, MoreHorizontal, X } from "lucide-react";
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
    request = {
      promise: Promise.resolve(""),
      consumers: 0,
      path: null,
    };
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

function formatFileSize(bytes?: number) {
  if (!bytes || bytes <= 0) return "Unknown";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(value?: string | number) {
  if (!value) return "Unknown";
  const date = typeof value === "number"
    ? new Date(value < 1e12 ? value * 1000 : value)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

export function ImageViewer({
  selected, imageFor, closeViewer, moveViewer, changeQuery, submitSearch,
  setShowForYou, setShowFavourites, setShowFollowing, setShowReverseImageSearch, toggleFavourite, favourites,
  saveImage, addToPhotoPrism, openPostActions, isFollowingArtist, toggleFollowArtist,
}: Props) {
  const [steamPreview, setSteamPreview] = useState<{ postId: string; path: string; url: string } | null>(null);
  const [steamPreviewState, setSteamPreviewState] = useState<"idle" | "loading" | "error">("idle");
  const [steamPreviewRetry, setSteamPreviewRetry] = useState(0);
  const [steamPlaybackError, setSteamPlaybackError] = useState(false);
  const [steamPlaybackRetry, setSteamPlaybackRetry] = useState(0);

  useLayoutEffect(() => {
    if (selected) deactivateGalleryMediaPreviews();
  }, [selected]);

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
      <section className="viewer-panel" role="dialog" aria-modal="true" aria-label={`Post ${selected.id} from ${selected.source}`} onClick={event => event.stopPropagation()}>
        <header className="viewer-header">
          <div className="viewer-heading">
            <div>
              <h2>{selected.tags[0]?.replace(/_/g, " ") || selected.title || `#${selected.id}`}</h2>
              <span>{selected.source}</span>
            </div>
          </div>
          <div className="viewer-header-actions">
            <button className="viewer-close" onClick={closeViewer} aria-label="Close post" title="Close">
              <X size={17} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="viewer-layout">
          <div className="viewer-media-column">
            <img className="viewer-media-ambient" src={imageFor(selected)} alt="" aria-hidden="true" />
            <div className="viewer-media-frame">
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
                <img src={mediaUrl} referrerPolicy={imageReferrerPolicy(mediaUrl)} alt={selected.title || selected.tags.join(", ")} />
              )}
            </div>
            <button className="viewer-arrow left" onClick={() => moveViewer(-1)} aria-label="Previous post">‹</button>
            <button className="viewer-arrow right" onClick={() => moveViewer(1)} aria-label="Next post">›</button>
            <div className="viewer-media-caption">
              <span>{isWallpaperEngine ? selected.fileType || "VIDEO" : selected.mediaKind === "video" ? "VIDEO" : selected.fileType || "IMAGE"}</span>
              <span>{selected.width || "?"} × {selected.height || "?"}</span>
            </div>
          </div>

          <aside className="viewer-details">
            <section className="viewer-section viewer-primary-details">
              <div className="viewer-section-heading"><h3>Details</h3><span>{selected.rating || "Unrated"}</span></div>
              <div className="viewer-metadata-grid">
                <div><span>{selected.source === "Wallpaper Engine" ? "Creator" : "Artist"}</span>{selected.source === "Wallpaper Engine" && /^\d+$/.test(selected.artist) ? <a className="viewer-metadata-link" href={`https://steamcommunity.com/profiles/${selected.artist}`} target="_blank" rel="noreferrer">Steam profile ↗</a> : <><button className="viewer-metadata-link" onClick={() => selected.artist && selected.artist !== "unknown" && searchFor(`artist:${selected.artist}`)} disabled={!selected.artist || selected.artist === "unknown"}>{selected.artist || "Unknown"}</button>{selected.artist && selected.artist !== "unknown" && selected.source !== "Wallpaper Engine" && <button className="viewer-follow-artist" onClick={() => toggleFollowArtist(selected)}>{isFollowingArtist(selected.artist) ? "Following ✓" : "＋ Follow artist"}</button>}</>}</div>
                <div><span>Posted</span><strong>{formatDate(selected.createdAt)}</strong></div>
                <div><span>Resolution</span><strong>{selected.width || "?"} × {selected.height || "?"}</strong></div>
                <div><span>File size</span><strong>{formatFileSize(selected.fileSize)}</strong></div>
                <div><span>Score</span><strong>{Number.isFinite(selected.score) ? selected.score : "Unknown"}</strong></div>
                <div><span>Format</span><strong>{selected.fileType || selected.mediaKind}</strong></div>
              </div>
            </section>

            <section className="viewer-section">
              <div className="viewer-section-heading"><h3>Description</h3></div>
              <p className="viewer-description">{selected.description || (selected.source === "Wallpaper Engine" ? "This Workshop item has no description." : "This provider doesn't supply a separate post description.")}</p>
            </section>

            <section className="viewer-section viewer-tag-section">
              <div className="viewer-section-heading"><h3>Tags</h3><span>{selected.tags.length}</span></div>
              <div className="viewer-tags">
                {selected.tags.map(tag => <button key={tag} onClick={() => searchFor(tag)}><Hash size={11} aria-hidden="true" />{tag.replace(/_/g, " ")}</button>)}
              </div>
            </section>

            <section className="viewer-actions">
              <button className="viewer-action-primary" onClick={() => void saveImage(selected)}><Download aria-hidden="true" /><strong>Download</strong></button>
              {selected.source !== "Wallpaper Engine" && <button className="viewer-action-secondary" onClick={() => void addToPhotoPrism(selected)}><CloudUpload aria-hidden="true" /><strong>Add to PhotoPrism</strong></button>}
              <button className={`viewer-action-favourite ${favourite ? "saved" : ""}`} onClick={() => toggleFavourite(selected)}><Heart aria-hidden="true" />{favourite ? "Favourited" : "Add to favourites"}</button>
              <button className="viewer-action-more" onClick={() => openPostActions(selected)}><MoreHorizontal aria-hidden="true" />More actions</button>
            </section>
          </aside>
        </div>
      </section>
    </div>
  );
}
