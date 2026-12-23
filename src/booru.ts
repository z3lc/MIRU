
import { invoke } from "@tauri-apps/api/core";

export type MediaKind = "image" | "gif" | "video";

export type BooruPost = {
  id: number;
  sourceId?: string;
  source: string;
  title?: string;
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
  description?: string;
  downloadUrl?: string;
  similarity?: number;
};

export type SearchPagination = {
  page: number;
  totalPages?: number;
  hasMore: boolean;
  hasResults: boolean;
  endReached: boolean;
};

export type BooruDefinition = { name: string; base_url: string; posts_path: string; adapter: string; description: string; limitation?: string; credentials: string[]; required_credentials?: string[]; authenticated?: boolean; user_needed?: boolean; user_id_needed?: boolean; pass_needed?: boolean; api_key_needed?: boolean; auth: string; page_size?: number; rate_limit_ms?: number; referer?: boolean; media_hosts?: string[] };
const booruConfigFiles = import.meta.glob("./boorus/*.conf", { eager: true, query: "?raw", import: "default" }) as Record<string, string>;
export const BOORU_CONFIGS: BooruDefinition[] = Object.values(booruConfigFiles).map(raw => JSON.parse(raw) as BooruDefinition);
export const SOURCES = BOORU_CONFIGS.map(config => config.name);
export async function getAvailableBooruConfigs(): Promise<BooruDefinition[]> {
  try {
    return await invoke<BooruDefinition[]>("list_booru_configs");
  } catch {
    return BOORU_CONFIGS;
  }
}
export const SOURCE_INFO: Record<string, { description: string; limitation?: string; credentials?: string[] }> = Object.fromEntries(
  BOORU_CONFIGS.map(config => [config.name, { description: config.description, limitation: config.limitation, credentials: config.credentials }])
);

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
  providers?: string[];
};

const AUTOCOMPLETE_PROVIDERS = ["Danbooru", "Yande.re", "Konachan", "Konachan.net", "Safebooru", "Gelbooru", "Rule34", "TBIB", "Sakugabooru", "Genboard", "IIBooru", "Safebooru.donmai.us", "Xbooru", "HypnoHub", "Sankaku Complex", "Idol Complex", "Derpibooru", "Ponybooru", "Twibooru", "Wallpaper Engine"];

export type UserSuggestion = { name: string };

export async function getUserSuggestions(source: string, query: string) {
  const providers = source === "All" ? ["Danbooru"] : source.split("|");
  if (!providers.includes("Danbooru")) return [];
  return invoke<UserSuggestion[]>("autocomplete_users", { source: "Danbooru", query });
}

export async function getTagSuggestions(source: string, query: string, contextTags: string[] = []) {
  if (source !== "All" && !source.includes("|")) {
    return invoke<TagSuggestion[]>("autocomplete_tags", { source, query, contextTags });
  }

  let providers: string[];
  if (source === "All") {
    const configs = await getAvailableBooruConfigs();
    const customProviders = configs
      .filter(config => !AUTOCOMPLETE_PROVIDERS.includes(config.name) && ["danbooru", "moebooru", "gelbooru", "philomena", "booru_on_rails"].includes(config.adapter))
      .map(config => config.name);
    providers = [...AUTOCOMPLETE_PROVIDERS, ...customProviders];
  } else {
    providers = source.split("|").filter(Boolean);
  }
  const results = await Promise.allSettled(
    providers.map(async provider => ({
      provider,
      suggestions: await invoke<TagSuggestion[]>("autocomplete_tags", {
        source: provider,
        query,
        contextTags,
      }),
    }))
  );

  const merged = new Map<string, TagSuggestion>();
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const suggestion of result.value.suggestions) {
      const key = suggestion.name.toLowerCase();
      const existing = merged.get(key);
      if (existing) {
        existing.providers = [...(existing.providers ?? []), result.value.provider];
        if (suggestion.count != null && (existing.count == null || suggestion.count > existing.count)) {
          existing.count = suggestion.count;
        }
      } else {
        merged.set(key, { ...suggestion, providers: [result.value.provider] });
      }
    }
  }
  return [...merged.values()]
    .sort((a, b) => (b.count ?? -1) - (a.count ?? -1))
    .slice(0, 10);
}
