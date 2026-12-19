type GalleryImageDiagnostic = Record<string, unknown>;

export function logGalleryImageDiagnostic(event: string, details: GalleryImageDiagnostic) {
  if (import.meta.env.DEV) {
    console.info(`[MIRU gallery image] ${event}`, details);
  }
}
