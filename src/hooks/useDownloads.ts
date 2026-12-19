import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { Download } from "../types/download";

export function useDownloads() {
  const [downloads, setDownloads] = useState<Download[]>([]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<{ path: string; downloaded: number; total: number | null }>("download-progress", event => {
      const { path, downloaded, total } = event.payload;
      setDownloads(current => current.map(item => item.path === path
        ? { ...item, downloadedBytes: downloaded, totalBytes: total }
        : item));
    }).then(fn => { unlisten = fn; });
    return () => unlisten?.();
  }, []);

  return { downloads, setDownloads };
}
