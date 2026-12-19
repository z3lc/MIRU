
import { invoke } from "@tauri-apps/api/core";

export type MediaKind = "image" | "gif" | "video";

export type BooruPost = {
  id: number;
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
};

export const SOURCES = [
  "Danbooru",
  "Yande.re",
  "Konachan",
  "Safebooru",
];

export async function searchBoorus(
  source: string,
  tags: string,
  page = 1,
  cacheSizeMb = 512
) {
  return invoke<{ posts: BooruPost[]; errors: string[] }>(
    "search_boorus",
    {
      source,
      tags,
      page,
      cacheSizeMb,
    }
  );
}
