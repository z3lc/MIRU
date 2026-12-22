import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export function SecuritySettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pinInputRef = useRef<HTMLInputElement>(null);
  const confirmationInputRef = useRef<HTMLInputElement>(null);

  async function refresh() {
    try {
      setEnabled(await invoke<boolean>("app_pin_status"));
      setError("");
    } catch (reason) {
      setError(String(reason));
      setEnabled(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  function openSetup() {
    setPin("");
    setConfirmation("");
    setError("");
    setDialogOpen(true);
  }

  async function savePin(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      setError("Choose a PIN containing exactly four digits.");
      return;
    }
    if (pin !== confirmation) {
      setError("The PINs do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await invoke("app_pin_set", { pin });
      setEnabled(true);
      setDialogOpen(false);
      setPin("");
      setConfirmation("");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function removePin() {
    if (!window.confirm("Remove the app PIN? MIRU will open without asking for it next time.")) return;
    setBusy(true);
    setError("");
    try {
      await invoke("app_pin_remove");
      setEnabled(false);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="settings-page-heading">
        <span className="settings-eyebrow">DEVICE PROTECTION</span>
        <h1>Security</h1>
        <p>Protect this MIRU installation with a PIN before the app opens.</p>
      </div>

      <section className="settings-card security-pin-card">
        <div className="settings-card-heading">
          <div>
            <h2>App PIN</h2>
            <p>{enabled === null ? "Checking secure storage…" : enabled ? "A PIN is required when MIRU starts." : "No app PIN is currently configured."}</p>
          </div>
          <span className={enabled ? "security-status enabled" : "security-status"}>{enabled ? "Enabled" : "Disabled"}</span>
        </div>
        <div className="security-pin-actions">
          {enabled ? (
            <>
              <button className="primary-button" onClick={openSetup} disabled={busy || enabled === null}>Change PIN</button>
              <button className="secondary-button" onClick={() => void removePin()} disabled={busy}>Remove PIN</button>
            </>
          ) : (
            <button className="primary-button" onClick={openSetup} disabled={busy || enabled === null}>Set up PIN</button>
          )}
        </div>
        <p className="security-note">Your PIN verifier is stored in the operating system keyring, not browser storage. MIRU derives a salted verifier and never saves the PIN itself. This is an app-level access gate, not full-disk encryption.</p>
        {error && !dialogOpen && <p className="security-error" role="alert">{error}</p>}
      </section>

      {dialogOpen && (
        <div className="settings-backdrop" role="presentation">
          <form className="warning-panel pin-setup-panel" onSubmit={savePin}>
            <div className="settings-heading">
              <div>
                <span className="settings-eyebrow">SECURITY</span>
                <h2>{enabled ? "Change app PIN" : "Create app PIN"}</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setDialogOpen(false)} aria-label="Close">×</button>
            </div>
            <p className="pin-setup-intro">Set a four-digit PIN to protect this device. You'll enter it whenever MIRU starts.</p>
            <div className="pin-setup-field">
              <label className="pin-field-label" htmlFor="miru-pin">New PIN</label>
              <div className="pin-entry pin-setup-entry">
                <div className="pin-dots" aria-hidden="true">
                  {Array.from({ length: 4 }, (_, index) => <span key={index} className={index < pin.length ? "pin-dot filled" : "pin-dot"} />)}
                </div>
                <input ref={pinInputRef} id="miru-pin" className="pin-entry-input" type="text" inputMode="numeric" autoComplete="off" enterKeyHint="next" pattern="[0-9]*" maxLength={4} value={pin} onChange={event => {
                  const value = event.target.value.replace(/\D/g, "").slice(0, 4);
                  setPin(value);
                  if (value.length === 4) confirmationInputRef.current?.focus();
                }} aria-label="Enter new four-digit PIN" autoFocus />
              </div>
              <span className="pin-setup-hint">Enter any four digits.</span>
            </div>
            <div className="pin-setup-field">
              <label className="pin-field-label" htmlFor="miru-pin-confirm">Confirm PIN</label>
              <div className="pin-entry pin-setup-entry">
                <div className="pin-dots" aria-hidden="true">
                  {Array.from({ length: 4 }, (_, index) => <span key={index} className={index < confirmation.length ? "pin-dot filled" : "pin-dot"} />)}
                </div>
                <input ref={confirmationInputRef} id="miru-pin-confirm" className="pin-entry-input" type="text" inputMode="numeric" autoComplete="off" enterKeyHint="done" pattern="[0-9]*" maxLength={4} value={confirmation} onChange={event => {
                  const value = event.target.value.replace(/\D/g, "").slice(0, 4);
                  setConfirmation(value);
                  if (value.length === 4) confirmationInputRef.current?.blur();
                }} onKeyDown={event => {
                  if (event.key === "Backspace" && confirmation.length === 0) pinInputRef.current?.focus();
                }} aria-label="Confirm four-digit PIN" />
              </div>
              <span className="pin-setup-hint">Re-enter your PIN to confirm it.</span>
            </div>
            {error && <p className="security-error" role="alert">{error}</p>}
            <div className="warning-actions">
              <button type="button" onClick={() => setDialogOpen(false)} disabled={busy}>Cancel</button>
              <button className="confirm" type="submit" disabled={busy || pin.length !== 4 || confirmation.length !== 4}>{busy ? "Saving…" : "Save PIN"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
