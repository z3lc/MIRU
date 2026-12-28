import type { Settings } from "../types/settings";

type Props = { settings: Settings; status: "idle"|"testing"|"connected"|"error"; password: string; passwordSaved: boolean; message: string; updateSettings: (patch:Partial<Settings>)=>void; setPassword:(value:string)=>void; setStatus:(value:"idle"|"testing"|"connected"|"error")=>void; setPasswordSaved:(value:boolean)=>void; setMessage:(value:string)=>void; testConnection:()=>Promise<boolean>; saveConnection:()=>Promise<void> };
export function PhotoPrismSettings({settings,status,password,message,updateSettings,setPassword,setStatus,setPasswordSaved,setMessage,testConnection,saveConnection}:Props) {
  const resetStatus = () => { setStatus("idle"); setMessage(""); };
  return (
    <section className="settings-card integration-card photoprism-card">
      <div className="integration-card-heading">
        <div className="integration-title">
          <span className="miru-symbol" aria-hidden="true">photo_library</span>
          <h2>PhotoPrism</h2>
        </div>
        <span className={`photoprism-status ${status}`}>
          {status === "connected" ? "Connected" : status === "testing" ? "Connecting" : status === "error" ? "Connection failed" : "Not connected"}
        </span>
      </div>
      <div className="photoprism-fields">
        <label className="wallpaper-label photoprism-url-field md-field md-field--filled">
          <span className="md-field__label">Server URL</span>
          <input className="wallpaper-url-input" value={settings.photoPrismUrl} onChange={event => { updateSettings({ photoPrismUrl: event.target.value }); resetStatus(); }} placeholder="https://photos.example.com" spellCheck={false} />
        </label>
        <label className="wallpaper-label md-field md-field--filled">
          <span className="md-field__label">Username</span>
          <input className="wallpaper-url-input" value={settings.photoPrismUsername} onChange={event => { updateSettings({ photoPrismUsername: event.target.value }); resetStatus(); }} placeholder="admin" autoComplete="username" />
        </label>
        <label className="wallpaper-label md-field md-field--filled">
          <span className="md-field__label">App password</span>
          <input className="wallpaper-url-input" type="password" value={password} onChange={event => { setPassword(event.target.value); resetStatus(); setPasswordSaved(false); }} placeholder="App password" autoComplete="new-password" />
        </label>
      </div>
      {status !== "idle" && status !== "connected" && message && <div className={`photoprism-message ${status}`} role="status">{message}</div>}
      <div className="integration-actions">
        <button onClick={() => void testConnection()} disabled={status === "testing"}>Test connection</button>
        <button className="primary-button" onClick={() => void saveConnection()} disabled={status === "testing" || !password.trim()}>Save</button>
      </div>
    </section>
  );
}
