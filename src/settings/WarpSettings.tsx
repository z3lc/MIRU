import type { Settings, WarpStatus } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import { isIos } from "../lib/platform";
type Props = { settings:Settings; status:WarpStatus; uiStatus:string; uiLabel:string; uiMessage:string; initialised:boolean; busy:boolean; testing:boolean; lastTest:string|null; changeEnabled:(enabled:boolean)=>Promise<void>; testConnection:()=>Promise<void> };
export function WarpSettings({settings,status,uiStatus,uiLabel,uiMessage,initialised,busy,testing,lastTest,changeEnabled,testConnection}:Props) {
  if (isIos()) return <section className="settings-card"><div className="settings-card-heading"><div><h2 className="integration-heading"><span className="miru-symbol" aria-hidden="true">cloud</span> Cloudflare WARP</h2><p>WARP routing is unavailable on iOS because MIRU's tunnel uses a Linux desktop sidecar.</p></div><span className="photoprism-status">Unavailable</span></div></section>;
  return (
<section className="settings-card">
  <div className="settings-card-heading">
    <div>
      <h2 className="integration-heading"><span className="miru-symbol" aria-hidden="true">cloud</span> Cloudflare WARP</h2>
      <p>
        Route MIRU's booru searches through an encrypted
        Cloudflare WARP tunnel.
      </p>
    </div>

    <span className={`photoprism-status ${uiStatus}`}>
      {uiLabel}
    </span>
  </div>

  <SettingRow
    title="Use WARP for booru searches"
    description={
      settings.warpEnabled
        ? "Booru API requests must use the WARP tunnel."
        : "Booru searches currently use your normal connection."
    }
    checked={settings.warpEnabled}
    disabled={
      !initialised ||
      busy ||
      status.starting
    }
    onChange={value => {
      void changeEnabled(value);
    }}
  />

  <div className={`photoprism-message ${uiStatus}`}>
    {uiMessage}
  </div>

  <div className="source-actions">
    <small>
      {lastTest
        ? `Last tested at ${lastTest}`
        : "Test the tunnel to verify Cloudflare reports warp=on."}
    </small>

    <div>
      <button
        onClick={() => void testConnection()}
        disabled={
          !initialised ||
          busy ||
          testing
        }
      >
        {testing ? "Testing..." : "Test WARP"}
      </button>
    </div>
  </div>

  <div className="cache-description">
    <div>
      Protocol: <strong>MASQUE</strong>
    </div>

    <div>
      Proxy endpoint: <strong>127.0.0.1:1819</strong>
    </div>

    <div>
      Routing: <strong>Booru API requests only</strong>
    </div>

    <div>
      Tunnel verification:{" "}
      <strong>
        {status.connected
          ? "Cloudflare warp=on confirmed"
          : "Not verified"}
      </strong>
    </div>

    <div>
      WARP identity: <strong>Stored locally by MIRU</strong>
    </div>
  </div>

  {status.lastLog && (
    <details className="cache-description">
      <summary>Latest Aether output</summary>
      <p>{status.lastLog}</p>
    </details>
  )}
</section>
  );
}
