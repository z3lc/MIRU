import { useEffect, useState, type KeyboardEvent } from "react";
import type { Download } from "../types/download";
import { WavyProgress } from "./WavyProgress";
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
  const openOnKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
    }
  };
  return (
    <article
      className={`download-toast ${exiting ? "exiting" : ""}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={openOnKey}
      aria-label={`Open downloads: ${download.name}`}
    >
      <span className={`download-toast-icon ${complete ? "complete" : failed ? "failed" : ""}`}>
        <span className="miru-symbol" aria-hidden="true">{complete ? "check_circle" : failed ? "error" : "download"}</span>
      </span>
      <div className="download-toast-info">
        <strong>{download.name}</strong>
        <span>{uploaded ? "Added to PhotoPrism" : complete ? "Download complete" : failed ? download.destination === "PhotoPrism" ? "PhotoPrism upload failed" : "Download failed" : uploading ? "Uploading to PhotoPrism..." : download.totalBytes ? `${Math.round(progress)}% downloaded` : "Downloading..."}</span>
        <WavyProgress
          value={complete ? 100 : failed ? progress : download.totalBytes ? progress : 42}
          ariaLabel={`${download.name} progress`}
          status={complete ? "complete" : failed ? "failed" : "active"}
          className="download-toast-progress"
        />
      </div>
      <button className="download-toast-action" onClick={event => { event.stopPropagation(); onDismiss(download.path); }} title="Dismiss notification" aria-label="Dismiss notification">
        <span className="miru-symbol" aria-hidden="true">close</span>
      </button>
    </article>
  );
}
