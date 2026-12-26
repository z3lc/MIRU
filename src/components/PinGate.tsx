import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\\d{4}$/.test(pin) || busy) return;
    setBusy(true);
    setError("");
    try {
      const valid = await invoke<boolean>("app_pin_verify", { pin });
      if (valid) onUnlock();
      else {
        setPin("");
        setError("That PIN wasn't correct. Try again.");
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pin-gate">
      <form className="pin-gate-card" onSubmit={submit}>
        <div className="pin-gate-brand">miru<span>.</span></div>
        <h1>Welcome back</h1>
        <div className={`pin-gate-entry${error ? " has-error" : ""}`}>
          <span className="miru-symbol pin-gate-lock" aria-hidden="true">
            {pin.length === 4 ? "lock_open" : "lock"}
          </span>
          <span className="pin-gate-prompt">Enter your PIN</span>
          <div className="pin-dots" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <span key={index} className={index < pin.length ? "pin-dot filled" : "pin-dot"} />
            ))}
          </div>
          <input
            className="pin-gate-input"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            enterKeyHint="done"
            pattern="[0-9]*"
            maxLength={4}
            value={pin}
            onChange={event => {
              setPin(event.target.value.replace(/\\D/g, "").slice(0, 4));
              setError("");
            }}
            aria-label="Four-digit app PIN"
            autoFocus
          />
        </div>
        {error && <p className="security-error" role="alert">{error}</p>}
        <button className="primary-button pin-gate-submit" type="submit" disabled={busy || pin.length !== 4}>
          {busy ? "Checking…" : "Unlock MIRU"}
        </button>
      </form>
    </main>
  );
}
