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
  }, [settings]);

  return { settings, setSettings, updateSettings };
}
