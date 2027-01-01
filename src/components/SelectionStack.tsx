import { useEffect, useRef, useState } from "react";
import type { BooruPost } from "../booru";
import type { FavouriteCollection } from "../hooks/useLibraryTools";
import { postKey } from "../lib/media";

type Props = {
  posts: BooruPost[];
  imageFor: (post: BooruPost) => string;
  onClear: () => void;
  onOpenPost: (post: BooruPost) => void;
  onSaveToFile: (posts: BooruPost[]) => Promise<void>;
  onSaveToPhotoPrism: (posts: BooruPost[]) => Promise<void>;
  collections: FavouriteCollection[];
  onAddToCollection: (posts: BooruPost[], collectionId: string) => void;
  onCreateCollection: (posts: BooruPost[], name: string) => void;
};

export function SelectionStack({ posts, imageFor, onClear, onOpenPost, onSaveToFile, onSaveToPhotoPrism, collections, onAddToCollection, onCreateCollection }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number; moved: boolean; clientX: number; clientY: number; targetLeft: number; targetTop: number; visualLeft: number; visualTop: number; lastFrameTime: number } | null>(null);
  const dragFrame = useRef<number | null>(null);
  const suppressClick = useRef(false);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [showCollections, setShowCollections] = useState(false);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isExiting, setIsExiting] = useState(false);
  const previousPostCount = useRef(posts.length);

  const syncMenuPlacement = (left?: number, top?: number) => {
    const root = rootRef.current;
    if (!root) return;

    const rect = root.getBoundingClientRect();
    const popout = root.querySelector<HTMLElement>(".selection-stack-list-menu, .selection-stack-actions");
    if (!popout) return;

    const app = root.closest<HTMLElement>(".app");
    const bounds = app?.getBoundingClientRect() ?? {
      left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
      width: window.innerWidth, height: window.innerHeight,
    };
    popout.style.maxWidth = `${Math.max(180, bounds.width - 16)}px`;
    popout.style.maxHeight = `${Math.max(120, bounds.height - 16)}px`;
    const menuWidth = popout.offsetWidth;
    const menuHeight = popout.offsetHeight;
    const radius = Math.max(rect.width, rect.height) / 2;
    const gap = 10;
    const margin = 8;
    const rootLeft = left ?? rect.left;
    const rootTop = top ?? rect.top;
    const candidates = [
      { side: "right", left: rect.width / 2 + radius + gap, top: rect.height / 2, translate: "0 -50%" },
      { side: "left", left: rect.width / 2 - radius - gap, top: rect.height / 2, translate: "-100% -50%" },
      { side: "above", left: rect.width / 2, top: rect.height / 2 - radius - gap, translate: "-50% -100%" },
      { side: "below", left: rect.width / 2, top: rect.height / 2 + radius + gap, translate: "-50% 0" },
    ];
    const overflow = (value: number, min: number, max: number) =>
      Math.max(0, min - value) + Math.max(0, value - max);
    const current = popout.dataset.placement;
    const best = candidates
      .map(candidate => {
        const globalLeft = rootLeft + candidate.left + (candidate.translate.startsWith("-100%") ? -menuWidth : candidate.translate.startsWith("-50%") ? -menuWidth / 2 : 0);
        const globalTop = rootTop + candidate.top + (candidate.translate.endsWith("-100%") ? -menuHeight : candidate.translate.includes("-50%") ? -menuHeight / 2 : 0);
        return {
          ...candidate,
          score:
            overflow(globalLeft, bounds.left + margin, bounds.right - margin - menuWidth) +
            overflow(globalTop, bounds.top + margin, bounds.bottom - margin - menuHeight) -
            (candidate.side === current ? 0.01 : 0),
        };
      })
      .sort((a, b) => a.score - b.score)[0];

    popout.dataset.placement = best.side;
    popout.style.left = `${best.left}px`;
    popout.style.top = `${best.top}px`;
    popout.style.translate = best.translate;
  };

  useEffect(() => {
    if (!open && !menu) return;
    const update = () => syncMenuPlacement();
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [open, menu, position]);

  useEffect(() => {
    if (!open && !menu) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) { setOpen(false); setMenu(false); }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); setMenu(false); }
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", key); };
  }, [open, menu]);

  useEffect(() => {
    const root = rootRef.current;
    const previousCount = previousPostCount.current;
    previousPostCount.current = posts.length;

    if (posts.length > 0) {
      setIsExiting(false);
      if (posts.length > previousCount && root) {
        root.classList.remove("stack-arriving");
        void root.offsetWidth;
        root.classList.add("stack-arriving");
        const timer = window.setTimeout(() => root.classList.remove("stack-arriving"), 520);
        return () => window.clearTimeout(timer);
      }
      return;
    }

    if (previousCount > 0) {
      setOpen(false);
      setMenu(false);
      // Keep the last on-screen coordinates until the exit animation finishes.
      // Clearing position here makes the fixed puck jump back to its default
      // anchor before the animation can play.
      setIsExiting(true);
      const timer = window.setTimeout(() => {
        setIsExiting(false);
        setPosition(null);
      }, 380);
      return () => window.clearTimeout(timer);
    }
  }, [posts.length]);

  const scheduleDragFrame = () => {
    if (dragFrame.current !== null) return;
    dragFrame.current = requestAnimationFrame(function tick(timestamp) {
      dragFrame.current = null;
      const drag = dragRef.current;
      const root = rootRef.current;
      if (!drag || !root) return;

      const width = root.offsetWidth;
      const height = root.offsetHeight;
      const appBounds = root.closest<HTMLElement>(".app")?.getBoundingClientRect() ?? {
        left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight,
      };
      drag.targetLeft = Math.max(appBounds.left + 8, Math.min(appBounds.right - width - 8, drag.left + drag.clientX - drag.startX));
      drag.targetTop = Math.max(appBounds.top + 8, Math.min(appBounds.bottom - height - 8, drag.top + drag.clientY - drag.startY));

      // Keep the puck closely attached to the pointer, with a little smoothing.
      const deltaTime = drag.lastFrameTime ? Math.min((timestamp - drag.lastFrameTime) / 1000, 0.05) : 1 / 60;
      drag.lastFrameTime = timestamp;
      const smoothing = 1 - Math.exp(-32 * deltaTime);
      drag.visualLeft += (drag.targetLeft - drag.visualLeft) * smoothing;
      drag.visualTop += (drag.targetTop - drag.visualTop) * smoothing;
      root.style.transform = `translate3d(${drag.visualLeft - drag.left}px, ${drag.visualTop - drag.top}px, 0)`;
      syncMenuPlacement(drag.visualLeft, drag.visualTop);

      const settled = Math.abs(drag.targetLeft - drag.visualLeft) < 0.5 && Math.abs(drag.targetTop - drag.visualTop) < 0.5;
      if (settled) {
        drag.visualLeft = drag.targetLeft;
        drag.visualTop = drag.targetTop;
      }
      dragFrame.current = requestAnimationFrame(tick);
    });
  };

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    // pointercancel can report stale coordinates, so only trust pointerup.
    if (event.type === "pointerup") {
      drag.clientX = event.clientX;
      drag.clientY = event.clientY;
    }
    if (!drag.moved) {
      dragRef.current = null;
      return;
    }

    // Commit the position currently on screen. Don't make the puck chase a
    // moving target after release, which feels like it sticks to the cursor.
    if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);
    dragFrame.current = null;
    const root = rootRef.current;
    const x = drag.visualLeft;
    const y = drag.visualTop;
    if (root) root.style.transform = "";
    dragRef.current = null;
    setPosition({ x, y });
    syncMenuPlacement(x, y);
    suppressClick.current = true;
  };

  if (!posts.length && !isExiting) return null;

  const run = async (action: () => Promise<void>) => {
    setMenu(false);
    setOpen(false);
    try { await action(); onClear(); }
    catch (error) { console.error("MIRU selection action failed:", error); }
  };

  return (
    <div ref={rootRef} className={`selection-stack ${open ? "is-open" : ""} ${menu ? "is-menu-open" : ""} ${isExiting ? "stack-departing" : ""}`}
      style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}>
      {open && (
        <section className="selection-stack-list-menu" aria-label="Selected images">
          <header><strong>{posts.length} selected</strong><button type="button" onClick={onClear}>Clear selection</button></header>
          <div className="selection-stack-list-items">
            {posts.map((post, index) => <button type="button" className="selection-stack-list-item" key={postKey(post)} aria-label={`Open image #${post.id}`} onClick={() => { setOpen(false); onOpenPost(post); }}>
              <img src={imageFor(post)} alt="" draggable={false} /><span>#{post.id}</span><small>{index + 1}</small>
            </button>)}
          </div>
        </section>
      )}
      {menu && (
        <section className="context-menu selection-stack-actions" aria-label="Selected image actions">
          <div className="context-menu-section">
            <div className="context-section-label">Selected · {posts.length}</div>
            <button type="button" onClick={() => void run(() => onSaveToFile(posts))}><span className="miru-symbol">download</span>Save selected to file</button>
            <button type="button" disabled={posts.every(post => post.source === "Wallpaper Engine")} onClick={() => void run(() => onSaveToPhotoPrism(posts.filter(post => post.source !== "Wallpaper Engine")))}><span className="miru-symbol">cloud_upload</span>Save selected to PhotoPrism</button>
          </div>
          <div className="context-menu-section">
          <div className="selection-stack-action-group">
            <button type="button" onClick={() => setShowCollections(value => !value)}><span className="miru-symbol">collections_bookmark</span>Add selected to existing collection</button>
            {showCollections && <div className="selection-stack-collection-options">
              {collections.filter(collection => !collection.system).map(collection => <button type="button" key={collection.id} onClick={() => { onAddToCollection(posts, collection.id); setMenu(false); setOpen(false); onClear(); }}>{collection.name}<small>{collection.posts.length}</small></button>)}
              {!collections.some(collection => !collection.system) && <small>No collections yet</small>}
            </div>}
          </div>
          <div className="selection-stack-action-group">
            <button type="button" onClick={() => setShowNewCollection(value => !value)}><span className="miru-symbol">add_box</span>Add selected to new collection</button>
            {showNewCollection && <form className="selection-stack-new-collection" onSubmit={event => { event.preventDefault(); if (!collectionName.trim()) return; onCreateCollection(posts, collectionName.trim()); setCollectionName(""); setMenu(false); setOpen(false); onClear(); }}>
              <input value={collectionName} onChange={event => setCollectionName(event.target.value)} placeholder="Collection name" aria-label="New collection name" />
              <button type="submit" disabled={!collectionName.trim()}>Create</button>
            </form>}
          </div>
          </div>
        </section>
      )}
      <button ref={buttonRef} type="button" className="selection-stack-trigger"
        aria-label={`${posts.length} selected images. Click to view, right-click for actions, drag to move`}
        aria-expanded={open || menu}
        onPointerDown={event => {
          if (event.button !== 0) return;
          const rect = rootRef.current?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
          dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false, clientX: event.clientX, clientY: event.clientY, targetLeft: rect.left, targetTop: rect.top, visualLeft: rect.left, visualTop: rect.top, lastFrameTime: 0 };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          drag.clientX = event.clientX;
          drag.clientY = event.clientY;
          const dx = drag.clientX - drag.startX, dy = drag.clientY - drag.startY;
          if (!drag.moved && Math.hypot(dx, dy) < 4) return;
          drag.moved = true;
          scheduleDragFrame();
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={() => {
          if (suppressClick.current) { suppressClick.current = false; return; }
          setMenu(false); setOpen(value => !value);
        }}
        onContextMenu={event => { event.preventDefault(); event.stopPropagation(); setOpen(false); setMenu(value => !value); }}>
        <svg className="selection-stack-shape" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <path fill="currentColor" d="M39.81 6C45.59 0.76 54.41 0.76 60.19 6C63.13 8.67 67 10.08 70.96 9.92C78.76 9.62 85.51 15.29 86.57 23.02C87.11 26.95 89.16 30.52 92.3 32.95C98.47 37.73 100 46.41 95.84 53.02C93.72 56.37 93.01 60.43 93.85 64.31C95.5 71.93 91.09 79.57 83.66 81.95C79.88 83.16 76.73 85.81 74.88 89.32C71.24 96.23 62.96 99.24 55.73 96.29C52.06 94.79 47.94 94.79 44.27 96.29C37.04 99.24 28.76 96.23 25.12 89.32C23.27 85.81 20.12 83.16 16.34 81.95C8.91 79.57 4.5 71.93 6.15 64.31C6.99 60.43 6.28 56.37 4.16 53.02C0 46.41 1.53 37.73 7.7 32.95C10.84 30.52 12.89 26.95 13.43 23.02C14.49 15.29 21.24 9.62 29.04 9.92C33 10.08 36.87 8.67 39.81 6Z"/>
        </svg>
        <span key={posts.length} className="selection-stack-count">{posts.length}</span>
      </button>
    </div>
  );
}
