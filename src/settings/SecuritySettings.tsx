import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { pinGlyphPaths } from "../components/PinGate";

function PinGlyphField({ id, value, onChange, onComplete, label, autoFocus = false, inputRef }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onComplete?: () => void;
  label: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [glyphs, setGlyphs] = useState<number[]>([]);
  const [exiting, setExiting] = useState<{ id: number; glyph: number }[]>([]);
  const exitId = useRef(0);
  const previousValue = useRef(value);

  function update(next: string) {
    const clean = next.replace(/\D/g, "").slice(0, 4);
    const old = previousValue.current;
    if (clean.length < old.length) {
      const removed = glyphs.slice(clean.length).map(glyph => ({ id: ++exitId.current, glyph }));
      if (removed.length) {
        setExiting(items => [...items, ...removed]);
        removed.forEach(({ id }) => window.setTimeout(() => {
          setExiting(items => items.filter(item => item.id !== id));
        }, 160));
      }
    }
    setGlyphs(current => clean.split("").map((_, index) =>
      index < old.length && clean[index] === old[index]
        ? current[index]
        : Math.floor(Math.random() * pinGlyphPaths.length)
    ));
    previousValue.current = clean;
    onChange(clean);
    if (clean.length === 4) onComplete?.();
  }

  return (
    <div className="pin-setup-glyph-field">
      <label className="pin-field-label" htmlFor={id}>{label}</label>
      <div className="pin-gate-entry md-field md-field--filled">
        <span className="pin-gate-field-label" aria-hidden="true">PIN</span>
        <div className="pin-gate-glyphs" aria-hidden="true">
          {glyphs.map((glyph, index) => (
            <svg key={index} className="pin-gate-glyph" viewBox="0 0 100 100" focusable="false"><path d={pinGlyphPaths[glyph]} /></svg>
          ))}
          {exiting.map(({ id: exitKey, glyph }) => (
            <svg key={exitKey} className="pin-gate-glyph is-exiting" viewBox="0 0 100 100" focusable="false"><path d={pinGlyphPaths[glyph]} /></svg>
          ))}
        </div>
        <input
          ref={inputRef}
          id={id}
          className="pin-gate-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint={onComplete ? "next" : "done"}
          pattern="[0-9]*"
          maxLength={4}
          value={value}
          onChange={event => update(event.target.value)}
          aria-label={label}
          autoFocus={autoFocus}
        />
      </div>
    </div>
  );
}

export function SecuritySettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
      <section className="settings-card security-pin-card">
        <div className="settings-card-heading security-pin-heading">
          <div className="security-pin-title">
            <span className="security-pin-icon miru-symbol" aria-hidden="true">lock</span>
            <div>
              <h2>App PIN</h2>
              <p>Keep MIRU private on this device.</p>
            </div>
          </div>
          <span className={enabled ? "security-status enabled" : "security-status"}><span className="security-status-dot" />{enabled ? "Enabled" : enabled === null ? "Checking" : "Disabled"}</span>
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
        <p className="security-note">Your PIN verifier is stored in the system keyring. This is an app lock, not full-disk encryption.</p>
        {error && !dialogOpen && <p className="security-error" role="alert">{error}</p>}
      </section>

      {dialogOpen && (
        <div className="settings-backdrop pin-setup-backdrop" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget && !busy) setDialogOpen(false);
        }}>
          <form className="warning-panel pin-setup-panel" onSubmit={savePin} onMouseDown={event => event.stopPropagation()}>
            <div className="pin-setup-heading">
              <span className="pin-setup-heading-icon" aria-hidden="true">
                <svg className="pin-setup-cookie" viewBox="0 0 100 100" focusable="false">
                  <path d="M57.1 94.64C53.89 100 46.12 100 42.9 94.64C41.71 92.65 40.52 90.66 39.33 88.67C37.45 85.54 33.75 84.01 30.22 84.89C27.96 85.46 25.71 86.02 23.46 86.59C17.39 88.1 11.9 82.61 13.42 76.54C13.98 74.29 14.55 72.04 15.11 69.8C16 66.26 14.46 62.56 11.34 60.68C9.35 59.49 7.35 58.3 5.36 57.1C0 53.89 0 46.12 5.36 42.9C7.35 41.71 9.34 40.52 11.33 39.33C14.46 37.45 15.99 33.75 15.11 30.22C14.54 27.96 13.98 25.71 13.41 23.46C11.9 17.39 17.39 11.9 23.46 13.42C25.71 13.98 27.96 14.55 30.2 15.11C33.74 16 37.44 14.46 39.32 11.34C40.51 9.35 41.7 7.35 42.9 5.36C46.11 0 53.88 0 57.1 5.36C58.29 7.35 59.48 9.34 60.67 11.33C62.55 14.46 66.25 15.99 69.78 15.11C72.04 14.54 74.29 13.98 76.54 13.41C82.61 11.9 88.1 17.39 86.58 23.46C86.02 25.71 85.45 27.96 84.89 30.2C84 33.74 85.54 37.44 88.66 39.32C90.65 40.51 92.65 41.7 94.64 42.9C100 46.11 100 53.88 94.64 57.1C92.65 58.29 90.66 59.48 88.67 60.67C85.54 62.55 84.01 66.25 84.89 69.78C85.46 72.04 86.02 74.29 86.59 76.54C88.1 82.61 82.61 88.1 76.54 86.58C74.29 86.02 71.04 85.45 69.8 84.89C66.26 84 62.56 85.54 60.68 88.66C59.49 90.65 58.3 92.65 57.1 94.64Z" />
                </svg>
                <span className="miru-symbol">lock_reset</span>
              </span>
              <div>
                <h2>{enabled ? "Change app PIN" : "Create app PIN"}</h2>
                <p>Choose a four-digit PIN for this device.</p>
              </div>
              <button type="button" className="icon-button pin-setup-close" onClick={() => setDialogOpen(false)} aria-label="Close" disabled={busy}><span className="miru-symbol" aria-hidden="true">close</span></button>
            </div>

            <div className="pin-setup-fields">
              <PinGlyphField
                id="miru-pin"
                label="New PIN"
                value={pin}
                onChange={setPin}
                onComplete={() => confirmationInputRef.current?.focus()}
                autoFocus
              />
              <PinGlyphField
                id="miru-pin-confirm"
                label="Confirm PIN"
                value={confirmation}
                onChange={setConfirmation}
                inputRef={confirmationInputRef}
              />
            </div>

            {error && <p className="security-error pin-setup-error" role="alert">{error}</p>}
            <div className="pin-setup-actions">
              <button type="button" className="pin-setup-cancel" onClick={() => setDialogOpen(false)} disabled={busy}>Cancel</button>
              <button className="confirm" type="submit" disabled={busy || pin.length !== 4 || confirmation.length !== 4}>{busy ? "Saving…" : "Save PIN"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
