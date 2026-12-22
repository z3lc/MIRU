import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { documentDir, join } from "@tauri-apps/api/path";
import type { BooruPost } from "../../booru";
import type { Download } from "../../types/download";
import type { Settings } from "../../types/settings";
import type { Dispatch, SetStateAction } from "react";
import { isIos } from "../../lib/platform";

export function useMediaActions(settings:Settings,setDownloads:Dispatch<SetStateAction<Download[]>>,clearSelection:()=>void,onSuccessfulMedia: (post:BooruPost)=>void = () => {}) {
async function addToPhotoPrism(post: BooruPost) {
  const cleanUrl = post.imageUrl.split("?")[0];
  const extension = cleanUrl.split(".").pop()?.toLowerCase() || "jpg";

  const filename =
    `miru-${post.source.toLowerCase().replace(/[^a-z0-9]/g, "")}-${post.id}.${extension}`;

  // Internal unique ID. This is not a real filesystem path.
  const uploadId = `photoprism://${Date.now()}-${post.source}-${post.id}`;

  const download: Download = {
    name: filename,
    path: uploadId,
    destination: "PhotoPrism",
    url: post.imageUrl,
    previewUrl: post.previewUrl || post.sampleUrl || post.imageUrl,
    source: post.source,
    fileType: post.fileType || extension.toUpperCase(),
    status: "Uploading",
    downloadedBytes: 0,
    totalBytes: null,
  };

  setDownloads(current => [download, ...current]);
  clearSelection();

  try {
    await invoke<string>("photoprism_upload", {
      serverUrl: settings.photoPrismUrl,
      imageUrl: post.imageUrl,
      provider: post.source,
      postId: post.sourceId || String(post.id),
    });
    onSuccessfulMedia(post);

    setDownloads(current =>
      current.map(item =>
        item.path === uploadId
          ? { ...item, status: "Uploaded" }
          : item
      )
    );
  } catch (error) {
    console.error("MIRU PhotoPrism upload failed:", error);

    setDownloads(current =>
      current.map(item =>
        item.path === uploadId
          ? { ...item, status: `Failed: ${String(error)}` }
          : item
      )
    );
  }
}

 async function saveImage(post: BooruPost) {
  const url = post.imageUrl;
  const cleanUrl = url.split("?")[0];
  const urlExtension = cleanUrl.split(".").pop()?.toLowerCase();

  const allowed = [
    "jpg", "jpeg", "png", "gif", "webp",
    "avif", "mp4", "webm",
  ];

  const isWallpaperEngine = post.source === "Wallpaper Engine";
  const extension = isWallpaperEngine
    ? (post.fileType === "WEBM" ? "webm" : post.fileType === "MP4" ? "mp4" : "mp4")
    : allowed.includes(urlExtension || "")
      ? urlExtension!
      : "jpg";

  const filenameBase = isWallpaperEngine
    ? (post.title || `Wallpaper Engine ${post.id}`)
        .replace(/[^\w .()-]/g, "_")
        .trim()
        .slice(0, 96)
    : `miru-${post.source.toLowerCase().replace(/[^a-z0-9]/g, "")}-${post.id}`;
  const filename = `${filenameBase || `Wallpaper Engine ${post.id}`}.${extension}`;

  try {
    const ios = isIos();
    const selectedPath = ios
      ? await join(await documentDir(), filename)
      : await save({
      title: isWallpaperEngine ? "Save video wallpaper" : "Save media",
      defaultPath: filename,
      filters: [{
        name: isWallpaperEngine ? "Video wallpaper" : "Media",
        extensions: isWallpaperEngine ? ["mp4", "webm"] : [extension],
      }],
    });

    if (!selectedPath) return;
    const path = selectedPath;

    const download: Download = {
      name: filename,
      path,
      url,
      previewUrl: post.previewUrl || post.sampleUrl || url,
      source: post.source,
      fileType: post.fileType || extension.toUpperCase(),
      status: "Downloading",
      downloadedBytes: 0,
      totalBytes: null,
    };




setDownloads(current => [download, ...current]);
clearSelection();

    try {
      const savedPath = isWallpaperEngine && !post.downloadUrl
        ? await invoke<string>("download_steam_workshop_item", {
            publishedFileId: post.sourceId || String(post.id),
            path: selectedPath,
          })
        : await invoke<string>("download_image", {
            url: post.downloadUrl || url,
            path: selectedPath,
            filename,
          });
      onSuccessfulMedia(post);
      const savedName = savedPath.split(/[\\/]/).pop() || filename;
      const savedExtension = savedName.split(".").pop()?.toUpperCase() || post.fileType || extension.toUpperCase();

      setDownloads(current =>
        current.map(item =>
          item.path === path
            ? { ...item, name: savedName, path: savedPath, fileType: savedExtension, destination: ios ? "Files · On My iPhone · MIRU" : item.destination, status: "Saved" }
            : item
        )
      );
    } catch (error) {
      console.error("MIRU download failed:", error);

      setDownloads(current =>
        current.map(item =>
          item.path === path
            ? { ...item, status: `Failed: ${String(error)}` }
            : item
        )
      );
    }
  } catch (error) {
    console.error("Could not open save dialog:", error);
  }
}


  return { addToPhotoPrism, saveImage };
}
