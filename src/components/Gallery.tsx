import { useEffect, useLayoutEffect, useRef } from "react";
import type { BooruPost } from "../booru";
import { GalleryMedia } from "./GalleryMedia";
import { getMediaBadge, getResolution, postKey } from "../lib/media";
import { logGalleryImageDiagnostic } from "../lib/galleryImageDiagnostics";
import { logDuplicatePostKeys } from "../lib/duplicatePostDiagnostics";
import { useLongPress } from "../hooks/useLongPress";
import type { Settings } from "../types/settings";

type Props = {
  posts: BooruPost[];
  favourites: string[];
  settings: Settings;
  imageFor: (post: BooruPost) => string;
  openContextMenu: (event: React.MouseEvent, post: BooruPost) => void;
  openContextMenuAt: (x: number, y: number, post: BooruPost) => void;
  setSelected: (post: BooruPost | null) => void;
  toggleFavourite: (post: BooruPost) => void;
  saved: string[];
};

type CardProps = Omit<Props, "posts" | "settings"> & { post: BooruPost; identity: string; reactKey: string; showSource: boolean };

function GalleryPost({ post, identity, reactKey, showSource, favourites, saved, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite }: CardProps) {
  const isFavourite = favourites.includes(identity);
  const longPress = useLongPress((x, y) => openContextMenuAt(x, y, post));
  const isWallpaperEngine = post.source === "Wallpaper Engine";
  return <article className={`post ${isWallpaperEngine ? "post-wallpaper-engine" : ""}`} key={reactKey} onContextMenu={event => openContextMenu(event, post)} {...longPress}>
    <button className="post-image" onClick={() => setSelected(post)}>
      <GalleryMedia post={post} src={imageFor(post)} alt={post.title || post.tags.slice(0, 5).join(", ")} />
      <div className="post-badges">
        {post.similarity != null && <span className="post-badge similarity-badge">{Math.round(post.similarity * 100)}% match</span>}
        {getResolution(post) && <span className={`post-badge resolution-${getResolution(post)?.toLowerCase()}`}>{getResolution(post)}</span>}
        {saved.includes(identity) && <span className="post-badge saved-badge">Downloaded</span>}
        <span className="post-badge media-badge">{getMediaBadge(post)}</span>
      </div>
      {isWallpaperEngine && <span className="post-source post-source-overlay">Wallpaper Engine</span>}
    </button>
    {!isWallpaperEngine && post.title && <span className="post-title" title={post.title}>{post.title}</span>}
    {!isWallpaperEngine && showSource && <span className="post-source">{post.source}</span>}
    <button className={`post-heart ${isFavourite ? "saved" : ""}`} onClick={() => toggleFavourite(post)} title="Favourite"><span className="miru-symbol" aria-hidden="true">favorite</span></button>
  </article>;
}

export function Gallery({ posts, favourites, saved, settings, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite }: Props) {
  const galleryRef = useRef<HTMLElement>(null);
  const previousPosts = useRef<Map<string, { postKey: string; originalUrl: string; previewUrl: string; mediaKind: string; effectiveUrl: string }> | null>(null);

  useLayoutEffect(() => {
    const gallery = galleryRef.current;
    if (!gallery) return;

    const getCards = () => Array.from(gallery.querySelectorAll<HTMLElement>(".post"));
    const updateSpan = (card: HTMLElement) => {
      const styles = getComputedStyle(gallery);
      const rowHeight = Number.parseFloat(styles.gridAutoRows);
      const rowGap = Number.parseFloat(styles.rowGap);
      if (!Number.isFinite(rowHeight) || rowHeight <= 0 || !Number.isFinite(rowGap)) return;

      // align-self: start keeps offsetHeight at the card's content height,
      // independent of the grid area created by its current row span.
      const span = Math.max(1, Math.ceil((card.offsetHeight + rowGap) / (rowHeight + rowGap)));
      const rowEnd = `span ${span}`;
      if (card.style.gridRowEnd !== rowEnd) card.style.gridRowEnd = rowEnd;
    };

    const cards = getCards();
    cards.forEach(updateSpan);
    let lastGalleryWidth = gallery.clientWidth;
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === gallery) {
          const width = entry.contentRect.width;
          if (width !== lastGalleryWidth) {
            lastGalleryWidth = width;
            getCards().forEach(updateSpan);
          }
        } else {
          updateSpan(entry.target as HTMLElement);
        }
      }
    });

    observer.observe(gallery);
    cards.forEach(card => observer.observe(card));
    return () => observer.disconnect();
  }, [posts, settings.showSource]);

  useEffect(() => {
    logDuplicatePostKeys("gallery-props", posts);
    const occurrenceCounts = new Map<string, number>();
    const currentPosts = new Map<string, { postKey: string; originalUrl: string; previewUrl: string; mediaKind: string; effectiveUrl: string }>(posts.map(post => {
      const key = postKey(post);
      const occurrence = occurrenceCounts.get(key) ?? 0;
      occurrenceCounts.set(key, occurrence + 1);
      return [`${key}#${occurrence}`, {
        postKey: key,
        originalUrl: post.imageUrl,
        previewUrl: post.previewUrl,
        mediaKind: post.mediaKind,
        effectiveUrl: imageFor(post),
      }] as const;
    }));
    const previous = previousPosts.current;

    if (previous) {
      for (const [key, oldPost] of previous) {
        const current = currentPosts.get(key);
        if (!current) {
          logGalleryImageDiagnostic("post-removed", { postKey: oldPost.postKey, imageUrl: oldPost.effectiveUrl });
        } else if (
          current.originalUrl !== oldPost.originalUrl ||
          current.previewUrl !== oldPost.previewUrl ||
          current.mediaKind !== oldPost.mediaKind ||
          current.effectiveUrl !== oldPost.effectiveUrl
        ) {
          logGalleryImageDiagnostic("post-image-replaced", {
            postKey: current.postKey,
            previousUrl: oldPost.effectiveUrl,
            imageUrl: current.effectiveUrl,
          });
        }
      }

      for (const [key, current] of currentPosts) {
        if (!previous.has(key)) {
          logGalleryImageDiagnostic("post-added", { postKey: current.postKey, imageUrl: current.effectiveUrl });
        }
      }
    }

    previousPosts.current = currentPosts;
  }, [posts, settings.quality]);

  const renderOccurrences = new Map<string, number>();
  const renderPosts = posts.map(post => {
    const postIdentity = postKey(post);
    const occurrence = renderOccurrences.get(postIdentity) ?? 0;
    renderOccurrences.set(postIdentity, occurrence + 1);
    return { post, identity: postIdentity, reactKey: `${postIdentity}#${occurrence}` };
  });

  return (
          <section className="gallery" ref={galleryRef}>
            {renderPosts.map(({ post, identity, reactKey }) => <GalleryPost key={reactKey} reactKey={reactKey} post={post} identity={identity} showSource={settings.showSource} favourites={favourites} saved={saved} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} />)}
          </section>
  );
}
