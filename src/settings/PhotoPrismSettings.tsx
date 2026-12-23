import type { Settings } from "../types/settings";

type Props = { settings: Settings; status: "idle"|"testing"|"connected"|"error"; password: string; passwordSaved: boolean; message: string; updateSettings: (patch:Partial<Settings>)=>void; setPassword:(value:string)=>void; setStatus:(value:"idle"|"testing"|"connected"|"error")=>void; setPasswordSaved:(value:boolean)=>void; setMessage:(value:string)=>void; testConnection:()=>Promise<boolean>; saveConnection:()=>Promise<void> };
export function PhotoPrismSettings({settings,status,password,passwordSaved,message,updateSettings,setPassword,setStatus,setPasswordSaved,setMessage,testConnection,saveConnection}:Props) {
  return (
    <section className="settings-card">
      <div className="settings-card-heading">
        <div>
          <h2 className="integration-heading"><span className="miru-symbol" aria-hidden="true">photo_library</span> PhotoPrism</h2>
          <p>
            Send your favourite discoveries straight to your personal
            PhotoPrism library.
          </p>
        </div>

        <span className={`photoprism-status ${status}`}>
          {status === "connected"
            ? "Connected"
            : status === "testing"
              ? "Connecting"
              : status === "error"
                ? "Connection failed"
                : "Not tested"}
        </span>
      </div>

      <label className="wallpaper-label">
        Server URL
        <input
          className="wallpaper-url-input"
          value={settings.photoPrismUrl}
          onChange={event => {
            updateSettings({ photoPrismUrl: event.target.value });
            setStatus("idle");
            setMessage("");
          }}
          placeholder="https://photos.example.com"
          spellCheck={false}
        />
      </label>

      <label className="wallpaper-label">
        Username
        <input
          className="wallpaper-url-input"
          value={settings.photoPrismUsername}
          onChange={event => {
            updateSettings({ photoPrismUsername: event.target.value });
            setStatus("idle");
            setMessage("");
          }}
          placeholder="admin"
          autoComplete="username"
        />
      </label>

      <label className="wallpaper-label">
        App password
        <input
          className="wallpaper-url-input"
          type="password"
          value={password}
          onChange={event => {
            setPassword(event.target.value);
            setStatus("idle");
            setMessage("");
            setPasswordSaved(false);
          }}
          placeholder="Enter your PhotoPrism app password"
          autoComplete="new-password"
        />
      </label>

      {message && (
        <div className={`photoprism-message ${status}`}>
          {message}
        </div>
      )}

    <div className="source-actions">
  <span>
    <small>
      {passwordSaved
        ? "✓ App password saved securely."
        : "Your app password is stored securely in your system keyring."}
    </small>
  </span>

  <div>
    <button
      onClick={() => void testConnection()}
      disabled={status === "testing"}
    >
      Test
    </button>

    <button
      onClick={() => void saveConnection()}
      disabled={status === "testing" || !password.trim()}
    >
      Save connection
    </button>
  </div>
</div>
    </section>
  );
}
