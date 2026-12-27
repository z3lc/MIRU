import { argbFromHex, Hct, hexFromArgb, SchemeTonalSpot, sourceColorFromImage } from "@material/material-color-utilities";

export type MaterialPalettes = {
  light: Record<string, string>;
  dark: Record<string, string>;
};

const FALLBACK_SOURCE = "#b69be8";

function tonalSpotTokens(source: number, dark: boolean): Record<string, string> {
  const scheme = new SchemeTonalSpot(Hct.fromInt(source), dark, 0);
  const roles = {
    primary: scheme.colors.primary(), onPrimary: scheme.colors.onPrimary(),
    primaryContainer: scheme.colors.primaryContainer(), onPrimaryContainer: scheme.colors.onPrimaryContainer(),
    secondary: scheme.colors.secondary(), onSecondary: scheme.colors.onSecondary(),
    secondaryContainer: scheme.colors.secondaryContainer(), onSecondaryContainer: scheme.colors.onSecondaryContainer(),
    tertiary: scheme.colors.tertiary(), onTertiary: scheme.colors.onTertiary(),
    tertiaryContainer: scheme.colors.tertiaryContainer(), onTertiaryContainer: scheme.colors.onTertiaryContainer(),
    error: scheme.colors.error(), onError: scheme.colors.onError(),
    errorContainer: scheme.colors.errorContainer(), onErrorContainer: scheme.colors.onErrorContainer(),
    background: scheme.colors.background(), onBackground: scheme.colors.onBackground(),
    surface: scheme.colors.surface(), onSurface: scheme.colors.onSurface(),
    surfaceVariant: scheme.colors.surfaceVariant(), onSurfaceVariant: scheme.colors.onSurfaceVariant(),
    outline: scheme.colors.outline(), outlineVariant: scheme.colors.outlineVariant(),
    shadow: scheme.colors.shadow(), scrim: scheme.colors.scrim(),
    inverseSurface: scheme.colors.inverseSurface(), inverseOnSurface: scheme.colors.inverseOnSurface(),
    inversePrimary: scheme.colors.inversePrimary(),
    surfaceDim: scheme.colors.surfaceDim(), surfaceBright: scheme.colors.surfaceBright(),
    surfaceContainerLowest: scheme.colors.surfaceContainerLowest(),
    surfaceContainerLow: scheme.colors.surfaceContainerLow(),
    surfaceContainer: scheme.colors.surfaceContainer(),
    surfaceContainerHigh: scheme.colors.surfaceContainerHigh(),
    surfaceContainerHighest: scheme.colors.surfaceContainerHighest(),
  };
  const tokens: Record<string, string> = {};
  for (const [name, value] of Object.entries(roles)) {
    tokens[`--md-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`] = hexFromArgb(scheme.getArgb(value));
  }

  // Keep MIRU's surface hierarchy neutral while retaining Tonal Spot's generated roles.
  const neutralTones = dark
    ? { surfaceDim: 6, surfaceBright: 24, surfaceContainerLowest: 4, surfaceContainerLow: 10, surfaceContainer: 12, surfaceContainerHigh: 17, surfaceContainerHighest: 22 }
    : { surfaceDim: 87, surfaceBright: 98, surfaceContainerLowest: 100, surfaceContainerLow: 96, surfaceContainer: 94, surfaceContainerHigh: 92, surfaceContainerHighest: 90 };
  for (const [name, tone] of Object.entries(neutralTones)) {
    tokens[`--md-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`] = hexFromArgb(scheme.neutralPalette.tone(tone));
  }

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

export async function createMaterialPalettes(image: HTMLImageElement): Promise<MaterialPalettes> {
  try {
    const source = await sourceColorFromImage(image);
    console.debug("[MIRU] Extracted wallpaper source colour:", hexFromArgb(source), Hct.fromInt(source).toString());
    return {
      light: tonalSpotTokens(source, false),
      dark: tonalSpotTokens(source, true),
    };
  } catch (error) {
    console.warn("[MIRU] Wallpaper colour extraction failed; using fallback source colour:", error);
    const fallback = argbFromHex(FALLBACK_SOURCE);
    return {
      light: tonalSpotTokens(fallback, false),
      dark: tonalSpotTokens(fallback, true),
    };
  }
}
