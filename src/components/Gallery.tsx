import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { BooruPost } from "../booru";
import { GalleryMedia } from "./GalleryMedia";
import { getMediaBadge, getResolution, postKey } from "../lib/media";
import { logGalleryImageDiagnostic } from "../lib/galleryImageDiagnostics";
import { logDuplicatePostKeys } from "../lib/duplicatePostDiagnostics";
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
  onStackPost?: (post: BooruPost) => void;
  stackKeys?: string[];
};

type CardProps = Omit<Props, "posts" | "settings" | "stackKeys" | "favourites" | "saved"> & { post: BooruPost; identity: string; reactKey: string; showSource: boolean; favouriteSet: ReadonlySet<string>; savedSet: ReadonlySet<string>; collectionId?: string };

function GalleryPost({ post, identity, reactKey, showSource, favouriteSet, savedSet, collectionId, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite, onStackPost }: CardProps) {
  const isFavourite = favouriteSet.has(identity);
  const gesture = useRef<{ x: number; y: number; armed: boolean; stacked: boolean; timer: number | null } | null>(null);
  const imageButtonRef = useRef<HTMLButtonElement>(null);
  const suppressClick = useRef(false);

  const latest = useRef({ imageFor, onStackPost, openContextMenuAt, post, collectionId });
  latest.current = { imageFor, onStackPost, openContextMenuAt, post, collectionId };
  const isWallpaperEngine = post.source === "Wallpaper Engine";
  const clearGesture = () => {
    if (gesture.current?.timer !== null && gesture.current?.timer !== undefined) window.clearTimeout(gesture.current.timer);
    if (gesture.current) gesture.current.timer = null;
  };
  const animateIntoStack = () => {
    const source = imageButtonRef.current?.querySelector("img");
    const sourceRect = source?.getBoundingClientRect();
    if (!source || !sourceRect || !latest.current.onStackPost) return;

    const flyer = document.createElement("img");
    flyer.src = source.currentSrc || source.src;
    flyer.alt = "";
    flyer.draggable = false;
    Object.assign(flyer.style, {
      position: "fixed",
      zIndex: "99999",
      left: `${sourceRect.left}px`,
      top: `${sourceRect.top}px`,
      width: `${sourceRect.width}px`,
      height: `${sourceRect.height}px`,
      objectFit: "cover",
      borderRadius: "18px",
      pointerEvents: "none",
      transformOrigin: "center center",
      boxShadow: "0 12px 34px rgba(0,0,0,.34)",
      willChange: "transform, opacity, border-radius, filter",
    });
    document.body.appendChild(flyer);
    latest.current.onStackPost(latest.current.post);

    requestAnimationFrame(() => requestAnimationFrame(() => {
      const puck = document.querySelector<HTMLElement>(".selection-stack-trigger");
      const target = puck?.getBoundingClientRect();
      if (!target) { flyer.remove(); return; }
      const dx = target.left + target.width * .5 - sourceRect.left - sourceRect.width * .5;
      const dy = target.top + target.height * .12 - sourceRect.top - sourceRect.height * .5;
      const scaleX = Math.min(.16, 18 / Math.max(1, sourceRect.width));
      const scaleY = Math.min(.16, 18 / Math.max(1, sourceRect.height));
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const animation = flyer.animate(reducedMotion ? [
        { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${scaleX},${scaleY})`, opacity: 0 }
      ] : [
        { transform: "translate3d(0,0,0) scale(1) rotate(0deg)", borderRadius: "18px", filter: "brightness(1)", opacity: 1, offset: 0 },
        { transform: `translate3d(${dx * .22}px,${dy * .18 - 34}px,0) scale(.82,.72) rotate(-12deg)`, borderRadius: "28% 65% 65% 28%", filter: "brightness(1.18) drop-shadow(0 0 12px rgba(255,210,130,.7))", opacity: 1, offset: .34 },
        { transform: `translate3d(${dx * .72}px,${dy * .76 - 8}px,0) scale(.34,.28) rotate(28deg)`, borderRadius: "50% 50% 50% 12%", filter: "brightness(1.55) drop-shadow(0 0 18px rgba(255,210,130,.9))", opacity: .96, offset: .72 },
        { transform: `translate3d(${dx}px,${dy}px,0) scale(${scaleX},${scaleY}) rotate(110deg)`, borderRadius: "50%", filter: "brightness(2) drop-shadow(0 0 22px rgba(255,220,150,1))", opacity: 0, offset: 1 },
      ], { duration: 620, easing: "cubic-bezier(.18,.72,.22,1)", fill: "forwards" });
      animation.onfinish = () => flyer.remove();
      animation.oncancel = () => flyer.remove();
    }));
  };
  useEffect(() => {
    const button = imageButtonRef.current;
    if (!button) return;
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      suppressClick.current = false;
      gesture.current = { x: touch.clientX, y: touch.clientY, armed: false, stacked: false, timer: window.setTimeout(() => { if (gesture.current) gesture.current.armed = true; }, 340) };
    };
    const onTouchMove = (event: TouchEvent) => {
      const current = gesture.current;
      const touch = event.touches[0];
      if (!current?.armed || !touch) return;
      event.preventDefault();
      if (current.stacked) return;
      const dx = touch.clientX - current.x;
      const dy = touch.clientY - current.y;
      if (dy > 48 && dy > Math.abs(dx) * .8) {
        current.stacked = true;
        clearGesture();
        suppressClick.current = true;
        animateIntoStack();
      }
    };
    const onTouchEnd = () => {
      const current = gesture.current;
      clearGesture();
      if (current?.armed && !current.stacked) {
        suppressClick.current = true;
        openContextMenuAt(current.x, current.y, post, collectionId);
      }
      gesture.current = null;
    };
    const onTouchCancel = () => { clearGesture(); gesture.current = null; };
    button.addEventListener("touchstart", onTouchStart, { passive: true });
    button.addEventListener("touchmove", onTouchMove, { passive: false });
    button.addEventListener("touchend", onTouchEnd, { passive: true });
    button.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      clearGesture();
      button.removeEventListener("touchstart", onTouchStart);
      button.removeEventListener("touchmove", onTouchMove);
      button.removeEventListener("touchend", onTouchEnd);
      button.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [collectionId, imageFor, onStackPost, openContextMenuAt, post]);
  return <article className={`post ${isWallpaperEngine ? "post-wallpaper-engine" : ""}`} key={reactKey} onContextMenu={event => openContextMenu(event, post, collectionId)}>
    <button ref={imageButtonRef} className="post-image" draggable={false} onDragStart={event => event.preventDefault()} onPointerDown={event => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      suppressClick.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current = { x: event.clientX, y: event.clientY, armed: false, stacked: false, timer: window.setTimeout(() => { if (gesture.current) gesture.current.armed = true; }, 340) };
    }} onPointerMove={event => {
      if (event.pointerType === "touch") return;
      const current = gesture.current;
      if (!current?.armed || current.stacked) return;
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      if (dy > 48 && dy > Math.abs(dx) * .8) {
        current.stacked = true;
        clearGesture();
        suppressClick.current = true;
        animateIntoStack();
      }
    }} onPointerUp={event => {
      if (event.pointerType === "touch") return;
      const current = gesture.current;
      clearGesture();
      if (current?.armed && !current.stacked) {
        suppressClick.current = true;
        openContextMenuAt(current.x, current.y, post, collectionId);
      }
      gesture.current = null;
    }} onPointerCancel={event => { if (event.pointerType !== "touch") { clearGesture(); gesture.current = null; } }} onClick={() => {
      if (suppressClick.current) { suppressClick.current = false; return; }
      setSelected(post);
    }}>
      <GalleryMedia post={post} src={imageFor(post)} alt={post.title || post.tags.slice(0, 5).join(", ")} />
      <div className="post-badges">
        {post.similarity != null && <span className="post-badge similarity-badge">{Math.round(post.similarity * 100)}% match</span>}
        {savedSet.has(identity) && <span className="post-badge saved-badge">Downloaded</span>}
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
    <div className="post-card-actions">
    <button className={`post-heart ${isFavourite ? "saved" : ""}`} onClick={() => toggleFavourite(post)} title="Favourite"><span className="miru-symbol" aria-hidden="true">favorite</span></button>
    </div>

  </article>;
}

export function Gallery({ posts, favourites, saved, settings, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite, selectedKeys = [], toggleSelect, onRemovePost, collectionId, onStackPost }: Props) {
  const galleryRef = useRef<HTMLElement>(null);
  const favouriteSet = useMemo(() => new Set(favourites), [favourites]);
  const savedSet = useMemo(() => new Set(saved), [saved]);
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
            {renderPosts.map(({ post, identity, reactKey }) => <GalleryPost key={reactKey} reactKey={reactKey} post={post} identity={identity} showSource={settings.showSource} favouriteSet={favouriteSet} savedSet={savedSet} selectedKeys={selectedKeys} toggleSelect={toggleSelect} onRemovePost={onRemovePost} collectionId={collectionId} onStackPost={onStackPost} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} />)}
          </section>
  );
}
