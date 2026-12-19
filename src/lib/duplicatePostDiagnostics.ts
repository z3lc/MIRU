import type { BooruPost } from "../booru";

export function logDuplicatePostKeys(
  stage: string,
  posts: BooruPost[],
  context: Record<string, unknown> = {},
) {
  if (!import.meta.env.DEV) return;

  const groups = new Map<string, BooruPost[]>();
  for (const post of posts) {
    const key = `${post.source}:${post.id}`;
    const group = groups.get(key);
    if (group) group.push(post);
    else groups.set(key, [post]);
  }

  const duplicates = [...groups.entries()]
    .filter(([, matches]) => matches.length > 1)
    .map(([key, matches]) => ({
      key,
      count: matches.length,
      imageUrls: matches.map(post => post.imageUrl),
    }));

  if (duplicates.length) {
    console.info("[MIRU duplicate trace]", { stage, ...context, duplicates });
  }
}
