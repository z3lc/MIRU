import type { BooruPost } from "../booru";
import { GalleryMedia } from "./GalleryMedia";
import { getMediaBadge, getResolution, postKey } from "../lib/media";
import type { Settings } from "../types/settings";

type Props = {
  posts: BooruPost[];
  favourites: string[];
  settings: Settings;
  imageFor: (post: BooruPost) => string;
  openContextMenu: (event: React.MouseEvent, post: BooruPost) => void;
  setSelected: (post: BooruPost | null) => void;
  toggleFavourite: (post: BooruPost) => void;
  saved: string[];
};

export function Gallery({ posts, favourites, saved, settings, imageFor, openContextMenu, setSelected, toggleFavourite }: Props) {
  return (
          <section className="gallery">
            {posts.map(post => {
              const key = postKey(post);
              const isFavourite = favourites.includes(key);

              return (
                <article
                  className="post"
                  key={key}
                  onContextMenu={event => openContextMenu(event, post)}
                >
                  <button
                    className="post-image"
                    onClick={() => setSelected(post)}
                  >
                    <GalleryMedia
                      post={post}
                      src={imageFor(post)}
                      alt={post.tags.slice(0, 5).join(", ")}
                    />

                    <div className="post-badges">
                      {getResolution(post) && (
                        <span className={`post-badge resolution-${getResolution(post)?.toLowerCase()}`}>
                          {getResolution(post)}
                        </span>
                      )}

                      {saved.includes(key) && <span className="post-badge saved-badge">Downloaded</span>}

                      <span className="post-badge media-badge">
                        {getMediaBadge(post)}
                      </span>
                    </div>
                  </button>

                  {settings.showSource && (
                    <span className="post-source">{post.source}</span>
                  )}

                  <button
                    className={`post-heart ${isFavourite ? "saved" : ""}`}
                    onClick={() => toggleFavourite(post)}
                    title="Favourite"
                  >
                    ♥
                  </button>
                </article>
              );
            })}
          </section>
  );
}
