import { useEffect, useRef, useState } from "react";
import type { BooruPost } from "../booru";
import type { FavouriteCollection } from "../hooks/useLibraryTools";
import { postKey } from "../lib/media";

type Props = {
  posts: BooruPost[];
  imageFor: (post: BooruPost) => string;
  onClear: () => void;
  onSaveToFile: (posts: BooruPost[]) => Promise<void>;
  onSaveToPhotoPrism: (posts: BooruPost[]) => Promise<void>;
  collections: FavouriteCollection[];
  onAddToCollection: (posts: BooruPost[], collectionId: string) => void;
  onCreateCollection: (posts: BooruPost[], name: string) => void;
};

export function SelectionStack({ posts, imageFor, onClear, onSaveToFile, onSaveToPhotoPrism, collections, onAddToCollection, onCreateCollection }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [showCollections, setShowCollections] = useState(false);
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);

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
    if (!posts.length) { setOpen(false); setMenu(false); setPosition(null); }
  }, [posts.length]);

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (drag.moved) {
      const root = rootRef.current;
      const rect = root?.getBoundingClientRect();
      const width = root?.offsetWidth ?? 58;
      const height = root?.offsetHeight ?? 58;
      const x = Math.max(8, Math.min(window.innerWidth - width - 8, rect?.left ?? drag.left + dx));
      const y = Math.max(8, Math.min(window.innerHeight - height - 8, rect?.top ?? drag.top + dy));
      if (root) root.style.transform = "";
      setPosition({ x, y });
      suppressClick.current = true;
    }
  };

  if (!posts.length) return null;

  const run = async (action: () => Promise<void>) => {
    setMenu(false);
    setOpen(false);
    try { await action(); onClear(); }
    catch (error) { console.error("MIRU selection action failed:", error); }
  };

  return (
    <div ref={rootRef} className={`selection-stack ${open ? "is-open" : ""} ${menu ? "is-menu-open" : ""}`}
      style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}>
      {open && (
        <section className="selection-stack-list-menu" aria-label="Selected images">
          <header><strong>{posts.length} selected</strong><button type="button" onClick={onClear}>Clear selection</button></header>
          <div className="selection-stack-list-items">
            {posts.map((post, index) => <div className="selection-stack-list-item" key={postKey(post)}>
              <img src={imageFor(post)} alt="" draggable={false} /><span>#{post.id}</span><small>{index + 1}</small>
            </div>)}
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
          const rect = event.currentTarget.getBoundingClientRect();
          dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
          if (!drag.moved && Math.hypot(dx, dy) < 4) return;
          drag.moved = true;
          if (rootRef.current) rootRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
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
        <span className="selection-stack-count">{posts.length}</span>
      </button>
    </div>
  );
}
