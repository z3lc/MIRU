import type { Dispatch, SetStateAction } from "react";
import { displayMediaUrl, formatBytes, imageReferrerPolicy } from "../../lib/media";
import type { Download } from "../../types/download";
type Props = { downloads:Download[]; setDownloads:Dispatch<SetStateAction<Download[]>> };
export function DownloadsPage({downloads,setDownloads}:Props) {
  return (
<section className="downloads-page">
    <div className="downloads-main">
      <div className="downloads-page-heading">
        <div>
          <span className="settings-eyebrow">YOUR LIBRARY</span>
          <h1>Downloads</h1>
          <p>Your saved artwork and media, all in one place.</p>
        </div>

        <div className="downloads-actions">
          <span>{downloads.length} files</span>
{downloads.some(item =>
  item.status === "Saved" || item.status === "Uploaded"
) && (
<button
  onClick={() => {
    if (!window.confirm("Clear completed entries from download history? Downloaded files will not be deleted.")) return;
    setDownloads(current =>
      current.filter(item =>
        item.status !== "Saved" && item.status !== "Uploaded"
      )
    )
  }}
>
  Clear completed
</button>
          )}
        </div>
      </div>

      {downloads.length === 0 ? (
        <div className="downloads-empty">
          <span>↓</span>
          <h2>Nothing here yet</h2>
          <p>Save something from the gallery and it'll appear here.</p>
        </div>
      ) : (
        <div className="downloads-list">
          {downloads.map((download, index) => {
            const progress = download.totalBytes
              ? Math.min(
                  100,
                  (download.downloadedBytes / download.totalBytes) * 100
                )
              : 0;

const complete =
  download.status === "Saved" || download.status === "Uploaded";
const uploaded = download.status === "Uploaded";
const uploading = download.status === "Uploading";
const failed = download.status.startsWith("Failed");

            return (
              <article
                className="downloads-card"
                key={`${download.path}-${index}`}
              >
                <div className="downloads-thumbnail">
                  <img
                    src={displayMediaUrl(download.previewUrl, download.source)}
                    referrerPolicy={imageReferrerPolicy(displayMediaUrl(download.previewUrl, download.source))}
                    alt=""
                    loading="lazy"
                  />
                </div>

                <div className="downloads-details">
                  <div className="downloads-file-heading">
                    <div>
                      <h3>{download.name}</h3>
                      <span>
                        {download.source} · {download.fileType}
                      </span>
                    </div>

                    <span
                      className={`downloads-status ${
                        complete ? "complete" : failed ? "failed" : "active"
                      }`}
                    >
                      {uploaded ? "Uploaded" : complete ? "Saved" : failed ? "Failed" : uploading ? "Uploading" : "Downloading"}
                    </span>
                  </div>

                  <div className="downloads-progress-info">
                    <span>
                      {formatBytes(download.downloadedBytes)}
                      {download.totalBytes
                        ? ` / ${formatBytes(download.totalBytes)}`
                        : " downloaded"}
                    </span>

                    <span>
                      {complete
                        ? "100%"
                        : download.totalBytes
                          ? `${Math.round(progress)}%`
                          : "Preparing..."}
                    </span>
                  </div>

                  <div className="downloads-progress">
                    <div
                      className={
                        `downloads-progress-fill ${
                          failed ? "failed" : complete ? "complete" : ""
                        }`
                      }
                      style={{
                        width: complete ? "100%" : `${progress}%`,
                      }}
                    />
                  </div>

<div className="downloads-location">
  <span>↳</span>
  <span title={download.destination || download.path}>
    {download.destination || download.path}
  </span>
</div>

                  {failed && (
                    <p className="downloads-error">{download.status}</p>
                  )}
                </div>

                <button
                  className="downloads-remove"
                  title="Remove from list"
                  onClick={() =>
                    setDownloads(current =>
                      current.filter((_, i) => i !== index)
                    )
                  }
                >
                  ×
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  </section>
  );
}
