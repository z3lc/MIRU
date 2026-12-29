import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Change = { revision:number; namespace:string; key:string; value:unknown; deleted:boolean };
type SyncResult = { changes:Change[]; cursor:number; hasMore:boolean };
type Health = { ok:boolean; version:string; revision:number; devices:number };

const SETTINGS_KEY="miru-settings";
const SYNCED_DOCUMENT_KEYS=["miru-recent-searches","miru-search-tabs"] as const;

function mergeDocument(key:string, currentRaw:string|null, incomingRaw:string):string {
  let current:unknown=null, incoming:unknown=null;
  try { current=currentRaw?JSON.parse(currentRaw):null; } catch { /* Ignore malformed local data. */ }
  try { incoming=JSON.parse(incomingRaw); } catch { return currentRaw??incomingRaw; }
  if(key===SETTINGS_KEY) return incomingRaw;
  if(key==="miru-recent-searches") {
    const local=Array.isArray(current)?current.filter((v):v is string=>typeof v==="string"):[];
    const remote=Array.isArray(incoming)?incoming.filter((v):v is string=>typeof v==="string"):[];
    return JSON.stringify([...new Set([...remote,...local])].slice(0,50));
  }
  const localDoc=current&&typeof current==="object"?current as {tabs?:unknown[];deletedTabIds?:unknown[];activeTabId?:unknown}: {};
  const remoteDoc=incoming&&typeof incoming==="object"?incoming as {tabs?:unknown[];deletedTabIds?:unknown[];activeTabId?:unknown}: {};
  const deleted=new Set([...(Array.isArray(localDoc.deletedTabIds)?localDoc.deletedTabIds:[]),...(Array.isArray(remoteDoc.deletedTabIds)?remoteDoc.deletedTabIds:[])].filter((id):id is string=>typeof id==="string"));
  const byId=new Map<string,unknown>();
  const addTab=(tab:unknown)=>{
    if(!tab||typeof tab!=="object"||typeof (tab as {id?:unknown}).id!=="string") return;
    const id=(tab as {id:string}).id;
    const previous=byId.get(id) as {updatedAt?:unknown}|undefined;
    const incomingTime=Number((tab as {updatedAt?:unknown}).updatedAt)||0;
    const previousTime=Number(previous?.updatedAt)||0;
    if(!previous||incomingTime>=previousTime) byId.set(id,tab);
  };
  for(const tab of Array.isArray(localDoc.tabs)?localDoc.tabs:[]) addTab(tab);
  for(const tab of Array.isArray(remoteDoc.tabs)?remoteDoc.tabs:[]) addTab(tab);
  const tabs=[...byId.entries()].filter(([id])=>!deleted.has(id)).map(([,tab])=>tab);
  const active=typeof localDoc.activeTabId==="string"&&tabs.some(tab=>(tab as {id:string}).id===localDoc.activeTabId)?localDoc.activeTabId:
    typeof remoteDoc.activeTabId==="string"&&tabs.some(tab=>(tab as {id:string}).id===remoteDoc.activeTabId)?remoteDoc.activeTabId:null;
  return JSON.stringify({tabs,deletedTabIds:[...deleted],activeTabId:active});
}
const COLLECTIONS=[
  {storage:"miru-favourites",prefix:"miru-favourites/",kind:"ids"},
  {storage:"miru-favourite-posts",prefix:"miru-favourite-posts/",kind:"posts"},
  {storage:"miru-saved-posts",prefix:"miru-saved-posts/",kind:"posts"},
  {storage:"miru-followed-artists",prefix:"miru-followed-artists/",kind:"ids"},
] as const;
const COLLECTION_META_PREFIX="miru-collections/meta/";
const COLLECTION_POST_PREFIX="miru-collections/posts/";

