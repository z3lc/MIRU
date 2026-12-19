import type { BooruPost } from "../booru";

export function postKey(post: BooruPost): string {
  return `${post.source}:${post.id}`;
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

export function displayMediaUrl(url: string, source?: string): string {
  if (source !== "Yande.re") return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "files.yande.re") return url;
    return `miru-yande://localhost/${encodeURIComponent(url)}`;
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
