import type { RefObject } from "react";
type Props = { searchTags:string[]; tagDraft:string; setTagDraft:(value:string)=>void; inputRef:RefObject<HTMLInputElement>; commitSearchTags:(values:string[])=>void; commitSearchTag:()=>void; removeSearchTag:(index:number)=>void; setSearchTags:(tags:string[])=>void; setQuery:(query:string)=>void; setPage:(page:number)=>void; historyOpen:boolean; setHistoryOpen:(open:boolean)=>void; recentSearches:string[]; changeQuery:(value:string)=>string; setShowForYou:(value:boolean)=>void; setShowFavourites:(value:boolean)=>void; submitSearch:(value?:string)=>void };
export function SearchBar({searchTags,tagDraft,setTagDraft,inputRef,commitSearchTags,commitSearchTag,removeSearchTag,setSearchTags,setQuery,setPage,historyOpen,setHistoryOpen,recentSearches,changeQuery,setShowForYou,setShowFavourites,submitSearch}:Props) {
  return (
<div className="search tag-search">
  <span className="search-icon">⌕</span>

  <div className="search-tag-container">
{searchTags.map((tag, index) => (
  <span className="search-tag" key={`${tag}-${index}`}>
    <button
      className="search-tag-name"
      onClick={() => {
        removeSearchTag(index);
        setTagDraft(tag.replace(/_/g, " "));
        inputRef.current?.focus();
      }}
      title="Edit tag"
    >
      {tag}
    </button>

    <button
      className="search-tag-remove"
      onClick={() => removeSearchTag(index)}
      title={`Remove ${tag}`}
    >
      ×
    </button>
  </span>
))}

    <input
      ref={inputRef}
      value={tagDraft}
      onChange={event => {
        const value = event.target.value;

        if (value.includes(",")) {
          const parts = value.split(",");
          const completed = parts.slice(0, -1);
          const remaining = parts[parts.length - 1];

commitSearchTags(completed);
setTagDraft(remaining);
        } else {
          setTagDraft(value);
        }
      }}
      onKeyDown={event => {
        if (event.key === "Enter") {
          event.preventDefault();

          const tags = [...searchTags, ...tagDraft.split(/[\s,]+/).filter(Boolean)];
          if (tags.length) {
            if (tagDraft.trim()) commitSearchTag();
            submitSearch(tags.join(" "));
            setHistoryOpen(false); setShowForYou(false); setShowFavourites(false); inputRef.current?.blur();
          } else { setHistoryOpen(false); inputRef.current?.blur(); }
        }

        if (
          event.key === "Backspace" &&
          !tagDraft &&
          searchTags.length > 0
        ) {
          removeSearchTag(searchTags.length - 1);
        }

        if (event.key === "Escape") {
          setHistoryOpen(false);
        }
      }}
      onFocus={() => setHistoryOpen(true)}
      placeholder={searchTags.length ? "Add another tag..." : "Search tags..."}
      spellCheck={false}
    />
    <button className="search-submit" aria-label="Search" title="Search" onClick={() => { const tags = [...searchTags, ...tagDraft.split(/[\s,]+/).filter(Boolean)]; if (tagDraft.trim()) commitSearchTag(); submitSearch(tags.join(" ")); setShowForYou(false); setShowFavourites(false); setHistoryOpen(false); }}>⌕</button>
  </div>

  {(searchTags.length > 0 || tagDraft) && (
    <button
      className="clear-search"
      onClick={() => {
        setSearchTags([]);
        setTagDraft("");
        setQuery("");
        setPage(1);
        inputRef.current?.focus();
      }}
      title="Clear search"
    >
      ×
    </button>
  )}

  {historyOpen && recentSearches.length > 0 && (
    <div className="search-history">
      <div className="search-history-heading">RECENT SEARCHES</div>

      {recentSearches.map(search => (
        <button
          key={search}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            const nextQuery = changeQuery(search);
            setShowForYou(false);
            setShowFavourites(false);
            setHistoryOpen(false);
            submitSearch(nextQuery);
          }}
        >
          <span>↺</span>
          {search}
        </button>
      ))}
    </div>
  )}
</div>
  );
}