function parseArray(key:string): unknown[] {
  try { const value:unknown=JSON.parse(localStorage.getItem(key)||"[]"); return Array.isArray(value)?value:[]; } catch { return []; }
}
function postId(value:unknown):string {
  if(!value || typeof value!=="object") return "";
  const post=value as {source?:unknown;id?:unknown};
  return typeof post.source==="string" && (typeof post.id==="string" || typeof post.id==="number") ? `${post.source}:${post.id}` : "";
}
function snapshot():Record<string,string> {
  const result:Record<string,string>={};
  const settings=localStorage.getItem(SETTINGS_KEY);
  if(settings!==null) result[SETTINGS_KEY]=settings;
  for(const key of SYNCED_DOCUMENT_KEYS) {
    const value=localStorage.getItem(key);
    if(value!==null) {
      if(key==="miru-search-tabs") {
        try {
          const parsed=JSON.parse(value) as {tabs?:unknown;deletedTabIds?:unknown};
          result[key]=JSON.stringify({tabs:Array.isArray(parsed.tabs)?parsed.tabs:[],deletedTabIds:Array.isArray(parsed.deletedTabIds)?parsed.deletedTabIds:[]});
        } catch { result[key]=value; }
      } else result[key]=value;
    }
  }
  for(const collection of COLLECTIONS) {
    for(const item of parseArray(collection.storage)) {
      const id=collection.kind==="ids" ? (typeof item==="string"?item:"") : postId(item);
      if(!id) continue;
      const key=collection.prefix+encodeURIComponent(id);
      result[key]=collection.kind==="ids"?"true":JSON.stringify(item);
    }
  }
  // User collections are first-class synced records. Keep metadata and each
  // membership separate so additions/removals merge without replacing a
  // whole collection document. System collections are derived from favourites
  // and saved posts, so they must never be uploaded as duplicate collections.
  for(const item of parseArray("miru-favourite-collections")) {
    if(!item || typeof item!=="object") continue;
    const collection=item as {id?:unknown;name?:unknown;posts?:unknown[];system?:unknown};
    if(typeof collection.id!=="string" || !collection.id || typeof collection.name!=="string" || collection.system) continue;
    const id=collection.id;
    result[COLLECTION_META_PREFIX+encodeURIComponent(id)]=JSON.stringify({id,name:collection.name});
    for(const [position,post] of (Array.isArray(collection.posts)?collection.posts:[]).entries()) {
      const identity=postId(post);
      if(!identity) continue;
      result[COLLECTION_POST_PREFIX+encodeURIComponent(id)+"/"+encodeURIComponent(identity)]=JSON.stringify({post,position,collectionName:collection.name});
    }
  }
  return result;
}
function applyChange(change:Change) {
  if(change.namespace!=="localstorage") return;
  if(change.key.startsWith(COLLECTION_META_PREFIX)) {
    let id="";
    try { id=decodeURIComponent(change.key.slice(COLLECTION_META_PREFIX.length)); } catch { return; }
    let metadata:{id?:unknown;name?:unknown}|null=null;
    if(!change.deleted && typeof change.value==="string") {
      try { metadata=JSON.parse(change.value); } catch { return; }
    }
    const current=parseArray("miru-favourite-collections") as {id?:string;name?:string;posts?:unknown[];system?:unknown}[];
    const existing=current.find(item=>item.id===id);
    const next=change.deleted
      ? current.filter(item=>item.id!==id)
      : metadata && metadata.id===id && typeof metadata.name==="string"
        ? current.map(item=>item.id===id?{...item,name:metadata!.name as string,posts:Array.isArray(item.posts)?item.posts:[]}:item)
          .concat(existing?[]:[{id,name:metadata.name,posts:[]}])
        : current;
    localStorage.setItem("miru-favourite-collections",JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("miru-server-storage",{detail:{key:"miru-favourite-collections"}}));
    return;
  }
  if(change.key.startsWith(COLLECTION_POST_PREFIX)) {
    const parts=change.key.slice(COLLECTION_POST_PREFIX.length).split("/");
    if(parts.length!==2) return;
    let collectionId="",identity="";
    try { collectionId=decodeURIComponent(parts[0]); identity=decodeURIComponent(parts[1]); } catch { return; }
    const current=parseArray("miru-favourite-collections") as {id?:string;posts?:unknown[];system?:unknown}[];
    const collection=current.find(item=>item.id===collectionId && !item.system);
    if(!collection) return;
    const entries=(Array.isArray(collection.posts)?collection.posts:[]).map((post,position)=>({post,position}));
    const nextEntries=entries.filter(entry=>postId(entry.post)!==identity);
    if(!change.deleted && typeof change.value==="string") {
      try {
        const record=JSON.parse(change.value) as {post?:unknown;position?:unknown};
        if(record.post && postId(record.post)===identity) nextEntries.push({post:record.post,position:Number.isFinite(Number(record.position))?Number(record.position):nextEntries.length});
      } catch { return; }
    }
    nextEntries.sort((a,b)=>a.position-b.position);
    const next=current.map(item=>item.id===collectionId?{...item,posts:nextEntries.map(entry=>entry.post)}:item);
    localStorage.setItem("miru-favourite-collections",JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("miru-server-storage",{detail:{key:"miru-favourite-collections"}}));
    return;
  }
  if(change.key===SETTINGS_KEY || (SYNCED_DOCUMENT_KEYS as readonly string[]).includes(change.key)) {
    const key=change.key;
    if(change.deleted || typeof change.value!=="string") localStorage.removeItem(key);
    else {
      try {
        const parsed:unknown=JSON.parse(change.value);
        const valid=key==="miru-settings"
          ? !!parsed && typeof parsed==="object" && !Array.isArray(parsed)
          : key==="miru-recent-searches"
            ? Array.isArray(parsed) && parsed.every(item=>typeof item==="string")
            : !!parsed && typeof parsed==="object" && !Array.isArray(parsed) && Array.isArray((parsed as {tabs?:unknown}).tabs);
        if(!valid) return;
        localStorage.setItem(key,mergeDocument(key,localStorage.getItem(key),change.value));
      } catch { return; }
    }
    window.dispatchEvent(new CustomEvent("miru-server-storage",{detail:{key}}));
    return;
  }
  const collection=COLLECTIONS.find(item=>change.key.startsWith(item.prefix));
  if(!collection) return;
  let id="";
  try { id=decodeURIComponent(change.key.slice(collection.prefix.length)); } catch { return; }
  const current=parseArray(collection.storage);
  const identity=(item:unknown)=>collection.kind==="ids"?(typeof item==="string"?item:""):postId(item);
  const next=current.filter(item=>identity(item)!==id);
  if(!change.deleted) {
    if(collection.kind==="ids") next.push(id);
    else if(typeof change.value==="string") {
      try { const parsed:unknown=JSON.parse(change.value); if(parsed && typeof parsed==="object") next.unshift(parsed); } catch { /* Ignore malformed item. */ }
    }
  }
  localStorage.setItem(collection.storage,JSON.stringify(next));
  window.dispatchEvent(new CustomEvent("miru-server-storage",{detail:{key:collection.storage}}));
}
// The sync baseline only needs to tell us whether a local record changed.
// Storing its full JSON duplicated megabytes of favourites/saved posts in
// localStorage and could exhaust WebKit's quota. Keep compact 64-bit fingerprints.
function fingerprint(value:string):string {
  let a=0x811c9dc5;
  let b=0x9e3779b9;
  for(let index=0;index<value.length;index++) {
    const code=value.charCodeAt(index);
    a=Math.imul(a^code,0x01000193);
    b=Math.imul(b^code,0x85ebca6b);
  }
  return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");
}
function readBaseline():Record<string,string> {
  try {
    const stored=JSON.parse(localStorage.getItem("miru-server-baseline")||"{}") as Record<string,unknown>;
    return Object.fromEntries(Object.entries(stored).flatMap(([key,value])=>
      typeof value==="string" ? [[key,/^[0-9a-f]{16}$/.test(value)?value:fingerprint(value)]] : []
    ));
  } catch { return {}; }
}

