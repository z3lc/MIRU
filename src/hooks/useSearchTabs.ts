import { useEffect, useState } from "react";

export type SearchTab = {
  id: string; name: string; query: string; searchTags: string[]; tagDraft: string; source: string; page: number; updatedAt?: number;
};
type StoredTabs = { tabs: SearchTab[]; activeTabId: string | null; deletedTabIds?: string[] };
const STORAGE_KEY = "miru-search-tabs";
function makeTab(index: number): SearchTab {
  return { id: `tab-${crypto.randomUUID()}`, name: `Tab ${index}`, query: "", searchTags: [], tagDraft: "", source: "All", page: 1, updatedAt: Date.now() };
}
function readTabs(): StoredTabs {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as StoredTabs | null;
    if (stored?.tabs?.length) {
      const tabs = stored.tabs.filter(tab => tab && typeof tab.id === "string" && typeof tab.name === "string").map((tab,index)=>({
        id:tab.id,name:tab.name||`Tab ${index+1}`,query:typeof tab.query==="string"?tab.query:"",
        searchTags:Array.isArray(tab.searchTags)?tab.searchTags.filter((tag):tag is string=>typeof tag==="string"):[],
        tagDraft:typeof tab.tagDraft==="string"?tab.tagDraft:"",source:typeof tab.source==="string"?tab.source:"All",
        page:Number.isInteger(tab.page)&&tab.page>0?tab.page:1,updatedAt:Number.isFinite(tab.updatedAt)?Number(tab.updatedAt):0
      }));
      if(tabs.length) {
        const active=localStorage.getItem("miru-search-tabs-active") ?? (typeof stored.activeTabId==="string"?stored.activeTabId:"");
        return {tabs,deletedTabIds:Array.isArray(stored.deletedTabIds)?stored.deletedTabIds.filter((id):id is string=>typeof id==="string"):[],activeTabId:active==="__home__"?null:active&&tabs.some(tab=>tab.id===active)?active:null};
      }
    }
  } catch { /* Start with a clean tab when stored data is invalid. */ }
  return {tabs:[makeTab(1)],deletedTabIds:[],activeTabId:null};
}
export function useSearchTabs() {
  const [stored,setStored]=useState<StoredTabs>(readTabs);
  const [remoteRevision,setRemoteRevision]=useState(0);
  const {tabs,activeTabId}=stored;
  function commit(next:StoredTabs) {
    try {
      localStorage.setItem(STORAGE_KEY,JSON.stringify({tabs:next.tabs,deletedTabIds:next.deletedTabIds??[]}));
      localStorage.setItem("miru-search-tabs-active",next.activeTabId??"__home__");
      window.dispatchEvent(new Event("miru-server-local-change"));
    } catch(error) { console.warn("MIRU could not save search tabs:",error); }
    setStored(next);
  }
  useEffect(()=>{
    if(!localStorage.getItem(STORAGE_KEY)) {
      localStorage.setItem(STORAGE_KEY,JSON.stringify({tabs:stored.tabs,deletedTabIds:stored.deletedTabIds??[]}));
      localStorage.setItem("miru-search-tabs-active",stored.activeTabId??"__home__");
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
    commit({...stored,tabs:stored.tabs.map(tab=>tab.id===activeTabId?{...tab,...patch,updatedAt:Date.now()}:tab)});
  }
  function selectHome(){commit({...stored,activeTabId:null});}
  function selectTab(id:string){if(stored.tabs.some(tab=>tab.id===id))commit({...stored,activeTabId:id});}
  function createTab(){
    if(stored.tabs.length>=12)return;
    const nextIndex=stored.tabs.length+1;
    const tab=makeTab(nextIndex);
    commit({tabs:[...stored.tabs,tab],activeTabId:tab.id,deletedTabIds:stored.deletedTabIds??[]});
  }
  function closeTab(id:string){
    if(stored.tabs.length<=1)return;
    const index=stored.tabs.findIndex(tab=>tab.id===id);
    if(index<0)return;
    const nextTabs=stored.tabs.filter(tab=>tab.id!==id).map((tab,position)=>({
      ...tab,
      name: tab.name.startsWith("Tab ") ? `Tab ${position+1}` : tab.name,
      updatedAt: Date.now(),
    }));
    const nextActive=activeTabId===id?nextTabs[Math.max(0,Math.min(index-1,nextTabs.length-1))].id:activeTabId;
    commit({tabs:nextTabs,activeTabId:nextActive,deletedTabIds:[...(stored.deletedTabIds??[]),id]});
  }
  return {tabs,activeTabId,remoteRevision,updateActiveTab,selectHome,selectTab,createTab,closeTab};
}
