import { useEffect, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { invoke } from "@tauri-apps/api/core";
import { displayMediaUrl, formatBytes, imageReferrerPolicy } from "../../lib/media";
import type { Download } from "../../types/download";
import type { Settings } from "../../types/settings";
import { WavyProgress } from "../../components/WavyProgress";

type Props = {
  downloads: Download[];
  setDownloads: Dispatch<SetStateAction<Download[]>>;
  settings: Settings;
};

type Filter = "All" | "Active" | "Failed" | "Completed";

export function DownloadsPage({ downloads, setDownloads, settings }: Props) {
  const [filter, setFilter] = useState<Filter>("All");
  const [retrying, setRetrying] = useState<string[]>([]);
  const [demoEnabled, setDemoEnabled] = useState(() => localStorage.getItem("miru-dev-slow-download") === "true");
  const [demoProgress, setDemoProgress] = useState(0);

  useEffect(() => {
    const syncDemo = (event: Event) => {
      const enabled = (event as CustomEvent<boolean>).detail;
      setDemoEnabled(enabled);
      if (!enabled) setDemoProgress(0);
    };
    window.addEventListener("miru-dev-slow-download-change", syncDemo);
    return () => window.removeEventListener("miru-dev-slow-download-change", syncDemo);
  }, []);

  useEffect(() => {
    if (!demoEnabled) return;
    const interval = window.setInterval(() => setDemoProgress(value => Math.min(99.2, value + 0.08)), 100);
    return () => window.clearInterval(interval);
  }, [demoEnabled]);

  const demoDownload: Download = {
    name: "slow-download-preview.jpg", path: "__miru_slow_download_demo__", url: "", previewUrl: "",
    source: "MIRU demo", fileType: "JPG", status: "Downloading",
    downloadedBytes: Math.round(52_428_800 * demoProgress / 100), totalBytes: 52_428_800,
  };
  const displayedDownloads = demoEnabled ? [...downloads, demoDownload] : downloads;
  const counts = useMemo(() => ({
    All: displayedDownloads.length,
    Active: displayedDownloads.filter(item => ["Downloading", "Uploading"].includes(item.status)).length,
    Failed: displayedDownloads.filter(item => item.status.startsWith("Failed")).length,
    Completed: displayedDownloads.filter(item => ["Saved", "Uploaded"].includes(item.status)).length,
  }), [displayedDownloads]);

  const visibleDownloads = displayedDownloads.filter(item => {
    if (filter === "Active") return ["Downloading", "Uploading"].includes(item.status);
    if (filter === "Failed") return item.status.startsWith("Failed");
    if (filter === "Completed") return ["Saved", "Uploaded"].includes(item.status);
    return true;
  });

  async function retryDownload(download: Download) {
    if (retrying.includes(download.path)) return;
    setRetrying(current => [...current, download.path]);
    const upload = download.destination === "PhotoPrism";
    setDownloads(current => current.map(item => item.path === download.path
      ? { ...item, status: upload ? "Uploading" : "Downloading", downloadedBytes: 0, totalBytes: upload ? 3 : null }
      : item));
    try {
      if (upload) {
        await invoke("photoprism_upload", {
          serverUrl: settings.photoPrismUrl,
          imageUrl: download.url,
          provider: download.source,
          postId: download.name.match(/-(\\d+)\\./)?.[1] ?? download.name,
          progressId: download.path,
        });
        setDownloads(current => current.map(item => item.path === download.path
          ? { ...item, status: "Uploaded" }
          : item));
      } else {
        const savedPath = await invoke<string>("download_image", {
          url: download.url,
          path: download.path,
          filename: download.name,
        });
        const savedName = savedPath.split(/[\\\\/]/).pop() || download.name;
        const savedExtension = savedName.split(".").pop()?.toUpperCase() || download.fileType;
        setDownloads(current => current.map(item => item.path === download.path
          ? { ...item, name: savedName, path: savedPath, fileType: savedExtension, status: "Saved" }
          : item));
      }
    } catch (error) {
      setDownloads(current => current.map(item => item.path === download.path
        ? { ...item, status: `Failed: ${String(error)}` }
        : item));
    } finally {
      setRetrying(current => current.filter(path => path !== download.path));
    }
  }

  const clearCompleted = () => {
    if (!window.confirm("Clear completed entries from download history? Downloaded files will not be deleted.")) return;
    setDownloads(current => current.filter(item => !["Saved", "Uploaded"].includes(item.status)));
  };

  return (
    <section className="downloads-page">
      <div className="downloads-main">
        <header className="downloads-page-heading">
          <div>
            <h1>Downloads</h1>
          </div>
          <div className="downloads-heading-actions">
            {counts.Failed > 0 && <button className="downloads-clear" onClick={() => { if (window.confirm("Remove failed entries from download history? No files will be deleted.")) setDownloads(current => current.filter(item => !item.status.startsWith("Failed"))); }}>Clear failed</button>}
            {counts.Completed > 0 && <button className="downloads-clear" onClick={clearCompleted}>Clear completed</button>}
          </div>
        </header>

        <div className="downloads-overview" aria-label="Download summary">
          <div><strong>{counts.All}</strong><span>Total</span></div>
          <div><strong>{counts.Active}</strong><span>In progress</span></div>
          <div><strong>{counts.Completed}</strong><span>Completed</span></div>
          <div><strong>{counts.Failed}</strong><span>Failed</span></div>
        </div>

        <nav
          className="downloads-filters"
          aria-label="Filter downloads"
          data-active-index={(["All", "Active", "Failed", "Completed"] as const).indexOf(filter)}
        >
          <span className="downloads-filter-indicator" aria-hidden="true" />
          {(["All", "Active", "Failed", "Completed"] as const).map(value => (
            <button key={value} className={filter === value ? "selected" : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {value}<span>{counts[value]}</span>
            </button>
          ))}
        </nav>

        {displayedDownloads.length === 0 ? (
          <div className="downloads-empty">
            <span className="downloads-empty-cookie" aria-hidden="true">
              <svg viewBox="0 0 100 100" focusable="false">
                <path d="M91.86 62.13C100 80.91 80.97 99.97 62.18 91.86C60.82 91.27 59.46 90.69 58.1 90.1C52.93 87.87 47.07 87.87 41.9 90.11C40.56 90.7 39.21 91.28 37.87 91.86C19.09 100 0.03 80.97 8.14 62.18C8.73 60.82 9.31 59.46 9.9 58.1C12.13 52.93 12.13 47.07 9.89 41.9C9.3 40.56 8.72 39.21 8.14 37.87C0 19.09 19.03 0.03 37.82 8.14C39.18 8.73 40.54 9.31 41.9 9.9C47.07 12.13 52.93 12.13 58.1 9.89C59.44 9.3 60.79 8.72 62.13 8.14C80.91 0 99.97 19.03 91.86 37.82C91.27 39.18 90.69 40.54 90.1 41.9C87.87 47.07 87.87 52.93 90.11 58.1C90.7 59.44 91.28 60.79 91.86 62.13Z" />
              </svg>
              <span className="miru-symbol">download</span>
            </span>
            <h2>Your downloads will appear here</h2>
            <p>Save an image or send it to PhotoPrism to see its progress here.</p>
          </div>
        ) : visibleDownloads.length === 0 ? (
          <div className="downloads-empty downloads-empty-filtered">
            <h2>No {filter.toLowerCase()} downloads</h2>
            <p>There aren't any downloads in this category right now.</p>
            <button onClick={() => setFilter("All")}>Show all downloads</button>
          </div>
        ) : (
          <div className="downloads-list">
            {visibleDownloads.map(download => {
              const isDemo = download.path === "__miru_slow_download_demo__";
              const complete = ["Saved", "Uploaded"].includes(download.status);
              const uploaded = download.status === "Uploaded";
              const uploading = download.status === "Uploading";
              const failed = download.status.startsWith("Failed");
              const busy = retrying.includes(download.path) || ["Downloading", "Uploading"].includes(download.status);
              const progress = download.totalBytes
                ? Math.min(100, (download.downloadedBytes / download.totalBytes) * 100)
                : 0;
              const statusLabel = uploaded ? "Uploaded" : complete ? "Saved" : failed ? "Failed" : uploading ? "Uploading" : "Downloading";

              return (
                <article className={`downloads-card ${failed ? "is-failed" : complete ? "is-complete" : "is-active"}`} key={download.path}>
                  <div className={`downloads-thumbnail${isDemo ? " downloads-thumbnail-demo" : ""}`}>
                    {isDemo ? <span className="miru-symbol" aria-hidden="true">download</span> : <img
                      src={displayMediaUrl(download.previewUrl, download.source)}
                      referrerPolicy={imageReferrerPolicy(displayMediaUrl(download.previewUrl, download.source))}
                      alt=""
                      loading="lazy"
                    />}
                  </div>
                  <div className="downloads-details">
                    <div className="downloads-file-heading">
                      <div className="downloads-file-title">
                        <h3 title={download.name}>{download.name}</h3>
                        <span>{download.source} <span aria-hidden="true">·</span> {download.fileType}</span>
                      </div>
                      <span className={`downloads-status ${complete ? "complete" : failed ? "failed" : "active"}`}>
                        <span className="downloads-status-dot" />{statusLabel}
                      </span>
                    </div>

                    <div className="downloads-progress-info">
                      <span>{complete ? "Finished" : failed ? "Transfer interrupted" : download.fileType === "ZIP" ? "Building page archive" : uploading ? "Sending to PhotoPrism" : "Saving file"}</span>
                      <span>{complete ? "100%" : download.totalBytes ? `${Math.round(progress)}%` : busy ? "Working…" : "Waiting"}</span>
                    </div>
                    <WavyProgress
                      value={complete ? 100 : download.totalBytes === null && busy ? 42 : progress}
                      ariaLabel={`${download.name} progress`}
                      status={failed ? "failed" : complete ? "complete" : "active"}
                      className="downloads-progress"
                    />

                    <div className="downloads-card-footer">
                      <span className="downloads-location" title={isDemo ? "Temporary preview only. No file is being written." : download.destination || download.path}>
                        <span className="miru-symbol" aria-hidden="true">{isDemo ? "science" : uploaded ? "cloud_done" : "folder"}</span>
                        {isDemo ? "Simulated transfer · no file created" : download.destination || download.path}
                      </span>
                      <div className="downloads-item-actions">
                        {failed && download.fileType !== "ZIP" && (
                          <button className="downloads-retry" onClick={() => retryDownload(download)} disabled={busy}>
                            <span className="miru-symbol" aria-hidden="true">refresh</span>{retrying.includes(download.path) ? "Retrying…" : "Retry"}
                          </button>
                        )}
                        {!isDemo && <button
                          className="downloads-remove"
                          title="Remove from history"
                          aria-label={`Remove ${download.name} from history`}
                          onClick={() => setDownloads(current => current.filter(item => item.path !== download.path))}
                        ><span className="miru-symbol" aria-hidden="true">close</span></button>}
                      </div>
                    </div>
                    {failed && <p className="downloads-error">{download.status.replace(/^Failed:\\s*/, "")}</p>}
                    {!complete && !failed && download.totalBytes !== null && (
                      <p className="downloads-byte-count">{download.fileType === "ZIP" ? `${download.downloadedBytes} of ${download.totalBytes} images added` : uploading ? `Step ${download.downloadedBytes} of ${download.totalBytes}` : `${formatBytes(download.downloadedBytes)} of ${formatBytes(download.totalBytes)}`}</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
