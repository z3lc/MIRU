import { useEffect, useState } from "react";
import type { BooruPost } from "../booru";
import type { Settings } from "../types/settings";
import { Gallery } from "./Gallery";
import { GallerySortControl } from "./GallerySortControl";
import { GalleryPagination } from "./GalleryPagination";
import type { GallerySortMode } from "../hooks/useGalleryPosts";
import type { SearchPagination } from "../booru";

type Props = { libraryTools: React.ReactNode; selectedKeys: string[]; toggleSelect: (post:BooruPost)=>void; onStackPost?: (post:BooruPost)=>void; stackKeys?: string[]; availableSources:string[]; validationMessage:string; source:string; settings:Settings; errors:string[]; loading:boolean; posts:BooruPost[]; visiblePosts:BooruPost[]; showFavourites:boolean; showForYou:boolean; showFollowing:boolean; recommendationQueries:string[]; query:string; page:number; changeSource:(source:string)=>void; imageFor:(post:BooruPost)=>string; openContextMenu:(event:React.MouseEvent,post:BooruPost)=>void; openContextMenuAt:(x:number,y:number,post:BooruPost)=>void; setSelected:(post:BooruPost|null)=>void; toggleFavourite:(post:BooruPost)=>void; favourites:string[]; saved:string[]; sortMode:GallerySortMode; setSortMode:(mode:GallerySortMode)=>void; pagination:SearchPagination; knownPages:number[]; navigateToPage:(page:number)=>void };
const FAVOURITES_PAGE_SIZE = 24;

export function GalleryPage({libraryTools,selectedKeys,toggleSelect,onStackPost,stackKeys,availableSources,validationMessage,source,settings,errors,loading,posts,visiblePosts,showFavourites,showForYou,showFollowing,recommendationQueries,query,page,changeSource,imageFor,openContextMenu,openContextMenuAt,setSelected,toggleFavourite,favourites,saved,sortMode,setSortMode,pagination,knownPages,navigateToPage}:Props) {
  const [favouritesPage, setFavouritesPage] = useState(1);
  const enabledSources = availableSources.filter(name => settings.sources[name]);
  const selectedSources = source === "All" ? enabledSources : source.split("|");
  const allSelected = enabledSources.length > 0 && enabledSources.every(name => selectedSources.includes(name));
  const favouritesPageCount = Math.max(1, Math.ceil(visiblePosts.length / FAVOURITES_PAGE_SIZE));
  const pagePosts = showFavourites
    ? visiblePosts.slice((favouritesPage - 1) * FAVOURITES_PAGE_SIZE, favouritesPage * FAVOURITES_PAGE_SIZE)
    : visiblePosts;

  useEffect(() => {
    setFavouritesPage(1);
  }, [showFavourites, visiblePosts.length]);

  useEffect(() => {
    if (favouritesPage > favouritesPageCount) setFavouritesPage(favouritesPageCount);
  }, [favouritesPage, favouritesPageCount]);

  return (
    <>
<div className="gallery-toolbar">
<nav
  className="source-bar"
  aria-label="Booru sources"
  onWheel={(event) => {
    const bar = event.currentTarget;
    if (bar.scrollWidth > bar.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      bar.scrollLeft += event.deltaY;
    }
  }}
>
            <button
              className={allSelected ? "source active" : "source"}
              onClick={() => changeSource("All")}
            >
              All
            </button>

            {availableSources.filter(name => settings.sources[name]).map(name => (
              <button
                key={name}
                className={selectedSources.includes(name) ? "source active" : "source"}
                onClick={() => changeSource(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="gallery-toolbar-actions">{libraryTools}{!showFavourites && <GallerySortControl value={sortMode} onChange={setSortMode} />}</div>
          </div>

          {(errors.length > 0 || validationMessage) && (
            <div className="errors">
              {validationMessage && <span>{validationMessage}</span>}{errors.map((error, i) => (
                <span key={i}>{error}</span>
              ))}
            </div>
          )}

          {loading && posts.length === 0 && (
            <div className="loading">
              <span className="spinner" role="status" aria-label="Loading" />
            </div>
          )}

          {!loading && errors.length === 0 && !validationMessage && visiblePosts.length === 0 && (
<div className="empty">
  {showFavourites
    ? "No favourites saved yet."
    : showFollowing
      ? "No posts from followed artists yet."
: showForYou
  ? recommendationQueries.length > 0
    ? "Couldn't find anything from your search interests."
    : "Not enough activity for recommendations yet."
        : query
        ? "No results. Try a broader search."
        : "Nothing here yet. Search for something."}
</div>
          )}

          {showForYou && recommendationQueries.length > 0 && (
            <section className="recommendation-tags" aria-label="Tags used for For You recommendations">
              <span>Based on</span>
              <div>{recommendationQueries.map(tag => <span className="search-tag recommendation-tag" key={tag}>{tag.startsWith("user:") ? <span className="miru-symbol" style={{ fontSize: 12 }} aria-hidden="true">person</span> : <span className="miru-symbol" style={{ fontSize: 12 }} aria-hidden="true">tag</span>}{tag}</span>)}</div>
            </section>
          )}

          <Gallery
            posts={pagePosts}
            favourites={favourites}
            saved={saved}
            settings={settings}
            imageFor={imageFor}
            openContextMenu={openContextMenu}
            openContextMenuAt={openContextMenuAt}
            setSelected={setSelected}
            toggleFavourite={toggleFavourite}
            selectedKeys={selectedKeys}
            toggleSelect={toggleSelect}
            onStackPost={onStackPost}
            stackKeys={stackKeys}
          />

            {showFavourites && favouritesPageCount > 1 && (
              <>
                <GalleryPagination
                  page={favouritesPage}
                  loading={false}
                  pagination={{ page: favouritesPage, totalPages: favouritesPageCount, hasMore: favouritesPage < favouritesPageCount, hasResults: pagePosts.length > 0, endReached: favouritesPage >= favouritesPageCount }}
                  knownPages={Array.from({ length: favouritesPageCount }, (_, index) => index + 1)}
                  navigateToPage={setFavouritesPage}
                />
                <p className="pagination-total" style={{ textAlign: "center" }}>{visiblePosts.length} favourites</p>
              </>
            )}
            {!showFavourites && (posts.length > 0 || page > 1) && <GalleryPagination page={page} loading={loading} pagination={pagination} knownPages={knownPages} navigateToPage={navigateToPage} />}
  </>
  );
}
