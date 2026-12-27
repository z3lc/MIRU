import { argbFromHex, hexFromArgb, themeFromSourceColor } from "@material/material-color-utilities";

export type MaterialPalettes = {
  light: Record<string, string>;
  dark: Record<string, string>;
};

const FALLBACK_SOURCE = "#b69be8";

function dominantHex(image: HTMLImageElement): string {
  const width = 48;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !image.naturalWidth || !image.naturalHeight) return FALLBACK_SOURCE;

  const scale = Math.max(width / image.naturalWidth, width / image.naturalHeight);
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  context.drawImage(image, (width - drawWidth) / 2, (width - drawHeight) / 2, drawWidth, drawHeight);

  const pixels = context.getImageData(0, 0, width, width).data;
  const buckets = new Map<string, { count: number; score: number; rgb: [number, number, number] }>();

  for (let index = 0; index < pixels.length; index += 16) {
    const alpha = pixels[index + 3];
    if (alpha < 180) continue;
    const r = pixels[index];
    const g = pixels[index + 1];
    const b = pixels[index + 2];
    const high = Math.max(r, g, b);
    const low = Math.min(r, g, b);
    const saturation = high - low;
    const brightness = (r * 0.2126 + g * 0.7152 + b * 0.0722);
    if (saturation < 24 || brightness < 24 || brightness > 242) continue;

    const qr = Math.round(r / 32) * 32;
    const qg = Math.round(g / 32) * 32;
    const qb = Math.round(b / 32) * 32;
    const key = `${qr},${qg},${qb}`;
    const bucket = buckets.get(key) ?? { count: 0, score: 0, rgb: [r, g, b] };
    bucket.count += 1;
    bucket.score += 0.55 + saturation / 255;
    buckets.set(key, bucket);
  }

  const winner = [...buckets.values()].sort((a, b) => b.score - a.score)[0];
  if (!winner) return FALLBACK_SOURCE;
  return `#${winner.rgb.map(value => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

function schemeTokens(scheme: { toJSON: () => Record<string, number> }, neutral: { tone: (tone: number) => number }, dark: boolean): Record<string, string> {
  const source = scheme.toJSON();
  const names = [
    "primary", "onPrimary", "primaryContainer", "onPrimaryContainer",
    "secondary", "onSecondary", "secondaryContainer", "onSecondaryContainer",
    "tertiary", "onTertiary", "tertiaryContainer", "onTertiaryContainer",
    "error", "onError", "errorContainer", "onErrorContainer",
    "background", "onBackground", "surface", "onSurface", "surfaceVariant",
    "onSurfaceVariant", "outline", "outlineVariant", "shadow", "scrim",
    "inverseSurface", "inverseOnSurface", "inversePrimary", "surfaceDim",
    "surfaceBright", "surfaceContainerLowest", "surfaceContainerLow",
    "surfaceContainer", "surfaceContainerHigh", "surfaceContainerHighest",
  ];
  const tokens: Record<string, string> = {};
  for (const name of names) {
    const value = source[name];
    if (typeof value === "number") tokens[`--md-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`] = hexFromArgb(value);
  }

  // Material Color Utilities 0.4 exposes the classic Scheme roles. Build the
  // newer Expressive surface-container roles from the same neutral tonal palette.
  const neutralTones = dark
    ? { surfaceDim: 6, surfaceBright: 24, surfaceContainerLowest: 4, surfaceContainerLow: 10, surfaceContainer: 12, surfaceContainerHigh: 17, surfaceContainerHighest: 22 }
    : { surfaceDim: 87, surfaceBright: 98, surfaceContainerLowest: 100, surfaceContainerLow: 96, surfaceContainer: 94, surfaceContainerHigh: 92, surfaceContainerHighest: 90 };
  for (const [name, tone] of Object.entries(neutralTones)) {
    const cssName = name.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
    tokens["--md-" + cssName] = hexFromArgb(neutral.tone(tone));
  }

  // Bridge the Material 3 tonal palette into MIRU's existing design tokens.
  tokens["--bg"] = tokens["--md-background"] ?? "#17151d";
  tokens["--surface"] = tokens["--md-surface-container-low"] ?? "#211e28";
  tokens["--surface-raised"] = tokens["--md-surface-container"] ?? "#282430";
  tokens["--surface-high"] = tokens["--md-surface-container-high"] ?? "#302b38";
  tokens["--ink"] = tokens["--md-on-surface"] ?? "#f1edf6";
  tokens["--ink-soft"] = tokens["--md-on-surface-variant"] ?? "#c8c1d0";
  tokens["--muted"] = tokens["--md-on-surface-variant"] ?? "#aaa2b2";
  tokens["--line"] = tokens["--md-outline-variant"] ?? "#494451";
  tokens["--line-strong"] = tokens["--md-outline"] ?? "#92899c";
  tokens["--accent"] = tokens["--md-primary"] ?? "#d0bcff";
  tokens["--accent-strong"] = tokens["--md-primary"] ?? "#d0bcff";
  tokens["--accent-wash"] = "color-mix(in srgb, var(--md-primary) 16%, transparent)";
  tokens["--accent-glow"] = "color-mix(in srgb, var(--md-primary) 22%, transparent)";
  return tokens;
}

export function createMaterialPalettes(image: HTMLImageElement): MaterialPalettes {
  try {
    const sourceColor = argbFromHex(dominantHex(image));
    const theme = themeFromSourceColor(sourceColor);
    return {
      light: schemeTokens(theme.schemes.light, theme.palettes.neutral, false),
      dark: schemeTokens(theme.schemes.dark, theme.palettes.neutral, true),
    };
  } catch (error) {
    // Cross-origin images without CORS headers cannot be sampled by canvas.
    console.debug("[MIRU] Wallpaper colour extraction unavailable:", error);
    const fallback = themeFromSourceColor(argbFromHex(FALLBACK_SOURCE));
    return {
      light: schemeTokens(fallback.schemes.light, fallback.palettes.neutral, false),
      dark: schemeTokens(fallback.schemes.dark, fallback.palettes.neutral, true),
    };
  }
}
