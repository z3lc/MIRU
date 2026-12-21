import { useEffect, useState } from "react";

export type SearchTab = {
  id: string;
  name: string;
  query: string;
  searchTags: string[];
  tagDraft: string;
  source: string;
  page: number;
};

type StoredTabs = { tabs: SearchTab[]; activeTabId: string | null };

function makeTab(index: number): SearchTab {
  return { id: `tab-${Date.now()}-${index}`, name: `Tab ${index}`, query: "", searchTags: [], tagDraft: "", source: "All", page: 1 };
}

function readTabs(): StoredTabs {
  try {
    const stored = JSON.parse(localStorage.getItem("miru-search-tabs") || "null") as StoredTabs | null;
    if (stored?.tabs?.length) {
      const tabs = stored.tabs
        .filter(tab => tab && typeof tab.id === "string" && typeof tab.name === "string")
        .map((tab, index) => ({
          id: tab.id,
          name: tab.name || `Tab ${index + 1}`,
          query: typeof tab.query === "string" ? tab.query : "",
          searchTags: Array.isArray(tab.searchTags) ? tab.searchTags.filter((tag): tag is string => typeof tag === "string") : [],
          tagDraft: typeof tab.tagDraft === "string" ? tab.tagDraft : "",
          source: typeof tab.source === "string" ? tab.source : "All",
          page: Number.isInteger(tab.page) && tab.page > 0 ? tab.page : 1,
        }));
      if (tabs.length) return { tabs, activeTabId: stored.activeTabId === null ? null : tabs.some(tab => tab.id === stored.activeTabId) ? stored.activeTabId : tabs[0].id };
    }
  } catch { /* Start with a clean tab when stored data is invalid. */ }
  const first = makeTab(1);
  return { tabs: [first], activeTabId: null };
}

export function useSearchTabs() {
  const [stored, setStored] = useState<StoredTabs>(readTabs);
  const { tabs, activeTabId } = stored;

  useEffect(() => {
    try { localStorage.setItem("miru-search-tabs", JSON.stringify(stored)); }
    catch (error) { console.warn("MIRU could not save search tabs:", error); }
  }, [stored]);

  function updateActiveTab(patch: Partial<Omit<SearchTab, "id" | "name">>) {
    setStored(current => ({
      ...current,
      tabs: current.tabs.map(tab => tab.id === current.activeTabId ? { ...tab, ...patch } : tab),
    }));
  }

  function selectHome() { setStored(current => ({ ...current, activeTabId: null })); }

  function selectTab(id: string) {
    if (tabs.some(tab => tab.id === id)) setStored(current => ({ ...current, activeTabId: id }));
  }

  function createTab() {
    if (tabs.length >= 12) return;
    const nextIndex = tabs.reduce((highest, tab) => Math.max(highest, Number(tab.name.match(/^Tab (\d+)$/)?.[1] ?? 0)), 0) + 1;
    const tab = makeTab(nextIndex);
    setStored(current => ({ tabs: [...current.tabs, tab], activeTabId: tab.id }));
  }

  function closeTab(id: string) {
    setStored(current => {
      if (current.tabs.length <= 1) return current;
      const index = current.tabs.findIndex(tab => tab.id === id);
      if (index < 0) return current;
      const nextTabs = current.tabs.filter(tab => tab.id !== id);
      const nextActive = current.activeTabId === id
        ? nextTabs[Math.max(0, Math.min(index - 1, nextTabs.length - 1))].id
        : current.activeTabId;
      return { tabs: nextTabs, activeTabId: nextActive };
    });
  }

  return { tabs, activeTabId, updateActiveTab, selectHome, selectTab, createTab, closeTab };
}
