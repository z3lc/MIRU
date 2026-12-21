import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Settings, WarpStatus } from "../../types/settings";
import { isIos } from "../../lib/platform";

export function useWarp(settings: Settings, updateSettings: (patch: Partial<Settings>) => void) {
  const [warpStatus, setWarpStatus] = useState<WarpStatus>({
  enabled: false,
  starting: false,
  connected: false,
  message: "WARP is disabled.",
  lastLog: "",
});

const [warpInitialised, setWarpInitialised] = useState(false);
const [warpBusy, setWarpBusy] = useState(false);
const [warpTesting, setWarpTesting] = useState(false);
const [warpLastTest, setWarpLastTest] = useState<string | null>(null);
  useEffect(() => {
  let cancelled = false;

  async function restoreWarp() {
    if (isIos()) {
      updateSettings({ warpEnabled: false });
      setWarpStatus({ enabled: false, starting: false, connected: false, message: "Cloudflare WARP is unavailable on iOS.", lastLog: "" });
      setWarpInitialised(true);
      return;
    }
    try {
      const status = settings.warpEnabled
        ? await invoke<WarpStatus>("warp_start")
        : await invoke<WarpStatus>("warp_status");

      if (cancelled) return;

      setWarpStatus(status);

      if (status.connected) {
        setWarpLastTest(new Date().toLocaleTimeString());
      }
    } catch (error) {
      if (!cancelled) {
        setWarpStatus({
          enabled: settings.warpEnabled,
          starting: false,
          connected: false,
          message: String(error),
          lastLog: "",
        });
      }
    } finally {
      if (!cancelled) {
        setWarpInitialised(true);
      }
    }
  }

  void restoreWarp();

  return () => {
    cancelled = true;
  };
}, []);
async function changeWarpEnabled(enabled: boolean) {
  if (enabled && settings.wireguardEnabled) {
    setWarpStatus(current => ({ ...current, message: "Disconnect WireGuard before enabling Cloudflare WARP. Only one tunnel can be active at a time." }));
    return;
  }
  if (isIos()) return;
  if (warpBusy) return;

  setWarpBusy(true);
  setWarpLastTest(null);

  if (enabled) {
    // Save the preference immediately. Searches remain blocked
    // until the backend confirms that WARP is connected.
    updateSettings({ warpEnabled: true });

    setWarpStatus(current => ({
      ...current,
      enabled: true,
      starting: true,
      connected: false,
      message: "Starting Cloudflare WARP...",
    }));

    try {
      const status = await invoke<WarpStatus>("warp_start");

      setWarpStatus(status);

      if (status.connected) {
        setWarpLastTest(new Date().toLocaleTimeString());
      }
    } catch (error) {
      setWarpStatus(current => ({
        ...current,
        enabled: true,
        starting: false,
        connected: false,
        message: String(error),
      }));
    } finally {
      setWarpInitialised(true);
      setWarpBusy(false);
    }

    return;
  }

  // Disabling is an explicit choice to return to normal networking.
  updateSettings({ warpEnabled: false });

  setWarpStatus(current => ({
    ...current,
    enabled: false,
    starting: false,
    connected: false,
    message: "Disconnecting from Cloudflare WARP...",
  }));

  try {
    const status = await invoke<WarpStatus>("warp_stop");
    setWarpStatus(status);
  } catch (error) {
    setWarpStatus(current => ({
      ...current,
      enabled: false,
      starting: false,
      connected: false,
      message: `WARP was disabled in MIRU, but Aether reported: ${String(error)}`,
    }));
  } finally {
    setWarpBusy(false);
  }
}

async function testWarpConnection() {
  if (isIos()) return;
  if (warpBusy || warpTesting) return;

  if (!settings.warpEnabled) {
    setWarpStatus(current => ({
      ...current,
      message: "Enable WARP before testing the connection.",
    }));
    return;
  }

  setWarpTesting(true);

  try {
    // The Rust command checks Cloudflare's trace endpoint through
    // the local SOCKS5 proxy and verifies warp=on.
    const status = await invoke<WarpStatus>("warp_status");

    setWarpStatus(status);
    setWarpLastTest(new Date().toLocaleTimeString());

    if (!status.connected) {
      setWarpStatus(current => ({
        ...current,
        enabled: true,
        connected: false,
        message: status.message ||
          "WARP could not be verified. Booru searches remain blocked.",
      }));
    }
  } catch (error) {
    setWarpStatus(current => ({
      ...current,
      enabled: true,
      connected: false,
      message: `WARP test failed: ${String(error)}`,
    }));
  } finally {
    setWarpTesting(false);
  }
}



  return { warpStatus, setWarpStatus, warpInitialised, setWarpInitialised, warpBusy, warpTesting, warpLastTest, changeWarpEnabled, testWarpConnection };
}
