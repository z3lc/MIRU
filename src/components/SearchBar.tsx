import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { getTagSuggestions, getUserSuggestions, type TagSuggestion } from "../booru";
import type { SavedSearch } from "../hooks/useLibraryTools";

type Props = {
  source: string;
  autocompleteSources: string[];
  searchTags: string[];
  tagDraft: string;
  setTagDraft: (value: string) => void;
  inputRef: RefObject<HTMLInputElement>;
  commitSearchTags: (values: string[]) => void;
  commitSearchTag: () => void;
  removeSearchTag: (index: number) => void;
  setSearchTags: (tags: string[]) => void;
  setQuery: (query: string) => void;
  setPage: (page: number) => void;
  historyOpen: boolean;
  setHistoryOpen: (open: boolean) => void;
  recentSearches: string[];
  removeRecentSearch: (value: string) => void;
  favouriteTags: string[];
  addFavouriteTag: (tag: string) => void;
  removeFavouriteTag: (tag: string) => void;
  savedSearches: SavedSearch[];
  saveCurrentSearch: () => void;
  removeSavedSearch: (id: string) => void;
  runSavedSearch: (query: string, source: string) => void;
  changeQuery: (value: string) => string;
  setShowForYou: (value: boolean) => void;
  setShowFavourites: (value: boolean) => void;
  setShowFollowing: (value: boolean) => void;
  submitSearch: (value?: string) => void;
};

function splitSearchTokens(value: string): string[] {
  const tokens: string[] = [];
  let token = "";
  let quoted = false;
  for (const character of value) {
    if (character === '"') {
      quoted = !quoted;
      token += character;
    } else if (!quoted && (character === "," || /\s/.test(character))) {
      if (token) tokens.push(token);
      token = "";
    } else {
      token += character;
    }
  }
  if (token) tokens.push(token);
  return tokens;
}

function splitAtLastUnquotedComma(value: string): { completed: string[]; remainder: string } | null {
  let quoted = false;
  let lastComma = -1;
  for (let index = 0; index < value.length; index++) {
    if (value[index] === '"') quoted = !quoted;
    else if (value[index] === "," && !quoted) lastComma = index;
  }
  return lastComma < 0 ? null : {
    completed: splitSearchTokens(value.slice(0, lastComma)),
    remainder: value.slice(lastComma + 1),
  };
}

function categoryLabel(category?: string | null) {
  if (!category) return "";
  const labels: Record<string, string> = {
    "0": "general",
    "1": "artist",
    "3": "copyright",
    "4": "character",
    "5": "meta",
  };
  return labels[category] ?? category;
}

