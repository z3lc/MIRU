import type { BooruPost } from "../booru";

export function postKey(post: BooruPost): string {
  return `${post.source}:${post.id}`;
}

export function localFavouriteMediaUrl(post: BooruPost): string {
  return `miru-favourite://localhost/${encodeURIComponent(postKey(post))}`;
}

export function imageReferrerPolicy(url: string): "no-referrer" | undefined {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "yande.re" || host.endsWith(".yande.re")
      ? "no-referrer"
      : undefined;
  } catch {
    return undefined;
  }
}

const MEDIA_PROXY_HOSTS = new Set([
  "files.yande.re",
  "assets.yande.re",
  "cdn.donmai.us",
  "danbooru.donmai.us",
  "konachan.com",
  "konachan.net",
  "safebooru.org",
  "gelbooru.com",
  "img1.gelbooru.com",
  "img2.gelbooru.com",
  "img3.gelbooru.com",
  "img4.gelbooru.com",
  "img5.gelbooru.com",
  "img6.gelbooru.com",
  "img7.gelbooru.com",
  "img8.gelbooru.com",
  "img9.gelbooru.com",
  "img10.gelbooru.com",
  "tbib.org",
  "www.sakugabooru.com",
  "static1.e621.net",
  "static1.e926.net",
  "w.wallhaven.cc",
  "th.wallhaven.cc",
  "wallhaven.cc",
  "tse1.mm.bing.net",
  "images.steamusercontent.com",
  "steamuserimages-a.akamaihd.net",
  "wimg.rule34.xxx",
  "api-cdn.rule34.xxx",
]);

export function displayMediaUrl(url: string, _source?: string): string {
  try {
    const parsed = new URL(url);
    // Android WebView does not reliably dispatch Tauri custom URI-scheme requests.
    // Keep media on HTTPS there; desktop platforms use the native validated proxy/cache.
    if (typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent)) return url;
    if (parsed.protocol !== "https:" || !MEDIA_PROXY_HOSTS.has(parsed.hostname.toLowerCase())) return url;
    return `miru-media://localhost/${encodeURIComponent(url)}`;
  } catch {
    return url;
  }
}

export function getResolution(post: BooruPost): string | null {
  const largest = Math.max(post.width || 0, post.height || 0);
  if (!largest) return null;
  if (largest >= 3840) return "4K";
  if (largest >= 2560) return "2K";
  if (largest >= 1920) return "1080p";
  return "LOW";
}

export function getMediaBadge(post: BooruPost): string {
  if (post.fileType && post.fileType !== "IMAGE") return post.fileType.toUpperCase();
  if (post.mediaKind === "gif") return "GIF";
  if (post.mediaKind === "video") return "VIDEO";
  return "IMAGE";
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function getImageForPost(post: BooruPost, quality: "full" | "medium" | "low"): string {
  if (post.mediaKind === "video") return post.imageUrl;
  const selected = post.mediaKind === "gif" || quality === "full"
    ? post.imageUrl
    : quality === "medium"
      ? post.sampleUrl || post.imageUrl
      : post.previewUrl || post.sampleUrl || post.imageUrl;
  return displayMediaUrl(selected, post.source);
}
