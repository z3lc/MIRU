import { useEffect, useState } from "react";
import { displayMediaUrl, imageReferrerPolicy } from "../lib/media";
import type { Download } from "../types/download";
export type { Download } from "../types/download";

export function DownloadToast({ downloads, onOpen, onDismiss }: { downloads: Download[]; onOpen: () => void; onDismiss: (path: string) => void }) {
  const visibleDownloads = downloads.filter(item =>
    item.status === "Downloading" || item.status === "Saved" || item.status === "Uploading" || item.status === "Uploaded" || item.status.startsWith("Failed")
  ).slice(0, 3);

  if (visibleDownloads.length === 0) return null;
  return <div className="download-toasts">{visibleDownloads.map(download => <DownloadToastItem key={download.path} download={download} onOpen={onOpen} onDismiss={onDismiss} />)}</div>;
}

function DownloadToastItem({ download, onOpen, onDismiss }: { download: Download; onOpen: () => void; onDismiss: (path: string) => void }) {
  const [exiting, setExiting] = useState(false);
  const uploaded = download.status === "Uploaded";
  const uploading = download.status === "Uploading";
  const complete = download.status === "Saved" || uploaded;
  const failed = download.status.startsWith("Failed");

  useEffect(() => {
    if (!complete && !failed) return;
    const exitTimer = window.setTimeout(() => setExiting(true), 4500);
    const dismissTimer = window.setTimeout(() => onDismiss(download.path), 5000);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [complete, failed, download.path, onDismiss]);

  const progress = download.totalBytes ? Math.min(100, (download.downloadedBytes / download.totalBytes) * 100) : 0;
  return (
    <article className={`download-toast ${exiting ? "exiting" : ""}`}>
      <img src={displayMediaUrl(download.previewUrl, download.source)} referrerPolicy={imageReferrerPolicy(displayMediaUrl(download.previewUrl, download.source))} alt="" />
      <div className="download-toast-info">
        <strong>{download.name}</strong>
        <span>{uploaded ? "Added to PhotoPrism" : complete ? "Download complete" : failed ? download.destination === "PhotoPrism" ? "PhotoPrism upload failed" : "Download failed" : uploading ? "Uploading to PhotoPrism..." : download.totalBytes ? `${Math.round(progress)}% downloaded` : "Downloading..."}</span>
        <div className="download-toast-progress"><div className={complete ? "complete" : failed ? "failed" : ""} style={{ width: complete ? "100%" : `${progress}%` }} /></div>
      </div>
      <button className="download-toast-action" onClick={() => { if (complete || failed) onDismiss(download.path); else onOpen(); }} title={complete || failed ? "Dismiss" : "Open downloads"}>
        {complete ? "✓" : failed ? "×" : "↗"}
      </button>
    </article>
  );
}
