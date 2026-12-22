import { useEffect, useState } from "react";

export type SearchTab = {
  id: string; name: string; query: string; searchTags: string[]; tagDraft: string; source: string; page: number;
};
type StoredTabs = { tabs: SearchTab[]; activeTabId: string | null };
const STORAGE_KEY = "miru-search-tabs";
function makeTab(index: number): SearchTab {
  return { id: `tab-${Date.now()}-${index}`, name: `Tab ${index}`, query: "", searchTags: [], tagDraft: "", source: "All", page: 1 };
}
function readTabs(): StoredTabs {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as StoredTabs | null;
    if (stored?.tabs?.length) {
      const tabs = stored.tabs.filter(tab => tab && typeof tab.id === "string" && typeof tab.name === "string").map((tab,index)=>({
        id:tab.id,name:tab.name||`Tab ${index+1}`,query:typeof tab.query==="string"?tab.query:"",
        searchTags:Array.isArray(tab.searchTags)?tab.searchTags.filter((tag):tag is string=>typeof tag==="string"):[],
        tagDraft:typeof tab.tagDraft==="string"?tab.tagDraft:"",source:typeof tab.source==="string"?tab.source:"All",
        page:Number.isInteger(tab.page)&&tab.page>0?tab.page:1
      }));
      if(tabs.length) return {tabs,activeTabId:typeof stored.activeTabId==="string"&&tabs.some(tab=>tab.id===stored.activeTabId)?stored.activeTabId:stored.activeTabId===null?null:tabs[0].id};
    }
  } catch { /* Start with a clean tab when stored data is invalid. */ }
  return {tabs:[makeTab(1)],activeTabId:null};
}
export function useSearchTabs() {
  const [stored,setStored]=useState<StoredTabs>(readTabs);
  const [remoteRevision,setRemoteRevision]=useState(0);
  const {tabs,activeTabId}=stored;
  function commit(next:StoredTabs) {
    try {
      localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
      window.dispatchEvent(new Event("miru-server-local-change"));
    } catch(error) { console.warn("MIRU could not save search tabs:",error); }
    setStored(next);
  }
  useEffect(()=>{
    if(!localStorage.getItem(STORAGE_KEY)) {
      localStorage.setItem(STORAGE_KEY,JSON.stringify(stored));
      window.dispatchEvent(new Event("miru-server-local-change"));
    }
    const onRemoteStorage=(event:Event)=>{
      const key=(event as CustomEvent<{key?:string}>).detail?.key;
      if(key===STORAGE_KEY) { setStored(readTabs()); setRemoteRevision(value=>value+1); }
    };
    window.addEventListener("miru-server-storage",onRemoteStorage);
    return ()=>window.removeEventListener("miru-server-storage",onRemoteStorage);
  },[]);
  function updateActiveTab(patch:Partial<Omit<SearchTab,"id"|"name">>) {
    if(!activeTabId) return;
    commit({...stored,tabs:stored.tabs.map(tab=>tab.id===activeTabId?{...tab,...patch}:tab)});
  }
  function selectHome(){commit({...stored,activeTabId:null});}
  function selectTab(id:string){if(stored.tabs.some(tab=>tab.id===id))commit({...stored,activeTabId:id});}
  function createTab(){
    if(stored.tabs.length>=12)return;
    const nextIndex=stored.tabs.length+1;
    const tab=makeTab(nextIndex);
    commit({tabs:[...stored.tabs,tab],activeTabId:tab.id});
  }
  function closeTab(id:string){
    if(stored.tabs.length<=1)return;
    const index=stored.tabs.findIndex(tab=>tab.id===id);
    if(index<0)return;
    const nextTabs=stored.tabs.filter(tab=>tab.id!==id).map((tab,position)=>({
      ...tab,
      name: tab.name.startsWith("Tab ") ? `Tab ${position+1}` : tab.name,
    }));
    const nextActive=activeTabId===id?nextTabs[Math.max(0,Math.min(index-1,nextTabs.length-1))].id:activeTabId;
    commit({tabs:nextTabs,activeTabId:nextActive});
  }
  return {tabs,activeTabId,remoteRevision,updateActiveTab,selectHome,selectTab,createTab,closeTab};
}