export function SearchBar({
  source, autocompleteSources, searchTags, tagDraft, setTagDraft, inputRef, commitSearchTags,
  commitSearchTag, removeSearchTag, setSearchTags, setQuery, setPage,
  historyOpen, setHistoryOpen, recentSearches, removeRecentSearch, favouriteTags, addFavouriteTag, removeFavouriteTag, savedSearches, saveCurrentSearch, removeSavedSearch, runSavedSearch, changeQuery, setShowForYou,
  setShowFavourites, setShowFollowing, submitSearch,
}: Props) {
  const searchRef = useRef<HTMLDivElement>(null);
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([]);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState("");
  const [favouriteTagDraft, setFavouriteTagDraft] = useState("");
  const requestSequence = useRef(0);
  const draftParts = splitSearchTokens(tagDraft);
  const currentToken = draftParts[draftParts.length - 1] ?? "";
  const selectedSourceNames = source === "All" ? autocompleteSources : source.split("|");
  const autocompleteSource = selectedSourceNames.length > 1 ? selectedSourceNames.join("|") : selectedSourceNames[0] ?? "";
  const userMode = /^(?:user|profile):/i.test(currentToken);
  const artistMode = /^(?:artist|art):/i.test(currentToken);
  const userPrefix = currentToken.toLowerCase().startsWith("profile:") ? "profile:" : "user:";
  const autocompleteQuery = userMode || artistMode ? currentToken.slice(currentToken.indexOf(":") + 1) : currentToken;

  useEffect(() => {
    function handleOutsidePointer(event: PointerEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setHistoryOpen(false);
        setSuggestions([]);
        inputRef.current?.blur();
      }
    }
    document.addEventListener("pointerdown", handleOutsidePointer);
    return () => document.removeEventListener("pointerdown", handleOutsidePointer);
  }, [inputRef, setHistoryOpen]);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    if (userMode || artistMode ? autocompleteQuery.length < 2 : currentToken.length < 3) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      setSuggestionsError("");
      setActiveSuggestion(0);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
      setSuggestionsError("");
      try {
        const contextTags = [...searchTags, ...draftParts.slice(0, -1)];
        const results = userMode
          ? (await getUserSuggestions(selectedSourceNames.includes("Danbooru") ? "Danbooru" : autocompleteSource, autocompleteQuery)).map(user => ({ name: `${userPrefix}${user.name}`, category: "user" }))
          : artistMode
            ? (await getTagSuggestions(autocompleteSource, autocompleteQuery, contextTags)).map(tag => ({ ...tag, name: `artist:${tag.name}`, category: "1" }))
            : await getTagSuggestions(autocompleteSource, currentToken, contextTags);
        if (!cancelled && requestId === requestSequence.current) {
          setSuggestions(results);
          setActiveSuggestion(0);
        }
      } catch (error) {
        console.error("[MIRU autocomplete]", source, currentToken, error);
        if (!cancelled && requestId === requestSequence.current) {
          setSuggestions([]);
          setSuggestionsError(String(error));
        }
      } finally {
        if (!cancelled && requestId === requestSequence.current) setSuggestionsLoading(false);
      }
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [source, autocompleteSource, selectedSourceNames.join("|"), currentToken, userMode, artistMode, autocompleteQuery, searchTags.join(" "), draftParts.slice(0, -1).join(" ")]);

  function chooseSuggestion(suggestion: TagSuggestion) {
    const precedingTags = draftParts.slice(0, -1);
    if (suggestion.category === "user") {
      setTagDraft([...precedingTags, suggestion.name].join(" "));
      setActiveSuggestion(0);
      setHistoryOpen(true);
      inputRef.current?.focus();
      return;
    }
    commitSearchTags([...precedingTags, suggestion.name]);
    setSuggestions([]);
    setActiveSuggestion(0);
    setHistoryOpen(false);
    inputRef.current?.focus();
  }

  const showRecentSearches = historyOpen && !currentToken && (recentSearches.length > 0 || savedSearches.length > 0 || favouriteTags.length > 0);

  return (
    <div className="search tag-search" ref={searchRef}>
      <span className="miru-symbol search-icon" aria-hidden="true">search</span>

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
              {tag.toLowerCase().startsWith("user:") ? <span className="miru-symbol" style={{ fontSize: 12 }} aria-hidden="true">person</span> : <span className="miru-symbol" style={{ fontSize: 12 }} aria-hidden="true">tag</span>}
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
            const commaSplit = splitAtLastUnquotedComma(value);
            if (commaSplit) {
              commitSearchTags(commaSplit.completed);
              setTagDraft(commaSplit.remainder);
            } else {
              setTagDraft(value);
            }
          }}
          onKeyDown={event => {
            if (event.key === "ArrowDown" && suggestions.length) {
              event.preventDefault();
              setActiveSuggestion(index => (index + 1) % suggestions.length);
              return;
            }
            if (event.key === "ArrowUp" && suggestions.length) {
              event.preventDefault();
              setActiveSuggestion(index => (index - 1 + suggestions.length) % suggestions.length);
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              if (suggestions.length && activeSuggestion < suggestions.length) {
                chooseSuggestion(suggestions[activeSuggestion]);
                return;
              }
              const tags = [...searchTags, ...splitSearchTokens(tagDraft)];
              if (tags.length) {
                if (tagDraft.trim()) commitSearchTag();
                submitSearch(tags.join(" "));
                setHistoryOpen(false);
                setShowForYou(false);
                setShowFavourites(false);
                setShowFollowing(false);
                inputRef.current?.blur();
              } else {
                setHistoryOpen(false);
                inputRef.current?.blur();
              }
            }
            if (event.key === "Backspace" && !tagDraft && searchTags.length > 0) {
              removeSearchTag(searchTags.length - 1);
            }
            if (event.key === "Escape") {
              setSuggestions([]);
              setHistoryOpen(false);
            }
          }}
          onFocus={() => setHistoryOpen(true)}
          placeholder={searchTags.length ? "Add another tag..." : "Search for: tags, score:>50, user:..."}
          spellCheck={false}
          autoComplete="off"
        />

        <button
          className="search-submit"
          aria-label="Search"
          title="Search"
          onClick={() => {
            const tags = [...searchTags, ...splitSearchTokens(tagDraft)];
            if (tagDraft.trim()) commitSearchTag();
            submitSearch(tags.join(" "));
            setShowForYou(false);
            setShowFavourites(false);
            setShowFollowing(false);
            setHistoryOpen(false);
            setSuggestions([]);
          }}
        >
          <span className="miru-symbol" aria-hidden="true">arrow_forward</span>
        </button>
      </div>

      {historyOpen && (suggestions.length > 0 || userMode || artistMode) && (
        <section className="search-panel-section autocomplete-section">
          <div className="search-panel-heading">{userMode ? "USERS" : artistMode ? "ARTIST TAGS" : "TAGS"}</div>
          <div className="tag-autocomplete" role="listbox" aria-label={userMode ? "User suggestions" : artistMode ? "Artist tag suggestions" : "Tag suggestions"}>
          {userMode && suggestions.length === 0 && !suggestionsLoading && <div className="tag-autocomplete-status">{selectedSourceNames.includes("All") || selectedSourceNames.includes("Danbooru") ? "Type at least two characters of a Danbooru username." : "Switch to All or Danbooru to search users."}</div>}
          {artistMode && suggestions.length === 0 && !suggestionsLoading && <div className="tag-autocomplete-status">Looking for matching artist tags across the selected sources.</div>}
          {suggestions.map((suggestion, index) => (
            <button
              key={suggestion.name}
              type="button"
              role="option"
              aria-selected={index === activeSuggestion}
              className={`tag-suggestion${index === activeSuggestion ? " active" : ""}`}
              onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActiveSuggestion(index)}
              onClick={() => chooseSuggestion(suggestion)}
            >
              <span className="tag-suggestion-name"><span className="tag-suggestion-icon">{suggestion.category === "user" ? <span className="miru-symbol" style={{ fontSize: 13 }} aria-hidden="true">person</span> : <span className="miru-symbol" style={{ fontSize: 13 }} aria-hidden="true">tag</span>}</span>{suggestion.name}</span>
              {suggestion.category === "user" ? <span className="tag-suggestion-category">Danbooru user · press comma to confirm</span> : suggestion.count != null && (
                <span className="tag-suggestion-count">
                  {suggestion.count.toLocaleString()} {suggestion.count === 1 ? "post" : "posts"}
                </span>
              )}
              {suggestion.providers?.length ? (
                <span className="tag-suggestion-category">{suggestion.providers.join(", ")}</span>
              ) : suggestion.category !== "user" && categoryLabel(suggestion.category) ? (
                <span className="tag-suggestion-category">{categoryLabel(suggestion.category)}</span>
              ) : null}
            </button>
          ))}
          </div>
        </section>
      )}
      {historyOpen && suggestionsLoading && (userMode || artistMode ? autocompleteQuery.length >= 2 : currentToken.length >= 3) && suggestions.length === 0 && (
        <div className="tag-autocomplete-status">Looking for {userMode ? "users" : artistMode ? "artist tags" : "tags"}…</div>
      )}
      {historyOpen && suggestionsError && (userMode || artistMode ? autocompleteQuery.length >= 2 : autocompleteQuery.length >= 3) && (
        <div className="tag-autocomplete-status" role="status">Autocomplete failed: {suggestionsError}</div>
      )}

      {(searchTags.length > 0 || tagDraft) && (
        <button
          className="clear-search"
          onClick={() => {
            setSearchTags([]);
            setTagDraft("");
            setQuery("");
            setPage(1);
            setSuggestions([]);
            inputRef.current?.focus();
          }}
          title="Clear search"
        >
          ×
        </button>
      )}

      {showRecentSearches && (
        <section className="search-panel-section search-history">
          <div className="search-panel-heading">RECENT SEARCHES</div>
          <div className="search-history-chips">
            {recentSearches.slice(0, 3).map(search => (
              <div className="recent-search-item" key={search}>
                <button className="search-tag recent-search-chip" title={search} onMouseDown={event => event.preventDefault()} onClick={() => {
                  const nextQuery = changeQuery(search);
                  setShowForYou(false); setShowFavourites(false); setHistoryOpen(false); submitSearch(nextQuery);
                }}>
                  <span aria-hidden="true">↺</span>{search}
                </button>
                <button type="button" className="recent-search-remove" aria-label={`Remove ${search} from search history`} title="Remove from history" onMouseDown={event => event.preventDefault()} onClick={event => {
                  event.stopPropagation(); removeRecentSearch(search);
                }}><span className="miru-symbol" style={{ fontSize: 12 }} aria-hidden="true">close</span></button>
              </div>
            ))}
          </div>
          <div className="search-panel-heading favourite-tags-heading">SAVED SEARCHES <button className="search-save-current" onMouseDown={event => event.preventDefault()} onClick={saveCurrentSearch}>＋ Save current</button></div>
          <div className="search-saved-list">{savedSearches.slice(0, 3).map(item => <div key={item.id}><button onMouseDown={event => event.preventDefault()} onClick={() => { runSavedSearch(item.query, item.source); setHistoryOpen(false); }}>{item.name}<small>{item.source} · {item.query}</small></button><button onMouseDown={event => event.preventDefault()} onClick={() => removeSavedSearch(item.id)} aria-label="Remove saved search">×</button></div>)}</div>
          <div className="search-panel-heading favourite-tags-heading">FAVOURITE TAGS</div>
          <form className="search-favourite-tag-add" onSubmit={event => { event.preventDefault(); addFavouriteTag(favouriteTagDraft); setFavouriteTagDraft(""); }}>
            <input value={favouriteTagDraft} onChange={event => setFavouriteTagDraft(event.target.value)} placeholder="Add a favourite tag…" />
            <button type="submit" disabled={!favouriteTagDraft.trim()}>＋</button>
          </form>
          <div className="search-favourite-tags">{favouriteTags.map(tag => <span key={tag}><button className="search-tag" onMouseDown={event => event.preventDefault()} onClick={() => { const nextQuery = changeQuery([...searchTags, tag].join(" ")); setShowForYou(false); setShowFavourites(false); setHistoryOpen(false); submitSearch(nextQuery); }}>{tag}</button><button aria-label={`Remove ${tag}`} onMouseDown={event => event.preventDefault()} onClick={() => removeFavouriteTag(tag)}>×</button></span>)}</div>
        </section>
      )}
    </div>
  );
}
