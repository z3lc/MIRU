import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { Settings } from "../../types/settings";
import { isIos } from "../../lib/platform";
import type { WireGuardStatus } from "./types";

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
  const restoring = useRef(false);
  const [exitIp, setExitIp] = useState<string | null>(null);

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
    if (settings.warpEnabled && !isIos()) {
      setStatus(current => ({ ...current, message: "Disconnect Cloudflare WARP before enabling WireGuard. Only one tunnel can be active at a time." }));
      return;
    }
    if (busy || restoring.current || status.starting || status.connected) return;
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
  }, [busy, settings.warpEnabled, status.starting, status.connected, updateSettings]);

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

  const testConnection = useCallback(async (): Promise<string | null> => {
    if (busy || !status.connected) return null;
    setBusy(true);
    try {
      const ip = await invoke<string>("wireguard_test");
      setExitIp(ip);
      setStatus(current => ({ ...current, message: `Tunnel verified. Public exit IP: ${ip}` }));
      return ip;
    } catch (error) {
      setExitIp(null);
      setStatus(current => ({ ...current, message: `Tunnel test failed: ${String(error)}` }));
      throw error;
    } finally {
      setBusy(false);
    }
  }, [busy, status.connected]);

  const importConfig = useCallback(async () => {
    if (busy || status.enabled) return;
    const selected = await open({
      multiple: false,
      filters: [{ name: "WireGuard configuration", extensions: ["conf"] }],
      pickerMode: "document",
      fileAccessMode: "copy",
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
      restoring.current = true;
      try {
        const next = settings.wireguardEnabled
          ? await invoke<WireGuardStatus>("wireguard_start")
          : await invoke<WireGuardStatus>("wireguard_status");
        if (!cancelled) setStatus(next);
      } catch (error) {
        if (!cancelled) setStatus({ ...disconnected, configured: true, enabled: settings.wireguardEnabled, message: String(error) });
      } finally {
        restoring.current = false;
        if (!cancelled) setInitialised(true);
      }
    }
    void restore();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const resume = () => {
      if (document.visibilityState === "visible" && initialised && settings.wireguardEnabled && !restoring.current) {
        void connect();
      }
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
    };
  }, [connect, initialised, settings.wireguardEnabled]);

  return { status, busy, initialised, exitIp, refresh, connect, disconnect, testConnection, importConfig, forgetConfig };
}
