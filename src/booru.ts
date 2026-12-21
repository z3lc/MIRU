
import { invoke } from "@tauri-apps/api/core";

export type MediaKind = "image" | "gif" | "video";

export type BooruPost = {
  id: number;
  sourceId?: string;
  source: string;
  postUrl: string;
  imageUrl: string;
  sampleUrl: string;
  previewUrl: string;
  tags: string[];
  rating: string;
  score: number;
  artist: string;
  width: number;
  height: number;
  fileType: string;
  mediaKind: MediaKind;
  tagCategories?: Record<string, string[]>;
  md5?: string;
  colors?: string[];
  createdAt?: string | number;
  fileSize?: number;
};

export type SearchPagination = {
  page: number;
  totalPages?: number;
  hasMore: boolean;
  hasResults: boolean;
  endReached: boolean;
};

export const SOURCES = [
  "Danbooru",
  "Yande.re",
  "Konachan",
  "Safebooru",
  "Gelbooru",
  "Rule34",
  "TBIB",
  "e621",
  "e926",
  "Sakugabooru",
  "Wallhaven",
  "Realbooru",
  "Xbooru",
  "Genboard",
  "HypnoHub",
  "Bing Wallpapers",
];

export const SOURCE_INFO: Record<string, { description: string; limitation?: string; credentials?: string[] }> = {
  "Danbooru": { description: "Best all-rounder. Excellent character, artist, copyright and series tagging.", limitation: "Guests and Member accounts: two tags per search. Higher account tiers allow more.", credentials: ["username", "apiKey"] },
  "Yande.re": { description: "Excellent high-quality anime illustrations and large-resolution artwork.", limitation: "Some full-size media URLs can fail inside embedded WebViews." },
  "Konachan": { description: "Excellent anime wallpapers, large illustrations and high-resolution artwork.", limitation: "More wallpaper-oriented than general-purpose archives." },
  "Safebooru": { description: "Good for SFW anime artwork and general character searches.", limitation: "Safe-focused catalogue, not intended for explicit content." },
  "Gelbooru": { description: "Huge anime archive. Excellent character, series, artist and explicit artwork tagging.", limitation: "API authentication required. User ID and API key.", credentials: ["userId", "apiKey"] },
  "Rule34": { description: "Dedicated explicit anime archive. Excellent for specific characters, series and adult artwork.", limitation: "API keys mandatory. Requires User ID and API key.", credentials: ["userId", "apiKey"] },
  "TBIB": { description: "Large explicit anime archive for alternative results and niche artwork.", limitation: "Explicit-focused catalogue; service reliability and limits can vary." },
  "e621": { description: "Excellent metadata and highly detailed tagging. Specialises in furry artwork and animation.", limitation: "Furry-focused. Requires descriptive User-Agent and strict rate-limit compliance.", credentials: ["username", "apiKey"] },
  "e926": { description: "SFW counterpart to e621. Detailed furry artwork and character tagging.", limitation: "Furry-focused and safe-only." },
  "Sakugabooru": { description: "Specialist anime animation archive. Excellent for keyframes, animators and animation artwork.", limitation: "Highly specialised; not a general wallpaper archive." },
  "Wallhaven": { description: "Excellent dedicated wallpaper archive. Great for 1440p, 4K, ultrawide and high-resolution artwork.", limitation: "Restricted content access may require an API key.", credentials: ["apiKey"] },
  "Realbooru": { description: "Realbooru image archive.", limitation: "Original file links can be unavailable for some older posts." },
  "Xbooru": { description: "Anime image archive with Gelbooru style search.", limitation: "Cloudflare may deny requests with HTTP 403." },
  "Genboard": { description: "Genshiken ITB image archive." },
  "HypnoHub": { description: "HypnoHub image archive.", limitation: "Content is subject to the site's restrictions." },
  "Bing Wallpapers": { description: "Recent Bing daily wallpapers and photographer attribution.", limitation: "Feed covers recent images, not a historical archive." },
};

export async function searchBoorus(
  source: string,
  tags: string,
  page = 1,
  cacheSizeMb = 512,
  sourceOptions: Record<string, Record<string, string>> = {},
  nsfw = false
) {
  return invoke<{ posts: BooruPost[]; errors: string[]; pagination: SearchPagination }>(
    "search_boorus",
    {
      source,
      tags,
      page,
      cacheSizeMb,
      sourceOptions,
      nsfw,
    }
  );
}

export type TagSuggestion = {
  name: string;
  category?: string | null;
  count?: number | null;
};

export async function getTagSuggestions(source: string, query: string, contextTags: string[] = []) {
  return invoke<TagSuggestion[]>("autocomplete_tags", { source, query, contextTags });
}
