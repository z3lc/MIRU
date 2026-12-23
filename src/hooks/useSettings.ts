import { useCallback, useEffect, useState } from "react";
import { loadSettings } from "../lib/settings";
import type { Settings } from "../types/settings";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings(current => ({ ...current, ...patch }));
  }, []);

  useEffect(() => {
    localStorage.setItem("miru-settings", JSON.stringify(settings));
    window.dispatchEvent(new Event("miru-server-local-change"));
  }, [settings]);

  useEffect(() => {
    const onRemote = (event: Event) => {
      if ((event as CustomEvent<{key:string}>).detail?.key !== "miru-settings") return;
      try {
        const remote:unknown = JSON.parse(localStorage.getItem("miru-settings") || "{}");
        if (!remote || typeof remote !== "object" || Array.isArray(remote)) return;
        const preferences = remote as Partial<Settings>;
        setSettings(current => ({
          ...current,
          ...preferences,
          sources: preferences.sources && typeof preferences.sources === "object"
            ? { ...current.sources, ...preferences.sources }
            : current.sources,
          sourceOptions: preferences.sourceOptions && typeof preferences.sourceOptions === "object"
            ? { ...current.sourceOptions, ...preferences.sourceOptions }
            : current.sourceOptions,
          blacklistedTags: Array.isArray(preferences.blacklistedTags)
            ? preferences.blacklistedTags
            : current.blacklistedTags,
        }));
      } catch { /* Ignore malformed remote preferences. */ }
    };
    window.addEventListener("miru-server-storage", onRemote);
    return () => window.removeEventListener("miru-server-storage", onRemote);
  }, []);

  return { settings, setSettings, updateSettings };
}
