import type { Settings, WarpStatus } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import { isIos } from "../lib/platform";
type Props = { settings:Settings; status:WarpStatus; uiStatus:string; uiLabel:string; uiMessage:string; initialised:boolean; busy:boolean; testing:boolean; lastTest:string|null; changeEnabled:(enabled:boolean)=>Promise<void>; testConnection:()=>Promise<void> };
export function WarpSettings({settings,status,uiStatus,uiLabel,uiMessage,initialised,busy,testing,lastTest,changeEnabled,testConnection}:Props) {
  if (isIos()) return <section className="settings-card integration-card"><div className="integration-card-heading"><div className="integration-title"><span className="miru-symbol" aria-hidden="true">cloud</span><h2>Cloudflare WARP</h2></div><span className="photoprism-status">Unavailable</span></div><p className="integration-unavailable">WARP isn't available on this device.</p></section>;
  return (
    <section className="settings-card integration-card warp-card">
      <div className="integration-card-heading">
        <div className="integration-title"><span className="miru-symbol" aria-hidden="true">cloud</span><h2>Cloudflare WARP</h2></div>
        <span className={`photoprism-status ${uiStatus}`}>{uiLabel}</span>
      </div>
      <SettingRow title="Use WARP for booru searches" description="Route MIRU's booru requests through Cloudflare WARP." checked={settings.warpEnabled} disabled={!initialised || busy || status.starting} onChange={value => { void changeEnabled(value); }} />
      {(uiStatus === "error" || uiMessage && uiStatus === "connected") && <div className={`photoprism-message ${uiStatus}`} role="status">{uiMessage}</div>}
      <div className="integration-actions">
        <span className="integration-secondary">{lastTest ? `Last tested · ${lastTest}` : " "}</span>
        <button onClick={() => void testConnection()} disabled={!initialised || busy || testing}>{testing ? "Testing…" : "Test connection"}</button>
      </div>
      {status.lastLog && <details className="cache-description integration-advanced"><summary>Advanced details</summary><p>{status.lastLog}</p></details>}
    </section>
  );
}