async function syncRequest(base:string,since:number,changes:{namespace:string;key:string;value:string;deleted:boolean}[]):Promise<SyncResult> {
  const batches=changes.length?Array.from({length:Math.ceil(changes.length/50)},(_,index)=>changes.slice(index*50,(index+1)*50)):[[]];
  const received:Change[]=[];
  let cursor=since;
  for(const batch of batches) {
    let page=await invoke<SyncResult>("miru_server_sync",{serverUrl:base,since:cursor,changes:batch});
    received.push(...page.changes); cursor=page.cursor;
    while(page.hasMore) {
      page=await invoke<SyncResult>("miru_server_sync",{serverUrl:base,since:cursor,changes:[]});
      received.push(...page.changes); cursor=page.cursor;
    }
  }
  return {changes:received,cursor,hasMore:false};
}

export function useMiruServer(onUnavailable:(message:string)=>void) {
  const [serverUrlState,setServerUrlState]=useState(()=>localStorage.getItem("miru-server-url")||"");
  const [online,setOnline]=useState<boolean|null>(null);
  const [paired,setPaired]=useState(false);
  const [busy,setBusy]=useState(false);
  const [lastSync,setLastSync]=useState<number|null>(null);
  const [error,setError]=useState("");
  const running=useRef(false);
  const syncAgain=useRef(false);
  const syncTimer=useRef<number|null>(null);
  const onlineRef=useRef<boolean|null>(null);
  const urlRef=useRef(serverUrlState);
  urlRef.current=serverUrlState;

  const setServerUrl=useCallback((value:string)=>{
    const clean=value.trim();
    setServerUrlState(clean); urlRef.current=clean; localStorage.setItem("miru-server-url",clean);
  },[]);

  const sync=useCallback(async()=>{
    const base=urlRef.current;
    if(!base) return;
    if(running.current) { syncAgain.current=true; return; }
    running.current=true;
    try {
      let cursor=Number(localStorage.getItem("miru-server-cursor")||"0");
      let baseline=readBaseline();
      const firstSync=!localStorage.getItem("miru-server-initialised");
      let local=snapshot();
      const localAtSyncStart={...local};
      const pending:{namespace:string;key:string;value:string;deleted:boolean}[]=[];
      if(!firstSync) {
        const keys=new Set([...Object.keys(baseline),...Object.keys(local)]);
        for(const key of keys) if((local[key]===undefined ? undefined : fingerprint(local[key]))!==baseline[key]) pending.push({namespace:"localstorage",key,value:local[key]??"",deleted:local[key]===undefined});
      }
      const result=await syncRequest(base,cursor,pending);
      let remote=[...result.changes];
      let nextCursor=result.cursor;
      const seen=new Set(remote.filter(change=>change.namespace==="localstorage").map(change=>change.key));
      for(const change of remote) applyChange(change);
      if(firstSync) {
        local=snapshot();
        const initialUploads=Object.entries(local).filter(([key])=>!seen.has(key)).map(([key,value])=>({namespace:"localstorage",key,value,deleted:false}));
        if(initialUploads.length) {
          const upload=await syncRequest(base,nextCursor,initialUploads);
          remote=[...remote,...upload.changes]; nextCursor=upload.cursor;
          for(const change of remote) applyChange(change);
        }
        localStorage.setItem("miru-server-initialised","1");
      }
      const latestRemote=new Map<string,Change>();
      for(const change of remote) if(change.namespace==="localstorage" && SYNCED_DOCUMENT_KEYS.includes(change.key as typeof SYNCED_DOCUMENT_KEYS[number])) latestRemote.set(change.key,change);
      local=snapshot();
      const reconciliations:{namespace:string;key:string;value:string;deleted:boolean}[]=[];
      for(const key of SYNCED_DOCUMENT_KEYS) {
        const latest=latestRemote.get(key);
        if(latest && !latest.deleted && typeof latest.value==="string" && local[key]!==latest.value && local[key]!==undefined) {
          reconciliations.push({namespace:"localstorage",key,value:local[key],deleted:false});
        }
      }
      if(reconciliations.length) {
        const mergedUpload=await syncRequest(base,nextCursor,reconciliations);
        nextCursor=mergedUpload.cursor;
        for(const change of mergedUpload.changes) applyChange(change);
        local=snapshot();
      }
      const latestLocal=snapshot();
      const nextBaseline:Record<string,string>=Object.fromEntries(Object.entries(localAtSyncStart).map(([key,value])=>[key,fingerprint(value)]));
      for(const change of remote) {
        if(change.namespace!=="localstorage") continue;
        const currentValue=latestLocal[change.key];
        if(typeof change.value==="string" && currentValue===change.value) nextBaseline[change.key]=fingerprint(currentValue);
        else if(change.deleted && currentValue===undefined) delete nextBaseline[change.key];
      }
      localStorage.setItem("miru-server-cursor",String(nextCursor));
      localStorage.setItem("miru-server-baseline",JSON.stringify(nextBaseline));
      setLastSync(Date.now()); setError(""); setPaired(true); setOnline(true); onlineRef.current=true;
    } catch(reason) {
      const message=String(reason);
      if(/not paired|device authentication|401/i.test(message)) {
        setPaired(false); setOnline(true); onlineRef.current=true; setError(""); return;
      }
      setError(message);
      if(onlineRef.current!==false) onUnavailable("MIRU-SERVER is unreachable. MIRU will keep retrying every 30 seconds.");
      onlineRef.current=false; setOnline(false);
    } finally {
      running.current=false;
      if(syncAgain.current) {
        syncAgain.current=false;
        window.setTimeout(()=>void sync(),0);
      }
    }
  },[onUnavailable]);

  const probe=useCallback(async()=>{
    const base=urlRef.current;
    if(!base) return;
    setBusy(true);
    try {
      await invoke<Health>("miru_server_health",{serverUrl:base});
      setOnline(true); setError("");
      await sync();
    } catch(reason) {
      const message=String(reason);
      setError(message);
      if(onlineRef.current!==false) onUnavailable("MIRU-SERVER is unreachable. MIRU will keep retrying every 30 seconds.");
      onlineRef.current=false; setOnline(false);
    } finally { setBusy(false); }
  },[onUnavailable,sync]);

  const pair=useCallback(async(code:string,deviceName:string)=>{
    const base=urlRef.current;
    if(!base) throw new Error("Enter your MIRU-SERVER address first.");
    setBusy(true); setError("");
    try {
      await invoke("miru_server_pair",{serverUrl:base,code,deviceName});
      localStorage.removeItem("miru-server-cursor");
      localStorage.removeItem("miru-server-baseline");
      localStorage.removeItem("miru-server-initialised");
      setPaired(true);
      await sync();
    } catch(reason) { setError(String(reason)); throw reason; }
    finally { setBusy(false); }
  },[sync]);

  const unpair=useCallback(async()=>{
    setBusy(true);
    setError("");
    try {
      await invoke("miru_server_unpair",{serverUrl:urlRef.current});
      localStorage.removeItem("miru-server-cursor");
      localStorage.removeItem("miru-server-baseline");
      localStorage.removeItem("miru-server-initialised");
      setPaired(false);
      setError("");
    } catch(reason) {
      const message=String(reason);
      setError(message);
      throw reason;
    } finally {
      setBusy(false);
    }
  },[]);

  useEffect(()=>{
    const onLocalChange=()=>{
      if(syncTimer.current!==null) window.clearTimeout(syncTimer.current);
      syncTimer.current=window.setTimeout(()=>{
        syncTimer.current=null;
        void sync();
      },400);
    };
    window.addEventListener("miru-server-local-change",onLocalChange);
    return ()=>{
      window.removeEventListener("miru-server-local-change",onLocalChange);
      if(syncTimer.current!==null) window.clearTimeout(syncTimer.current);
    };
  },[sync]);

  useEffect(()=>{

    void probe();
    const timer=window.setInterval(()=>void probe(),30000);
    const onVisible=()=>{if(document.visibilityState==="visible") void probe();};
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);};
  },[probe]);

  return {serverUrl:serverUrlState,setServerUrl,online,paired,busy,lastSync,error,pair,unpair,probe,sync};
}
