import {
  AlertCircle,
  Check,
  ChevronDown,
  CircleHelp,
  Cloud,
  Globe2,
  LockKeyhole,
  Power,
  RefreshCw,
  ShieldCheck,
  Shield,
  Trash2,
  Upload,
} from "lucide-react";
import type { Settings } from "../types/settings";
import type { WireGuardStatus } from "../features/wireguard/types";
import "./WireGuardSettings.css";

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

  const message = status.message || (
    status.connected
      ? "MIRU traffic is using your WireGuard tunnel."
      : status.configured
        ? "Your configuration is saved securely and ready to use."
        : "Import a WireGuard configuration file to get started."
  );

  return (
    <section className={`settings-card wg-card wg-${phase}`}>
      <div className="wg-heading">
        <div className="wg-heading-icon"><Shield aria-hidden="true" /></div>
        <div className="wg-heading-copy">
          <h2>WireGuard</h2>
          <p>Send MIRU's network traffic through a private VPN tunnel.</p>
        </div>
        <span className={`wg-status-pill ${phase}`}>
          <span className="wg-status-dot" />
          {label}
        </span>
      </div>

      <div className="wg-connection-panel" aria-live="polite">
        <div className="wg-connection-copy">
          <div className="wg-connection-title">
            {phase === "connected" ? <ShieldCheck aria-hidden="true" /> : phase === "error" ? <AlertCircle aria-hidden="true" /> : <LockKeyhole aria-hidden="true" />}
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
          <p>{message}</p>
          {status.connected && status.proxyAddress && (
            <span className="wg-connection-meta">
              Local proxy {status.proxyAddress}
              {status.handshakeAgeSeconds != null && ` · Handshake ${status.handshakeAgeSeconds}s ago`}
            </span>
          )}
        </div>
        <div className="wg-primary-actions">
          {status.enabled ? (
            <button className="wg-button secondary" onClick={() => void disconnect()} disabled={busy}>
              <Power aria-hidden="true" size={16} />
              {busy ? "Please wait…" : "Disconnect"}
            </button>
          ) : status.configured ? (
            <button className="wg-button primary" onClick={() => void connect()} disabled={busy || settings.warpEnabled}>
              <Power aria-hidden="true" size={16} />
              {busy ? "Starting…" : "Connect"}
            </button>
          ) : (
            <button className="wg-button primary" onClick={() => void importConfig()} disabled={busy}>
              <Upload aria-hidden="true" size={16} />
              {busy ? "Opening…" : "Import config"}
            </button>
          )}
        </div>
      </div>

      {settings.warpEnabled && (
        <div className="wg-notice warning">
          <AlertCircle aria-hidden="true" size={17} />
          <span>Cloudflare WARP is enabled. Turn it off before connecting WireGuard. Only one tunnel can run at a time.</span>
        </div>
      )}

      <div className="wg-tools-row">
        <div className="wg-config-summary">
          <LockKeyhole aria-hidden="true" size={16} />
          <span>{status.configured ? "Configuration saved in your device keychain" : "Your .conf file is stored securely after import"}</span>
        </div>
        <button className="wg-button subtle" onClick={() => void importConfig()} disabled={busy || status.enabled}>
          <Upload aria-hidden="true" size={15} />
          {status.configured ? "Replace config" : "Choose .conf"}
        </button>
      </div>

      {status.connected && (
        <div className="wg-verify-row">
          <div>
            <Globe2 aria-hidden="true" size={17} />
            <div>
              <strong>Check your VPN connection</strong>
              <span>Confirm the public IP MIRU sees on the internet.</span>
            </div>
          </div>
          <button className="wg-button secondary" onClick={() => void testConnection()} disabled={busy}>
            <RefreshCw aria-hidden="true" size={15} className={busy ? "wg-spinning" : undefined} />
            {busy ? "Checking…" : "Test connection"}
          </button>
        </div>
      )}

      <details className="wg-details">
        <summary>
          <span><CircleHelp aria-hidden="true" size={16} /> How this works</span>
          <ChevronDown aria-hidden="true" size={16} className="wg-chevron" />
        </summary>
        <div className="wg-details-content">
          <p>WireGuard runs inside MIRU using BoringTun. It does not create a system VPN interface or change routing for other apps.</p>
          <dl>
            <div><dt>Protocol</dt><dd>WireGuard · BoringTun userspace</dd></div>
            <div><dt>Traffic</dt><dd>MIRU requests only</dd></div>
            <div><dt>DNS</dt><dd>App traffic through tunnel; endpoint lookup before connect</dd></div>
            <div><dt>When the tunnel drops</dt><dd>Requests fail rather than falling back to your normal connection</dd></div>
            <div><dt>iOS</dt><dd>Reconnects when MIRU returns to the foreground</dd></div>
          </dl>
        </div>
      </details>

      {status.configured && (
        <div className="wg-danger-zone">
          <div>
            <strong>Remove configuration</strong>
            <span>Forget this VPN and delete its saved private key.</span>
          </div>
          <button className="wg-button danger" onClick={() => void forgetConfig()} disabled={busy || status.enabled}>
            <Trash2 aria-hidden="true" size={15} />
            Forget
          </button>
        </div>
      )}
    </section>
  );
}
