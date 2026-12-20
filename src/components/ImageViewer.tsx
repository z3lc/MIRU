import { useLayoutEffect } from "react";
import type { BooruPost } from "../booru";
import { displayMediaUrl, imageReferrerPolicy, postKey } from "../lib/media";
import { deactivateGalleryMediaPreviews } from "./GalleryMedia";
import { isIos } from "../lib/platform";

type Props = {
  selected: BooruPost | null;
  closeViewer: () => void;
  moveViewer: (direction: number) => void;
  changeQuery: (value: string) => string;
  submitSearch: (value?: string) => void;
  setShowForYou: (value: boolean) => void;
  setShowFavourites: (value: boolean) => void;
  toggleFavourite: (post: BooruPost) => void;
  favourites: string[];
  openPostActions: (post: BooruPost) => void;
};

export function ImageViewer({ selected, closeViewer, moveViewer, changeQuery, submitSearch, setShowForYou, setShowFavourites, toggleFavourite, favourites, openPostActions }: Props) {
  useLayoutEffect(() => {
    if (selected) deactivateGalleryMediaPreviews();
  }, [selected]);

  if (!selected) return null;
  return (

        <div className="viewer" onClick={closeViewer}>
          <button className="viewer-close" onClick={closeViewer}>×</button>

          <button
            className="viewer-arrow left"
            onClick={event => {
              event.stopPropagation();
              moveViewer(-1);
            }}
          >
            ‹
          </button>

          <div
            className="viewer-content"
            onClick={event => event.stopPropagation()}
          >
            {selected.mediaKind === "video" ? (
              <video
                src={selected.imageUrl}
                controls
                autoPlay
                playsInline
              />
            ) : (
              <img
                src={displayMediaUrl(selected.imageUrl, selected.source)}
                referrerPolicy={imageReferrerPolicy(displayMediaUrl(selected.imageUrl, selected.source))}
                alt={selected.tags.join(", ")}
              />
            )}

            <div className="viewer-info">
              <div className="viewer-tags">
                {selected.tags.slice(0, 30).map(tag => (
                  <button
                    key={tag}
                    onClick={() => {
                      const nextQuery = changeQuery(tag);
                      setShowForYou(false);
                      setShowFavourites(false);
                      closeViewer();
                      submitSearch(nextQuery);
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div className="viewer-bottom">
                <span>
                  {selected.source} · {selected.width || "?"} × {selected.height || "?"}
                </span>

                <div>
                  {isIos() && <button onClick={() => openPostActions(selected)} aria-label="More image actions">•••</button>}
                  <button
                    onClick={() => toggleFavourite(selected)}
                    className={
                      favourites.includes(postKey(selected)) ? "saved" : ""
                    }
                  >
                    ♥
                  </button>

                  <a
                    href={selected.postUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View post ↗
                  </a>
                </div>
              </div>
            </div>
          </div>

          <button
            className="viewer-arrow right"
            onClick={event => {
              event.stopPropagation();
              moveViewer(1);
            }}
          >
            ›
          </button>
        </div>
      
  );
}
