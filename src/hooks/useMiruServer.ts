import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const SYNC_KEYS = ["miru-settings", "miru-favourites", "miru-favourite-posts", "miru-followed-artists", "miru-saved-posts"];
type Change = { revision:number; namespace:string; key:string; value:unknown; deleted:boolean };
type SyncResult = { changes:Change[]; cursor:number; hasMore:boolean };
type Health = { ok:boolean; version:string; revision:number; devices:number };

function readBaseline(): Record<string,string|null> {
  try { return JSON.parse(localStorage.getItem("miru-server-baseline") || "{}"); } catch { return {}; }
}

export function useMiruServer(onUnavailable: (message:string)=>void) {
  const [serverUrlState,setServerUrlState] = useState(() => localStorage.getItem("miru-server-url") || "");
  const [online,setOnline] = useState<boolean|null>(null);
  const [paired,setPaired] = useState(false);
  const [busy,setBusy] = useState(false);
  const [lastSync,setLastSync] = useState<number|null>(null);
  const [error,setError] = useState("");
  const running = useRef(false);
  const onlineRef = useRef<boolean|null>(null);
  const urlRef = useRef(serverUrlState);
  urlRef.current = serverUrlState;

  const setServerUrl = useCallback((value:string) => {
    const clean=value.trim().replace(/\/+$/,"");
    setServerUrlState(clean);
    urlRef.current=clean;
    localStorage.setItem("miru-server-url",clean);
  },[]);

  const applyRemote = useCallback((change:Change) => {
    if(change.namespace!=="localstorage" || !SYNC_KEYS.includes(change.key)) return;
    if(change.deleted || typeof change.value!=="string") localStorage.removeItem(change.key);
    else localStorage.setItem(change.key,change.value);
    window.dispatchEvent(new CustomEvent("miru-server-storage",{detail:{key:change.key}}));
  },[]);

  const sync = useCallback(async (initial=false) => {
    const base=urlRef.current;
    if(!base || running.current) return;
    running.current=true;
    try {
      let cursor=Number(localStorage.getItem("miru-server-cursor") || "0");
      let baseline=readBaseline();
      const firstSync=!localStorage.getItem("miru-server-initialised");
      const pending: {namespace:string;key:string;value:string;deleted:boolean}[]=[];
      if(!firstSync) {
        for(const key of SYNC_KEYS) {
          const current=localStorage.getItem(key);
          if(current!== (baseline[key] ?? null)) {
            pending.push({namespace:"localstorage",key,value:current ?? "",deleted:current===null});
          }
        }
      }
      const result=await invoke<SyncResult>("miru_server_sync",{serverUrl:base,since:cursor,changes:pending});
      let remoteChanges=[...result.changes];
      let nextCursor=result.cursor;
      let hasMore=result.hasMore;
      while(hasMore) {
        const page=await invoke<SyncResult>("miru_server_sync",{serverUrl:base,since:nextCursor,changes:[]});
        remoteChanges.push(...page.changes);
        nextCursor=page.cursor;
        hasMore=page.hasMore;
      }
      const seen=new Set<string>();
      for(const change of remoteChanges) {
        if(change.namespace==="localstorage" && SYNC_KEYS.includes(change.key)) seen.add(change.key);
        applyRemote(change);
      }
      if(firstSync) {
        for(const key of SYNC_KEYS) {
          if(seen.has(key)) continue;
          const value=localStorage.getItem(key);
          if(value!==null) pending.push({namespace:"localstorage",key,value,deleted:false});
        }
        if(pending.length) {
          const upload=await invoke<SyncResult>("miru_server_sync",{serverUrl:base,since:nextCursor,changes:pending});
          remoteChanges=upload.changes;
          nextCursor=upload.cursor;
          hasMore=upload.hasMore;
          while(hasMore) {
            const page=await invoke<SyncResult>("miru_server_sync",{serverUrl:base,since:nextCursor,changes:[]});
            remoteChanges.push(...page.changes);
            nextCursor=page.cursor;
            hasMore=page.hasMore;
          }
          for(const change of remoteChanges) applyRemote(change);
        }
        localStorage.setItem("miru-server-initialised","1");
      }
      localStorage.setItem("miru-server-cursor",String(nextCursor));
      const nextBaseline:Record<string,string|null>={};
      for(const key of SYNC_KEYS) nextBaseline[key]=localStorage.getItem(key);
      localStorage.setItem("miru-server-baseline",JSON.stringify(nextBaseline));
      setLastSync(Date.now());
      setError("");
      setPaired(true);
      setOnline(true);
      onlineRef.current=true;
    } catch(reason) {
      const message=String(reason);
      setError(message);
      if(/not paired|device authentication|401/i.test(message)) setPaired(false);
      if(onlineRef.current!==false) onUnavailable("MIRU-SERVER is unavailable. Your changes are staying on this device and will sync when it returns.");
      onlineRef.current=false;
      setOnline(false);
      if(initial) setPaired(false);
    } finally { running.current=false; }
  },[applyRemote,onUnavailable]);

  const probe = useCallback(async () => {
    const base=urlRef.current;
    if(!base) return;
    setBusy(true);
    try {
      await invoke<Health>("miru_server_health",{serverUrl:base});
      setOnline(true); onlineRef.current=true; setError("");
      await sync();
    } catch(reason) {
      const message=String(reason);
      setError(message);
      if(onlineRef.current!==false) onUnavailable("MIRU-SERVER is unavailable. Your changes are staying on this device and will sync when it returns.");
      onlineRef.current=false; setOnline(false);
    } finally { setBusy(false); }
  },[onUnavailable,sync]);

  const pair = useCallback(async (code:string,deviceName:string) => {
    const base=urlRef.current;
    if(!base) throw new Error("Enter your MIRU-SERVER address first.");
    setBusy(true); setError("");
    try {
      await invoke("miru_server_pair",{serverUrl:base,code,deviceName});
      localStorage.removeItem("miru-server-cursor");
      localStorage.removeItem("miru-server-baseline");
      localStorage.removeItem("miru-server-initialised");
      setPaired(true);
      await sync(true);
    } catch(reason) { setError(String(reason)); throw reason; }
    finally { setBusy(false); }
  },[sync]);

  const unpair = useCallback(async () => {
    await invoke("miru_server_unpair");
    localStorage.removeItem("miru-server-cursor");
    localStorage.removeItem("miru-server-baseline");
    localStorage.removeItem("miru-server-initialised");
    setPaired(false); setError("");
  },[]);

  useEffect(() => {
    if(!serverUrlState) return;
    void probe();
    const timer=window.setInterval(()=>void probe(),30000);
    const onVisible=()=>{if(document.visibilityState==="visible") void probe();};
    document.addEventListener("visibilitychange",onVisible);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);};
  },[serverUrlState,probe]);

  return {serverUrl:serverUrlState,setServerUrl,online,paired,busy,lastSync,error,pair,unpair,probe,sync};
}
