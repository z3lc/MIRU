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
  openContextMenu: (event: React.MouseEvent, post: BooruPost, collectionId?: string) => void;
  openContextMenuAt: (x: number, y: number, post: BooruPost, collectionId?: string) => void;
  setSelected: (post: BooruPost | null) => void;
  toggleFavourite: (post: BooruPost) => void;
  saved: string[];
  selectedKeys?: string[];
  toggleSelect?: (post: BooruPost) => void;
  onRemovePost?: (post: BooruPost) => void;
  collectionId?: string;
};

type CardProps = Omit<Props, "posts" | "settings"> & { post: BooruPost; identity: string; reactKey: string; showSource: boolean; collectionId?: string };

function GalleryPost({ post, identity, reactKey, showSource, favourites, saved, selectedKeys, toggleSelect, collectionId, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite }: CardProps) {
  const isFavourite = favourites.includes(identity);
  const isSelected = selectedKeys?.includes(identity) ?? false;
  const longPress = useLongPress((x, y) => openContextMenuAt(x, y, post, collectionId));
  const isWallpaperEngine = post.source === "Wallpaper Engine";
  return <article className={`post ${isWallpaperEngine ? "post-wallpaper-engine" : ""}`} key={reactKey} onContextMenu={event => openContextMenu(event, post, collectionId)} {...longPress}>
    <button className="post-image" onClick={() => setSelected(post)}>
      <GalleryMedia post={post} src={imageFor(post)} alt={post.title || post.tags.slice(0, 5).join(", ")} />
      <div className="post-badges">
        {post.similarity != null && <span className="post-badge similarity-badge">{Math.round(post.similarity * 100)}% match</span>}
        {saved.includes(identity) && <span className="post-badge saved-badge">Downloaded</span>}
        <span className="post-badge-cookie" aria-label={[getResolution(post) ?? "Unknown resolution", getMediaBadge(post)].join(" · ")} title={[getResolution(post) ?? "Unknown resolution", getMediaBadge(post)].join(" · ")}>
          <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <path d="M79.6 50C79.96 50.12 80.33 50.23 80.69 50.35C83.74 51.31 86.57 52.83 89.05 54.85C95.42 60.02 98.88 67.97 98.35 76.16C98.35 76.17 98.35 76.19 98.35 76.21C97.48 89.59 86.37 100 72.96 100C57.65 100 42.35 100 27.04 100C13.63 100 2.52 89.59 1.65 76.21C1.65 76.19 1.65 76.17 1.65 76.16C1.12 67.97 4.58 60.02 10.95 54.85C13.43 52.83 16.26 51.31 19.31 50.35C19.67 50.23 20.04 50.12 20.4 50C20.04 49.88 19.67 49.77 19.31 49.65C16.26 48.69 13.43 47.17 10.95 45.15C4.58 39.98 1.12 32.03 1.65 23.84C1.65 23.83 1.65 23.81 1.65 23.79C2.52 10.41 13.63 0 27.04 0C42.35 0 57.65 0 72.96 0C86.37 0 97.48 10.41 98.35 23.79C98.35 23.81 98.35 23.83 98.35 23.84C98.88 32.03 95.42 39.98 89.05 45.15C86.57 47.17 83.74 48.69 80.69 49.65C80.33 49.77 79.96 49.88 79.6 50Z" />
          </svg>
          <span className="post-badge-shelf post-badge-resolution">{getResolution(post) ?? "—"}</span>
          <span className="post-badge-shelf post-badge-media">{getMediaBadge(post)}</span>
        </span>
      </div>
      {isWallpaperEngine && <span className="post-source post-source-overlay">Wallpaper Engine</span>}
    </button>
    {!isWallpaperEngine && post.title && <span className="post-title" title={post.title}>{post.title}</span>}
    {!isWallpaperEngine && showSource && <span className="post-source">{post.source}</span>}
    {toggleSelect && <button className={`post-select ${isSelected ? "selected" : ""}`} onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); toggleSelect(post); }} title={isSelected ? "Deselect post" : "Select post"} aria-label={isSelected ? "Deselect post" : "Select post"} aria-pressed={isSelected}><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M57.1 94.64C53.89 100 46.12 100 42.9 94.64C41.71 92.65 40.52 90.66 39.33 88.67C37.45 85.54 33.75 84.01 30.22 84.89C27.96 85.46 25.71 86.02 23.46 86.59C17.39 88.1 11.9 82.61 13.42 76.54C13.98 74.29 14.55 72.04 15.11 69.8C16 66.26 14.46 62.56 11.34 60.68C9.35 59.49 7.35 58.3 5.36 57.1C0 53.89 0 46.12 5.36 42.9C7.35 41.71 9.34 40.52 11.33 39.33C14.46 37.45 15.99 33.75 15.11 30.22C14.54 27.96 13.98 25.71 13.41 23.46C11.9 17.39 17.39 11.9 23.46 13.42C25.71 13.98 27.96 14.55 30.2 15.11C33.74 16 37.44 14.46 39.32 11.34C40.51 9.35 41.7 7.35 42.9 5.36C46.11 0 53.88 0 57.1 5.36C58.29 7.35 59.48 9.34 60.67 11.33C62.55 14.46 66.25 15.99 69.78 15.11C72.04 14.54 74.29 13.98 76.54 13.41C82.61 11.9 88.1 17.39 86.58 23.46C86.02 25.71 85.45 27.96 84.89 30.2C84 33.74 85.54 37.44 88.66 39.32C90.65 40.51 92.65 41.7 94.64 42.9C100 46.11 100 53.88 94.64 57.1C92.65 58.29 90.66 58.3 88.67 60.67C85.54 62.55 84.01 66.25 84.89 69.78C85.46 72.04 86.02 74.29 86.59 76.54C88.1 82.61 82.61 88.1 76.54 86.58C74.29 86.02 72.04 85.45 69.8 84.89C66.26 84 62.56 85.54 60.68 88.66C59.49 90.65 58.3 92.65 57.1 94.64Z"/></svg><span className="miru-symbol" aria-hidden="true">{isSelected ? "check" : "check_box_outline_blank"}</span></button>}
    <button className={`post-heart ${isFavourite ? "saved" : ""}`} onClick={() => toggleFavourite(post)} title="Favourite"><span className="miru-symbol" aria-hidden="true">favorite</span></button>

  </article>;
}

export function Gallery({ posts, favourites, saved, settings, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite, selectedKeys = [], toggleSelect, onRemovePost, collectionId }: Props) {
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
            {renderPosts.map(({ post, identity, reactKey }) => <GalleryPost key={reactKey} reactKey={reactKey} post={post} identity={identity} showSource={settings.showSource} favourites={favourites} saved={saved} selectedKeys={selectedKeys} toggleSelect={toggleSelect} onRemovePost={onRemovePost} collectionId={collectionId} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} />)}
          </section>
  );
}
