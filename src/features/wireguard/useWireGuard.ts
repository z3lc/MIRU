import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { Settings } from "../../types/settings";

type WireGuardStatus = {
  configured: boolean;
  enabled: boolean;
  connected: boolean;
  starting: boolean;
  message: string;
  proxyAddress: string | null;
  handshakeAgeSeconds: number | null;
};

const disconnected: WireGuardStatus = {
  configured: false,
  enabled: false,
  connected: false,
  starting: false,
  message: "Import a WireGuard configuration to get started.",
  proxyAddress: null,
  handshakeAgeSeconds: null,
};

export function useWireGuard(settings: Settings, updateSettings: (patch: Partial<Settings>) => void) {
  const [status, setStatus] = useState<WireGuardStatus>(disconnected);
  const [busy, setBusy] = useState(false);
  const [initialised, setInitialised] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await invoke<WireGuardStatus>("wireguard_status");
      setStatus(next);
      return next;
    } catch (error) {
      setStatus(current => ({ ...current, connected: false, starting: false, message: String(error) }));
      return null;
    }
  }, []);

  const connect = useCallback(async () => {
    if (settings.warpEnabled) {
      setStatus(current => ({ ...current, message: "Disconnect Cloudflare WARP before enabling WireGuard. Only one tunnel can be active at a time." }));
      return;
    }
    if (busy) return;
    setBusy(true);
    updateSettings({ wireguardEnabled: true });
    setStatus(current => ({ ...current, enabled: true, starting: true, connected: false, message: "Starting WireGuard tunnel..." }));
    try {
      const next = await invoke<WireGuardStatus>("wireguard_start");
      setStatus(next);
    } catch (error) {
      setStatus({ ...disconnected, configured: true, enabled: true, message: String(error) });
    } finally {
      setBusy(false);
    }
  }, [busy, settings.warpEnabled, updateSettings]);

  const disconnect = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    updateSettings({ wireguardEnabled: false });
    try {
      setStatus(await invoke<WireGuardStatus>("wireguard_stop"));
    } catch (error) {
      setStatus(current => ({ ...current, enabled: false, connected: false, starting: false, message: String(error) }));
    } finally {
      setBusy(false);
    }
  }, [busy, updateSettings]);

  const importConfig = useCallback(async () => {
    if (busy || status.enabled) return;
    const selected = await open({
      multiple: false,
      filters: [{ name: "WireGuard configuration", extensions: ["conf"] }],
    });
    if (typeof selected !== "string") return;
    setBusy(true);
    try {
      await invoke("wireguard_import_file", { path: selected });
      await refresh();
    } catch (error) {
      setStatus(current => ({ ...current, message: String(error) }));
    } finally {
      setBusy(false);
    }
  }, [busy, refresh, status.enabled]);

  const forgetConfig = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    updateSettings({ wireguardEnabled: false });
    try {
      setStatus(await invoke<WireGuardStatus>("wireguard_clear"));
    } catch (error) {
      setStatus(current => ({ ...current, message: String(error) }));
    } finally {
      setBusy(false);
    }
  }, [busy, updateSettings]);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      try {
        const next = settings.wireguardEnabled
          ? await invoke<WireGuardStatus>("wireguard_start")
          : await invoke<WireGuardStatus>("wireguard_status");
        if (!cancelled) setStatus(next);
      } catch (error) {
        if (!cancelled) setStatus({ ...disconnected, configured: true, enabled: settings.wireguardEnabled, message: String(error) });
      } finally {
        if (!cancelled) setInitialised(true);
      }
    }
    void restore();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === "visible" && settings.wireguardEnabled) {
        void connect();
      }
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [connect, settings.wireguardEnabled]);

  return { status, busy, initialised, refresh, connect, disconnect, importConfig, forgetConfig };
}
