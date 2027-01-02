const META_TAG_NAMESPACES = new Set([
  "score", "rating", "order", "user", "profile", "id", "source", "width", "height",
  "mpixels", "date", "filetype", "md5", "parent", "pool", "fav", "status", "duration",
  "ratio", "limit", "page",
]);

function tokenize(query: string): string[] {
  const tokens: string[] = [];
  let token = "";
  let quoted = false;
  for (const character of query) {
    if (character === '"') {
      quoted = !quoted;
      token += character;
    } else if (!quoted && (character === "," || /\s/.test(character))) {
      if (token) tokens.push(token);
      token = "";
    } else {
      token += character;
    }
  }
  if (token) tokens.push(token);
  return tokens;
}

/** Expands positive aliases as parallel OR searches and negative aliases as exclusions. */
export function expandTagAliases(query: string, aliases: Record<string, string[]>): string[] {
  const normalized = new Map<string, string[]>();
  for (const [tag, values] of Object.entries(aliases)) {
    const canonical = tag.trim().toLowerCase();
    if (!canonical || !Array.isArray(values)) continue;
    const variants = [...new Set([tag.trim(), ...values.map(value => value.trim()).filter(Boolean)])];
    if (variants.length > 1) {
      for (const variant of variants) normalized.set(variant.toLowerCase(), variants);
    }
  }

  const tokens = tokenize(query);
  if (!tokens.length || !normalized.size) return [query];

  const negativeTokens: string[] = [];
  const positiveOptions: string[][] = [];
  let expanded = false;
  for (const token of tokens) {
    const negative = token.startsWith("-");
    const raw = negative ? token.slice(1) : token;
    if (raw.startsWith('"') || raw.endsWith('"')) {
      if (negative) negativeTokens.push(token);
      else positiveOptions.push([token]);
      continue;
    }
    const separator = raw.indexOf(":");
    if (separator >= 0 && META_TAG_NAMESPACES.has(raw.slice(0, separator).toLowerCase())) {
      if (negative) negativeTokens.push(token);
      else positiveOptions.push([token]);
      continue;
    }
    const variants = normalized.get(raw.toLowerCase());
    if (!variants) {
      if (negative) negativeTokens.push(token);
      else positiveOptions.push([token]);
      continue;
    }
    expanded = true;
    if (negative) negativeTokens.push(...variants.map(value => "-" + value));
    else positiveOptions.push(variants);
  }
  if (!expanded) return [query];

  let combinations = [negativeTokens];
  for (const options of positiveOptions) {
    const next: string[][] = [];
    for (const current of combinations) {
      for (const option of options) {
        next.push([...current, option]);
        if (next.length >= 32) break;
      }
      if (next.length >= 32) break;
    }
    combinations = next;
  }
  return [...new Set(combinations.map(parts => parts.join(" ")))].filter(Boolean);
}
