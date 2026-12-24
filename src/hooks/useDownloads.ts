import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { listen } from "@tauri-apps/api/event";
import type { Download } from "../types/download";

export function useDownloads() {
  const [downloads, setDownloadsState] = useState<Download[]>(() => {
    try { return JSON.parse(localStorage.getItem("miru-download-history") || "[]") as Download[]; } catch { return []; }
  });
  const downloadsRef = useRef(downloads);
  const [toastPaths, setToastPaths] = useState<string[]>([]);
  const setDownloads: Dispatch<SetStateAction<Download[]>> = useCallback(action => {
    const next = typeof action === "function" ? action(downloadsRef.current) : action;
    const known = new Set(downloadsRef.current.map(item => item.path));
    const added = next.filter(item => !known.has(item.path)).map(item => item.path);
    downloadsRef.current = next;
    setDownloadsState(next);
    if (added.length) setToastPaths(paths => [...new Set([...paths, ...added])]);
  }, []);

  useEffect(() => { localStorage.setItem("miru-download-history", JSON.stringify(downloads)); }, [downloads]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    listen<{ path: string; downloaded: number; total: number | null }>("download-progress", event => {
      const { path, downloaded, total } = event.payload;
      setDownloads(current => current.map(item => item.path === path
        ? { ...item, downloadedBytes: downloaded, totalBytes: total }
        : item));
    }).then(fn => {
      if (cancelled) fn();
      else unlisten = fn;
    }).catch(error => console.warn("MIRU could not subscribe to download progress:", error));
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [setDownloads]);

  const dismissToast = useCallback((path: string) => setToastPaths(paths => paths.filter(item => item !== path)), []);
  return { downloads, setDownloads, toastDownloads: downloads.filter(item => toastPaths.includes(item.path)), dismissToast };
}
