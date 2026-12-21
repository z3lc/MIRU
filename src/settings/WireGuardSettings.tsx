import { ShieldCheck, Upload, Power, Trash2 } from "lucide-react";
import type { Settings } from "../types/settings";
import type { WireGuardStatus } from "../features/wireguard/types";

type Props = {
  settings: Settings;
  status: WireGuardStatus;
  busy: boolean;
  importConfig: () => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  testConnection: () => Promise<void>;
  forgetConfig: () => Promise<void>;
};

export function WireGuardSettings({ settings, status, busy, importConfig, connect, disconnect, testConnection, forgetConfig }: Props) {
  const state = status.connected ? "connected" : status.enabled || status.starting ? "testing" : "idle";
  const label = status.connected ? "Connected" : status.starting ? "Connecting" : status.enabled ? "Disconnected" : status.configured ? "Ready" : "Not configured";
  return (
    <section className="settings-card">
      <div className="settings-card-heading">
        <div>
          <h2 className="integration-heading"><ShieldCheck aria-hidden="true" /> WireGuard</h2>
          <p>Route MIRU's network requests through your own WireGuard provider configuration.</p>
        </div>
        <span className={`photoprism-status ${state}`}>{label}</span>
      </div>

      <div className={`photoprism-message ${state}`}>{status.message}</div>

      <div className="source-actions">
        <small>{status.configured ? "Configuration stored securely in your device keychain." : "Import a standard Proton VPN or NordVPN .conf file to begin."}</small>
        <div>
          <button onClick={() => void importConfig()} disabled={busy || status.enabled}>
            <Upload aria-hidden="true" size={15} /> Import .conf
          </button>
        </div>
      </div>

      <div className="source-actions">
        <small>{status.connected ? `Local proxy: ${status.proxyAddress ?? "active"} · Handshake ${status.handshakeAgeSeconds ?? 0}s ago` : "MIRU waits for a valid WireGuard handshake before sending traffic."}</small>
        <div>
          {status.enabled ? (
            <button onClick={() => void disconnect()} disabled={busy}><Power aria-hidden="true" size={15} /> Disconnect</button>
          ) : (
            <button onClick={() => void connect()} disabled={busy || !status.configured || settings.warpEnabled}><Power aria-hidden="true" size={15} /> Connect</button>
          )}
        </div>
      </div>

      {status.connected && (
        <div className="source-actions">
          <small>Verify the tunnel by checking the public IP seen by an external service.</small>
          <div><button onClick={() => void testConnection()} disabled={busy}>Test connection</button></div>
        </div>
      )}

      <div className="cache-description">
        <div>Protocol: <strong>WireGuard · BoringTun userspace</strong></div>
        <div>Routing: <strong>MIRU requests only, no system VPN interface</strong></div>
        <div>DNS: <strong>App traffic through tunnel; endpoint lookup before connect</strong></div>
        <div>Failure behaviour: <strong>Fail closed, no direct fallback</strong></div>
        <div>iOS: <strong>Reconnects when MIRU returns to the foreground</strong></div>
      </div>

      {status.configured && (
        <div className="source-actions">
          <small>Remove the saved configuration and its private key from the device keychain.</small>
          <div><button onClick={() => void forgetConfig()} disabled={busy}><Trash2 aria-hidden="true" size={15} /> Forget config</button></div>
        </div>
      )}
      {settings.warpEnabled && <p className="photoprism-message error">Disconnect Cloudflare WARP before connecting WireGuard. Only one tunnel can be active at a time.</p>}
    </section>
  );
}
