import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { documentDir, join } from "@tauri-apps/api/path";
import type { BooruPost } from "../../booru";
import type { Download } from "../../types/download";
import type { Settings } from "../../types/settings";
import type { Dispatch, SetStateAction } from "react";
import { isIos } from "../../lib/platform";

function extensionFor(post: BooruPost) {
  const allowed = ["jpg", "jpeg", "png", "gif", "webp", "avif", "mp4", "webm"];
  const type = post.fileType?.toLowerCase() || "";
  if (type === "mp4" || type === "webm") return type;
  const fromUrl = post.imageUrl.split("?")[0].split(".").pop()?.toLowerCase() || "";
  return allowed.includes(fromUrl) ? fromUrl : allowed.includes(type) ? type : "jpg";
}
function filenameFor(post: BooruPost, template: string) {
  const safe = (value: string) => value.normalize("NFKD").replace(/[^a-zA-Z0-9 ._()-]/g, "_").trim().slice(0, 96);
  const fallback = post.source === "Wallpaper Engine" ? (post.title || `Wallpaper Engine ${post.id}`) : `${post.source}-${post.id}`;
  const expanded = template.split("{source}").join(post.source.toLowerCase().replace(/[^a-z0-9]/g, "")).split("{id}").join(String(post.sourceId || post.id)).split("{artist}").join(post.artist || "unknown").split("{title}").join(post.title || "");
  const base = safe(expanded.trim() || fallback).replace(/\.[a-z0-9]{2,5}$/i, "");
  return `${base || "miru-media"}.${extensionFor(post)}`;
}

