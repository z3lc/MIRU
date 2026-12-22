import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4}$/.test(pin) || busy) return;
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
        <div className="pin-gate-lock" aria-hidden="true">⌑</div>
        <h1>Welcome back</h1>
        <p>Enter your four-digit PIN to unlock MIRU.</p>
        <input className="pin-field pin-gate-input" type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" aria-label="App PIN" autoFocus />
        {error && <p className="security-error" role="alert">{error}</p>}
        <button className="primary-button pin-gate-submit" type="submit" disabled={busy || pin.length !== 4}>{busy ? "Checking…" : "Unlock MIRU"}</button>
      </form>
    </main>
  );
}
