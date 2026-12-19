import { SOURCES, type BooruPost } from "../booru";
import type { Settings } from "../types/settings";
import { Gallery } from "./Gallery";

type Props = { source:string; settings:Settings; errors:string[]; loading:boolean; posts:BooruPost[]; visiblePosts:BooruPost[]; showFavourites:boolean; showForYou:boolean; recommendationQueries:string[]; query:string; page:number; setPage:(updater:number|((page:number)=>number))=>void; changeSource:(source:string)=>void; imageFor:(post:BooruPost)=>string; openContextMenu:(event:React.MouseEvent,post:BooruPost)=>void; setSelected:(post:BooruPost|null)=>void; toggleFavourite:(post:BooruPost)=>void; favourites:string[]; saved:string[] };
export function GalleryPage({source,settings,errors,loading,posts,visiblePosts,showFavourites,showForYou,recommendationQueries,query,page,setPage,changeSource,imageFor,openContextMenu,setSelected,toggleFavourite,favourites,saved}:Props) {
  return (
    <>
<nav className="source-bar">
            <button
              className={source === "All" ? "source active" : "source"}
              onClick={() => changeSource("All")}
            >
              All
            </button>

            {SOURCES.filter(name => settings.sources[name]).map(name => (
              <button
                key={name}
                className={source === name ? "source active" : "source"}
                onClick={() => changeSource(name)}
              >
                {name}
              </button>
            ))}
          </nav>

          {errors.length > 0 && (
            <div className="errors">
              {errors.map((error, i) => (
                <span key={i}>{error}</span>
              ))}
            </div>
          )}

          {loading && posts.length === 0 && (
            <div className="loading">
              <span className="spinner" />
            </div>
          )}

          {!loading && visiblePosts.length === 0 && (
<div className="empty">
  {showFavourites
    ? "No favourites saved yet."
: showForYou
  ? recommendationQueries.length > 0
    ? "Couldn't find anything from your search interests."
    : "Search for a few things first. MIRU will learn what you like."
      : query
        ? "Nothing found. Try another search."
        : "Nothing here yet. Search for something."}
</div>
          )}

          <Gallery
            posts={visiblePosts}
            favourites={favourites}
            saved={saved}
            settings={settings}
            imageFor={imageFor}
            openContextMenu={openContextMenu}
            setSelected={setSelected}
            toggleFavourite={toggleFavourite}
          />

            {!showFavourites && posts.length > 0 && (
            <footer className="pagination">
              <button
                disabled={page <= 1 || loading}
                onClick={() =>
                  setPage(current => Math.max(1, current - 1))
                }
              >
                ←
              </button>

              <span>{page}</span>

              <button
                disabled={loading || posts.length < 30}
                onClick={() => setPage(current => current + 1)}
              >
                →
              </button>
            </footer>
          )}
  </>
  );
}
