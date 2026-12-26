import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handlePinChange(value: string) {
    const nextPin = value.replace(/\D/g, "").slice(0, 4);
    setPin(nextPin);
    setError("");
    if (nextPin.length !== 4 || busy) return;

    setBusy(true);
    try {
      const valid = await invoke<boolean>("app_pin_verify", { pin: nextPin });
      if (valid) onUnlock();
      else {
        setPin("");
        setError("Incorrect PIN");
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="pin-gate">
      <form className="pin-gate-card" onSubmit={event => event.preventDefault()}>
        <label className="pin-gate-prompt" htmlFor="miru-pin">Enter your PIN:</label>
        <div className={`pin-gate-entry${error ? " has-error" : ""}`}>
          <div className="pin-dots" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <span key={index} className={index < pin.length ? "pin-dot filled" : "pin-dot"} />
            ))}
          </div>
          <input
            id="miru-pin"
            className="pin-gate-input"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            enterKeyHint="done"
            pattern="[0-9]*"
            maxLength={4}
            value={pin}
            onChange={event => handlePinChange(event.target.value)}
            aria-label="Four-digit app PIN"
            autoFocus
            disabled={busy}
          />
        </div>
        {error && <p className="security-error" role="alert">{error}</p>}
      </form>
    </main>
  );
}
