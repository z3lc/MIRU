import type { Settings } from "../types/settings";
import { notifyToast } from "../lib/toast";
import type { WireGuardStatus } from "../features/wireguard/types";
import "./WireGuardSettings.css";

type Props = {
  settings: Settings;
  status: WireGuardStatus;
  busy: boolean;
  importConfig: () => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  testConnection: () => Promise<string | null>;
  forgetConfig: () => Promise<void>;
};

export function WireGuardSettings({
  settings,
  status,
  busy,
  importConfig,
  connect,
  disconnect,
  testConnection,
  forgetConfig,
}: Props) {
  const phase = status.connected
    ? "connected"
    : status.starting
      ? "connecting"
      : status.enabled
        ? "error"
        : status.configured
          ? "ready"
          : "empty";

  const label = {
    connected: "Connected",
    connecting: "Connecting",
    error: "Connection interrupted",
    ready: "Ready to connect",
    empty: "Not set up",
  }[phase];

  const runConnectionTest = async () => {
    try {
      const ip = await testConnection();
      if (ip) notifyToast(`WireGuard is working. Public exit IP: ${ip}`, { title: "WireGuard test passed", tone: "success" });
    } catch (error) {
      notifyToast(`WireGuard test failed: ${String(error)}`, { title: "WireGuard test failed", tone: "error" });
    }
  };

  const message = status.message || (
    status.connected
      ? "MIRU traffic is using your WireGuard tunnel."
      : status.configured
        ? "Ready when you are."
        : "Import a configuration to get started."
  );

  return (
    <section className={`settings-card integration-card wg-card wg-${phase}`}>
      <div className="wg-heading">
        <div className="wg-heading-icon"><span className="miru-symbol" aria-hidden="true">shield</span></div>
        <div className="wg-heading-copy">
          <h2>WireGuard</h2>
          <p>Private tunnel for MIRU traffic.</p>
        </div>
        <span className={`wg-status-pill ${phase}`}>
          <span className="wg-status-dot" />
          {label}
        </span>
      </div>

      <div className="wg-connection-panel" aria-live="polite">
        <div className="wg-connection-copy">
          <div className="wg-connection-title">
            {phase === "connected" ? <span className="miru-symbol" aria-hidden="true">verified_user</span> : phase === "error" ? <span className="miru-symbol" aria-hidden="true">error</span> : <span className="miru-symbol" aria-hidden="true">lock</span>}
            <strong>
              {phase === "connected"
                ? "Your connection is protected"
                : phase === "connecting"
                  ? "Starting secure connection"
                  : phase === "error"
                    ? "The tunnel isn't connected"
                    : phase === "ready"
                      ? "Configuration saved"
                      : "Your own VPN, inside MIRU"}
            </strong>
          </div>
          {phase !== "connected" && <p>{message}</p>}
        </div>
        <div className="wg-primary-actions">
          {status.enabled ? (
            <button className="wg-button secondary" onClick={() => void disconnect()} disabled={busy}>
              <span className="miru-symbol" style={{ fontSize: 16 }} aria-hidden="true">power_settings_new</span>
              {busy ? "Please wait…" : "Disconnect"}
            </button>
          ) : status.configured ? (
            <button className="wg-button primary" onClick={() => void connect()} disabled={busy || settings.warpEnabled}>
              <span className="miru-symbol" style={{ fontSize: 16 }} aria-hidden="true">power_settings_new</span>
              {busy ? "Starting…" : "Connect"}
            </button>
          ) : (
            <button className="wg-button primary" onClick={() => void importConfig()} disabled={busy}>
              <span className="miru-symbol" style={{ fontSize: 16 }} aria-hidden="true">upload</span>
              {busy ? "Opening…" : "Import config"}
            </button>
          )}
        </div>
      </div>

      {settings.warpEnabled && (
        <div className="wg-notice warning">
          <span className="miru-symbol" style={{ fontSize: 17 }} aria-hidden="true">error</span>
          <span>Cloudflare WARP is enabled. Turn it off before connecting WireGuard. Only one tunnel can run at a time.</span>
        </div>
      )}

      {status.configured && !status.enabled && (
        <div className="wg-tools-row">
          <button className="wg-button subtle" onClick={() => void importConfig()} disabled={busy || status.enabled}>
            <span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">upload</span>
            Replace config
          </button>
        </div>
      )}

      {status.connected && (
        <div className="wg-verify-row">
          <div>
            <span className="miru-symbol" style={{ fontSize: 17 }} aria-hidden="true">public</span>
            <div>
              <strong>Check your VPN connection</strong>
              <span>Confirm the public IP MIRU sees on the internet.</span>
            </div>
          </div>
          <button className="wg-button secondary" onClick={() => void runConnectionTest()} disabled={busy}>
            <span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">refresh</span>
            {busy ? "Checking…" : "Test connection"}
          </button>
        </div>
      )}

      {status.configured && (
        <div className="wg-danger-zone">
          <div>
            <strong>Remove configuration</strong>
            <span>Forget this VPN and delete its saved private key.</span>
          </div>
          <button className="wg-button danger" onClick={() => void forgetConfig()} disabled={busy || status.enabled}>
            <span className="miru-symbol" style={{ fontSize: 15 }} aria-hidden="true">delete</span>
            Forget
          </button>
        </div>
      )}
    </section>
  );
}
