import { useRef, useState } from "react";

function normaliseTag(value: string) { return value.trim().toLowerCase().replace(/\s+/g, "_"); }

export function useSearchTags(setQuery: (value: string) => void, setPage: (page: number) => void) {
  const [searchTags, setSearchTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  function commitSearchTags(values: string[]) {
    const next = [...new Set([...searchTags, ...values.map(normaliseTag).filter(Boolean)])];
    setSearchTags(next); setQuery(next.join(" ")); setTagDraft(""); setPage(1);
  }
  function commitSearchTag(value = tagDraft) { commitSearchTags([value]); }
  function removeSearchTag(index: number) {
    const next = searchTags.filter((_, i) => i !== index);
    setSearchTags(next); setQuery(next.join(" ")); setPage(1);
  }
  function changeQuery(value: string) {
    const tags = [...new Set(value.split(/[\s,]+/).map(normaliseTag).filter(Boolean))];
    const next = tags.join(" ");
    setSearchTags(tags); setTagDraft(""); setQuery(next); setPage(1);
    return next;
  }

  return { searchTags, setSearchTags, tagDraft, setTagDraft, searchInputRef, commitSearchTags, commitSearchTag, removeSearchTag, changeQuery };
}
