import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadSettings } from "../lib/settings";
import type { Settings } from "../types/settings";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [dnsInitialised, setDnsInitialised] = useState(false);
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings(current => ({ ...current, ...patch }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setDnsInitialised(false);
    invoke("dns_set_config", { config: { provider: settings.dnsProvider, customEndpoint: settings.dnsCustomEndpoint } })
      .catch(error => console.error("[MIRU DNS] Could not apply DNS settings:", error))
      .finally(() => { if (!cancelled) setDnsInitialised(true); });
    return () => { cancelled = true; };
  }, [settings.dnsProvider, settings.dnsCustomEndpoint]);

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
          ratingPreference: ["general", "sensitive", "questionable", "explicit"].includes(preferences.ratingPreference ?? "")
            ? preferences.ratingPreference!
            : (preferences.nsfw === true ? "explicit" : current.ratingPreference),
          blacklistedTags: Array.isArray(preferences.blacklistedTags)
            ? preferences.blacklistedTags
            : current.blacklistedTags,
          tagAliases: preferences.tagAliases && typeof preferences.tagAliases === "object" && !Array.isArray(preferences.tagAliases)
            ? preferences.tagAliases
            : current.tagAliases,
          dnsProvider: ["system", "cloudflare", "quad9", "adguard", "uncensored", "custom"].includes(preferences.dnsProvider ?? "")
            ? preferences.dnsProvider!
            : current.dnsProvider,
          dnsCustomEndpoint: typeof preferences.dnsCustomEndpoint === "string"
            ? preferences.dnsCustomEndpoint
            : current.dnsCustomEndpoint,
        }));
      } catch { /* Ignore malformed remote preferences. */ }
    };
    window.addEventListener("miru-server-storage", onRemote);
    return () => window.removeEventListener("miru-server-storage", onRemote);
  }, []);

  return { settings, setSettings, updateSettings, dnsInitialised };
}