export function useMediaActions(settings: Settings, setDownloads: Dispatch<SetStateAction<Download[]>>, clearSelection: () => void, onSuccessfulMedia: (post: BooruPost) => void = () => {}) {
  async function addToPhotoPrism(post: BooruPost) {
    if (post.source === "Wallpaper Engine") throw new Error("Wallpaper Engine items cannot be uploaded to PhotoPrism.");
    const filename = filenameFor(post, settings.downloadFilenameTemplate);
    const uploadId = `photoprism://${Date.now()}-${post.source}-${post.id}`;
    const download: Download = { name: filename, path: uploadId, destination: "PhotoPrism", url: post.imageUrl, previewUrl: post.previewUrl || post.sampleUrl || post.imageUrl, source: post.source, fileType: post.fileType || extensionFor(post).toUpperCase(), status: "Uploading", downloadedBytes: 0, totalBytes: 3 };
    setDownloads(current => [download, ...current]);
    try {
      await invoke<string>("photoprism_upload", { serverUrl: settings.photoPrismUrl, imageUrl: post.imageUrl, provider: post.source, postId: post.sourceId || String(post.id), progressId: uploadId });
      onSuccessfulMedia(post);
      setDownloads(current => current.map(item => item.path === uploadId ? { ...item, status: "Uploaded" } : item));
    } catch (error) {
      setDownloads(current => current.map(item => item.path === uploadId ? { ...item, status: `Failed: ${String(error)}` } : item));
      throw error;
    }
  }

  async function saveImage(post: BooruPost) {
    const filename = filenameFor(post, settings.downloadFilenameTemplate);
    try {
      const ios = isIos();
      const selectedPath = ios ? await join(await documentDir(), filename) : await save({ title: "Save media", defaultPath: filename, filters: [{ name: "Media", extensions: [extensionFor(post)] }] });
      if (!selectedPath) return;
      const download: Download = { name: filename, path: selectedPath, url: post.imageUrl, previewUrl: post.previewUrl || post.sampleUrl || post.imageUrl, source: post.source, fileType: post.fileType || extensionFor(post).toUpperCase(), status: "Downloading", downloadedBytes: 0, totalBytes: null };
      setDownloads(current => [download, ...current]);
      clearSelection();
      try {
        const savedPath = post.source === "Wallpaper Engine" && !post.downloadUrl
          ? await invoke<string>("download_steam_workshop_item", { publishedFileId: post.sourceId || String(post.id), path: selectedPath })
          : await invoke<string>("download_image", { url: post.downloadUrl || post.imageUrl, path: selectedPath, filename });
        onSuccessfulMedia(post);
        const savedName = savedPath.split(/[\\/]/).pop() || filename;
        setDownloads(current => current.map(item => item.path === selectedPath ? { ...item, name: savedName, path: savedPath, destination: ios ? "Files · On My iPhone · MIRU" : item.destination, status: "Saved" } : item));
      } catch (error) {
        setDownloads(current => current.map(item => item.path === selectedPath ? { ...item, status: `Failed: ${String(error)}` } : item));
        throw error;
      }
    } catch (error) {
      if (String(error).includes("cancel")) return;
      console.error("MIRU save failed:", error);
      throw error;
    }
  }

  async function saveSelectedToFile(posts: BooruPost[]) {
    if (!posts.length) return;
    const directory = await open({ directory: true, multiple: false, title: "Choose where to save selected media" });
    if (!directory || Array.isArray(directory)) return;
    clearSelection();
    const usedNames = new Set<string>();
    for (const post of posts) {
      const originalName = filenameFor(post, settings.downloadFilenameTemplate);
      const dot = originalName.lastIndexOf(".");
      const stem = dot > 0 ? originalName.slice(0, dot) : originalName;
      const extension = dot > 0 ? originalName.slice(dot) : "";
      let filename = originalName;
      let suffix = 2;
      while (usedNames.has(filename.toLowerCase())) filename = `${stem} (${suffix++})${extension}`;
      usedNames.add(filename.toLowerCase());
      const path = await join(directory, filename);
      setDownloads(current => [{ name: filename, path, url: post.imageUrl, previewUrl: post.previewUrl || post.imageUrl, source: post.source, fileType: extensionFor(post).toUpperCase(), status: "Downloading", downloadedBytes: 0, totalBytes: null }, ...current]);
      try {
        const savedPath = post.source === "Wallpaper Engine" && !post.downloadUrl
          ? await invoke<string>("download_steam_workshop_item", { publishedFileId: post.sourceId || String(post.id), path })
          : await invoke<string>("download_image", { url: post.downloadUrl || post.imageUrl, path, filename });
        onSuccessfulMedia(post);
        setDownloads(current => current.map(item => item.path === path ? { ...item, path: savedPath, status: "Saved" } : item));
      } catch (error) {
        setDownloads(current => current.map(item => item.path === path ? { ...item, status: `Failed: ${String(error)}` } : item));
      }
    }
  }

  async function addSelectedToPhotoPrism(posts: BooruPost[]) {
    if (!posts.length) return;
    clearSelection();
    for (const post of posts) {
      try { await addToPhotoPrism(post); }
      catch (error) { console.warn(`PhotoPrism upload failed for ${post.source} #${post.id}:`, error); }
    }
  }

  async function savePostsToZip(posts: BooruPost[], archiveName = "miru-selection-stack", dialogTitle = "Save MIRU stack as ZIP", sourceLabel = "MIRU selection stack") {
    if (!posts.length) return;
    const filename = `${archiveName}-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
    const path = await save({ title: dialogTitle, defaultPath: filename, filters: [{ name: "ZIP archive", extensions: ["zip"] }] });
    if (!path) return;
    const usedNames = new Set<string>();
    const entries = posts.map(post => {
      const originalName = filenameFor(post, settings.downloadFilenameTemplate);
      const dot = originalName.lastIndexOf(".");
      const stem = dot > 0 ? originalName.slice(0, dot) : originalName;
      const extension = dot > 0 ? originalName.slice(dot) : "";
      let name = originalName;
      let suffix = 2;
      while (usedNames.has(name.toLowerCase())) name = `${stem} (${suffix++})${extension}`;
      usedNames.add(name.toLowerCase());
      return { url: post.downloadUrl || post.imageUrl, filename: name };
    });
    const id = `zip://${Date.now()}`;
    setDownloads(current => [{ name: filename, path: id, destination: path, url: "", previewUrl: posts[0]?.previewUrl || "", source: sourceLabel, fileType: "ZIP", status: "Downloading", downloadedBytes: 0, totalBytes: posts.length }, ...current]);
    try {
      const savedPath = await invoke<string>("download_page_zip", { entries, path, progressId: id });
      setDownloads(current => current.map(item => item.path === id ? { ...item, path: savedPath, status: "Saved" } : item));
    } catch (error) {
      setDownloads(current => current.map(item => item.path === id ? { ...item, status: `Failed: ${String(error)}` } : item));
      throw error;
    }
  }

  async function scrapePageToZip(posts: BooruPost[]) {
    return savePostsToZip(posts, "miru-page", "Save page archive", "MIRU page archive");
  }

  return { addToPhotoPrism, saveImage, saveSelectedToFile, addSelectedToPhotoPrism, scrapePageToZip, savePostsToZip };
}
