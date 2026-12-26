import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(value = pin) {
    if (!/^\\d{4}$/.test(value) || busy) return;
    setBusy(true);
    setError("");
    try {
      const valid = await invoke<boolean>("app_pin_verify", { pin: value });
      if (valid) onUnlock();
      else {
        setPin("");
        setError("That PIN wasn't correct. Try again.");
        inputRef.current?.focus();
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  function enterDigit(digit: string) {
    if (busy || pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError("");
    if (next.length === 4) void submit(next);
  }

  function eraseDigit() {
    if (busy) return;
    setPin(value => value.slice(0, -1));
    setError("");
  }

  return (
    <main className="pin-gate">
      <div className="pin-gate-atmosphere" aria-hidden="true">
        <span className="pin-gate-orbit pin-gate-orbit-one" />
        <span className="pin-gate-orbit pin-gate-orbit-two" />
        <span className="pin-gate-glow" />
      </div>
      <form
        className={`pin-gate-card ${error ? "has-error" : ""}`}
        onSubmit={event => { event.preventDefault(); void submit(); }}
        onClick={() => inputRef.current?.focus()}
      >
        <div className="pin-gate-topline">
          <div className="pin-gate-brand">miru<span>.</span></div>
          <div className="pin-gate-secure"><span /> PRIVATE SESSION</div>
        </div>

        <div className="pin-gate-emblem" aria-hidden="true">
          <div className="pin-gate-emblem-ring"><span className="miru-symbol">lock</span></div>
          <span className="pin-gate-emblem-spark spark-one" />
          <span className="pin-gate-emblem-spark spark-two" />
        </div>

        <div className="pin-gate-copy">
          <span className="pin-gate-eyebrow">YOUR SPACE, PRESERVED</span>
          <h1>Welcome back.</h1>
          <p>Enter your passcode to pick up where you left off.</p>
        </div>

        <div className="pin-gate-entry-wrap">
          <div className="pin-dots" aria-label={`${pin.length} of 4 digits entered`}>
            {Array.from({ length: 4 }, (_, index) => (
              <span key={index} className={index < pin.length ? "pin-dot filled" : "pin-dot"} />
            ))}
          </div>
          <input
            ref={inputRef}
            className="pin-entry-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            pattern="[0-9]*"
            maxLength={4}
            value={pin}
            onChange={event => {
              const next = event.target.value.replace(/\\D/g, "").slice(0, 4);
              setPin(next);
              setError("");
              if (next.length === 4) void submit(next);
            }}
            aria-label="Four-digit app PIN"
            autoFocus
          />
        </div>

        <div className="pin-keypad" aria-label="PIN keypad">
          {["1","2","3","4","5","6","7","8","9","","0","delete"].map((key, index) => (
            key === "" ? <span className="pin-key-spacer" key={`space-${index}`} /> :
            <button
              key={key}
              className={`pin-key ${key === "delete" ? "pin-key-delete" : ""}`}
              type="button"
              disabled={busy || (key !== "delete" && pin.length >= 4)}
              aria-label={key === "delete" ? "Delete last digit" : `Enter ${key}`}
              onClick={() => key === "delete" ? eraseDigit() : enterDigit(key)}
            >
              {key === "delete" ? <span className="miru-symbol">backspace</span> : key}
            </button>
          ))}
        </div>

        <div className="pin-gate-feedback" aria-live="polite">
          {error ? <span className="security-error">{error}</span> : busy ? "Verifying securely…" : "Your PIN stays on this device."}
        </div>

        <button className="pin-gate-submit" type="submit" disabled={busy || pin.length !== 4}>
          <span>{busy ? "Unlocking" : "Unlock MIRU"}</span>
          <span className="miru-symbol">arrow_forward</span>
        </button>
        <div className="pin-gate-footer"><span>END-TO-END LOCAL SECURITY</span><span>EST. MIRU</span></div>
      </form>
    </main>
  );
}
