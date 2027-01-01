import { useEffect, useState } from "react";
import type { BooruPost } from "../booru";
import type { FavouriteCollection } from "../hooks/useLibraryTools";
import type { Settings } from "../types/settings";
import { Gallery } from "./Gallery";
import { GalleryPagination } from "./GalleryPagination";

const COLLECTION_PAGE_SIZE = 60;

type Props = {
  collections: FavouriteCollection[];
  imageFor: (post: BooruPost) => string;
  onOpenPost: (post: BooruPost, collectionPosts: BooruPost[]) => void;
  onRemoveCollection: (id: string) => void;
  onRemovePost: (id: string, post: BooruPost) => void;
  settings: Settings;
  favourites: string[];
  saved: string[];
  toggleFavourite: (post: BooruPost) => void;
  openContextMenu: (event: React.MouseEvent, post: BooruPost, collectionId?: string) => void;
  openContextMenuAt: (x: number, y: number, post: BooruPost, collectionId?: string) => void;
  selectedKeys: string[];
  toggleSelect: (post: BooruPost) => void;
  onStackPost?: (post: BooruPost) => void;
  stackKeys?: string[];
};

export function CollectionsPage({ collections, imageFor, onOpenPost, onRemoveCollection, onRemovePost, settings, favourites, saved, toggleFavourite, openContextMenu, openContextMenuAt, selectedKeys, toggleSelect, onStackPost, stackKeys }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FavouriteCollection | null>(null);
  const [page, setPage] = useState(1);
  const active = collections.find(item => item.id === activeId);
  const posts = active?.posts ?? [];
  const pageCount = Math.max(1, Math.ceil(posts.length / COLLECTION_PAGE_SIZE));
  const pagePosts = posts.slice((page - 1) * COLLECTION_PAGE_SIZE, page * COLLECTION_PAGE_SIZE);

  useEffect(() => { setPage(1); }, [activeId]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);
  useEffect(() => {
    if (!pendingDelete) return;
    const dismiss = (event: KeyboardEvent) => { if (event.key === "Escape") setPendingDelete(null); };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [pendingDelete]);

  return <section className="collections-page">
    <header className="collections-heading">
      <div>
        <h1>{active ? active.name : "Collections"}</h1>
        <p>{active ? `${active.posts.length} images` : "Your saved images and collections."}</p>
      </div>
      {active && <button type="button" onClick={() => setActiveId(null)}><span className="miru-symbol">arrow_back</span> All collections</button>}
    </header>
    {active ? <>
      <Gallery
        posts={pagePosts}
        favourites={favourites}
        saved={saved}
        settings={settings}
        imageFor={imageFor}
        openContextMenu={(event, post) => openContextMenu(event, post, active.system ? undefined : active.id)}
        openContextMenuAt={(x, y, post) => openContextMenuAt(x, y, post, active.system ? undefined : active.id)}
        collectionId={active.system ? undefined : active.id}
        setSelected={post => { if (post) onOpenPost(post, posts); }}
        toggleFavourite={toggleFavourite}
        selectedKeys={selectedKeys}
        toggleSelect={toggleSelect}
        onStackPost={onStackPost} stackKeys={stackKeys}
        onRemovePost={post => onRemovePost(active.id, post)}
      />
      {pageCount > 1 && <>
        <GalleryPagination
          page={page}
          loading={false}
          pagination={{ page, totalPages: pageCount, hasMore: page < pageCount, hasResults: pagePosts.length > 0, endReached: page >= pageCount }}
          knownPages={Array.from({ length: pageCount }, (_, index) => index + 1)}
          navigateToPage={setPage}
        />
        <p className="pagination-total" style={{ textAlign: "center" }}>{posts.length} images</p>
      </>}
      {!posts.length && <p className="collections-empty">This collection is empty. Right-click an image in the gallery to add it.</p>}
    </> : <div className="collections-card-grid">
      {collections.map(collection => {
        const preview = collection.posts.slice(0, 4);
        const extra = Math.max(0, collection.posts.length - 4);
        return <button className="collection-card" key={collection.id} onClick={() => setActiveId(collection.id)}>
          <div className="collection-card-preview">
            {preview.length ? preview.map(post => <img key={post.source + ":" + post.id} loading="lazy" src={imageFor(post)} alt="" />) : <span className="miru-symbol">collections</span>}
            {extra > 0 && <span className="collection-card-overflow">+{extra}</span>}
          </div>
          <div className="collection-card-info"><strong>{collection.name}</strong><span>{collection.posts.length} {collection.posts.length === 1 ? "image" : "images"}</span></div>
          {!collection.system && <span className="collection-card-delete" onClick={event => { event.stopPropagation(); setPendingDelete(collection); }} role="button" aria-label={`Delete ${collection.name}`}>×</span>}
        </button>;
      })}
      {!collections.length && <p className="collections-empty">No collections yet. Right-click an image in the gallery to create one.</p>}
    </div>}
    {pendingDelete && <div className="settings-backdrop warning-backdrop collection-delete-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPendingDelete(null); }}>
      <section className="warning-panel" role="alertdialog" aria-modal="true" aria-labelledby="collection-delete-title" aria-describedby="collection-delete-description">
        <div className="warning-heading">
          <span className="warning-icon miru-symbol" aria-hidden="true">delete</span>
          <div>
            <span className="warning-eyebrow">COLLECTION</span>
            <h2 id="collection-delete-title">Delete collection?</h2>
          </div>
        </div>
        <p id="collection-delete-description">“{pendingDelete.name}” will be deleted from your library. The images themselves will not be deleted.</p>
        <div className="warning-actions">
          <button className="secondary-button" autoFocus onClick={() => setPendingDelete(null)}>No, keep it</button>
          <button className="primary-button" onClick={() => { onRemoveCollection(pendingDelete.id); setPendingDelete(null); }}>Yes, delete</button>
        </div>
      </section>
    </div>}
  </section>;
}
