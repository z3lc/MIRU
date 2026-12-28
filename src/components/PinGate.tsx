import { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export const pinGlyphPaths = [
  "M64.31 18.2C74.81 15.79 84.21 25.19 81.8 35.69C81.8 35.7 81.8 35.7 81.8 35.7C82.32 35.63 82.84 35.56 83.36 35.49C92.16 34.28 100 41.12 100 50C100 58.88 92.16 65.72 83.36 64.51C82.84 64.44 82.32 64.37 81.8 64.3C81.8 64.3 81.8 64.31 81.8 64.31C84.21 74.81 74.81 84.21 64.31 81.8C64.3 81.8 64.3 81.8 64.3 81.8C64.37 82.32 64.44 82.84 64.51 83.36C65.72 92.16 58.88 100 50 100C41.12 100 34.28 92.16 35.49 83.36C35.56 82.84 35.63 82.32 35.7 81.8C35.7 81.8 35.69 81.8 35.69 81.8C25.19 84.21 15.79 74.81 18.2 64.31C18.2 64.3 18.2 64.3 18.2 64.3C17.68 64.37 17.16 64.44 16.64 64.51C7.84 65.72 0 58.88 0 50C0 41.12 7.84 34.28 16.64 35.49C17.16 35.56 17.68 35.63 18.2 35.7C18.2 35.7 18.2 35.69 18.2 35.69C15.79 25.19 25.19 15.79 35.69 18.2C35.7 18.2 35.7 18.2 35.7 18.2C35.63 17.68 35.56 17.16 35.49 16.64C34.28 7.84 41.12 0 50 0C58.88 0 65.72 7.84 64.51 16.64C64.44 17.16 64.37 17.68 64.3 18.2C64.3 18.2 64.31 18.2 64.31 18.2Z",
  "M57.1 94.64C53.89 100 46.12 100 42.9 94.64C41.71 92.65 40.52 90.66 39.33 88.67C37.45 85.54 33.75 84.01 30.22 84.89C27.96 85.46 25.71 86.02 23.46 86.59C17.39 88.1 11.9 82.61 13.42 76.54C13.98 74.29 14.55 72.04 15.11 69.8C16 66.26 14.46 62.56 11.34 60.68C9.35 59.49 7.35 58.3 5.36 57.1C0 53.89 0 46.12 5.36 42.9C7.35 41.71 9.34 40.52 11.33 39.33C14.46 37.45 15.99 33.75 15.11 30.22C14.54 27.96 13.98 25.71 13.41 23.46C11.9 17.39 17.39 11.9 23.46 13.42C25.71 13.98 27.96 14.55 30.2 15.11C33.74 16 37.44 14.46 39.32 11.34C40.51 9.35 41.7 7.35 42.9 5.36C46.11 0 53.88 0 57.1 5.36C58.29 7.35 59.48 9.34 60.67 11.33C62.55 14.46 66.25 15.99 69.78 15.11C72.04 14.54 74.29 13.98 76.54 13.41C82.61 11.9 88.1 17.39 86.58 23.46C86.02 25.71 85.45 27.96 84.89 30.2C84 33.74 85.54 37.44 88.66 39.32C90.65 40.51 92.65 41.7 94.64 42.9C100 46.11 100 53.88 94.64 57.1C92.65 58.29 90.66 59.48 88.67 60.67C85.54 62.55 84.01 66.25 84.89 69.78C85.46 72.04 86.02 74.29 86.59 76.54C88.1 82.61 82.61 88.1 76.54 86.58C74.29 86.02 72.04 85.45 69.8 84.89C66.26 84 62.56 85.54 60.68 88.66C59.49 90.65 58.3 92.65 57.1 94.64Z",
  "M40.36 7.85C46.14 3.77 53.86 3.77 59.64 7.85C70.37 15.43 81.11 23 91.84 30.58C97.59 34.63 100 41.98 97.77 48.65C93.73 60.77 89.68 72.88 85.64 85C83.4 91.7 77.12 96.23 70.05 96.23C56.68 96.23 43.32 96.23 29.95 96.23C22.88 96.23 16.6 91.7 14.36 85C10.32 72.88 6.27 60.77 2.23 48.65C0 41.98 2.41 34.63 8.16 30.58C18.89 23 29.63 15.43 40.36 7.85Z",
  "M67.95 85.47C62.73 92.24 60.12 95.62 57.81 97.05C53.02 100 46.98 100 42.19 97.05C39.88 95.62 37.27 92.24 32.05 85.47C25.38 76.84 18.72 68.21 12.06 59.57C7.7 53.93 7.7 46.07 12.06 40.43C18.72 31.79 25.38 23.16 32.05 14.53C37.27 7.76 39.88 4.38 42.19 2.95C46.98 0 53.02 0 57.81 2.95C60.12 4.38 62.73 7.76 67.95 14.53C74.62 23.16 81.28 31.79 87.94 40.43C92.3 46.07 92.3 53.93 87.94 59.57C81.28 68.21 74.62 76.84 67.95 85.47Z",
  "M50 9.81C50.48 9.44 50.97 9.07 51.45 8.7C62.76 0 78.77 1.04 88.87 11.13C98.96 21.23 100 37.24 91.3 48.55C90.93 49.03 90.56 49.52 90.19 50C90.56 50.48 90.93 50.97 91.3 51.45C100 62.76 98.96 78.77 88.87 88.87C78.77 98.96 62.76 100 51.45 91.3C50.97 90.93 50.48 90.56 50 90.19C49.52 90.56 49.03 90.93 48.55 91.3C37.24 100 21.23 98.96 11.13 88.87C1.04 78.77 0 62.76 8.7 51.45C9.07 50.97 9.44 50.48 9.81 50C9.44 49.52 9.07 49.03 8.7 48.55C0 37.24 1.04 21.23 11.13 11.13C21.23 1.04 37.24 0 48.55 8.7C49.03 9.07 49.52 9.44 50 9.81Z",
];

export function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [glyphs, setGlyphs] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [exitingGlyphs, setExitingGlyphs] = useState<{ id: number; glyph: number }[]>([]);
  const exitId = useRef(0);

  async function handlePinChange(value: string) {
    const nextPin = value.replace(/[^0-9]/g, "").slice(0, 4);
    if (nextPin.length < pin.length) {
      const removed = glyphs.slice(nextPin.length).map(glyph => ({ id: ++exitId.current, glyph }));
      if (removed.length) {
        setExitingGlyphs(previous => [...previous, ...removed]);
        removed.forEach(({ id }) => window.setTimeout(() => {
          setExitingGlyphs(previous => previous.filter(item => item.id !== id));
        }, 190));
      }
    }
    setGlyphs(previous => nextPin.split("").map((_, index) =>
      index < pin.length && nextPin[index] === pin[index]
        ? previous[index]
        : Math.floor(Math.random() * pinGlyphPaths.length)
    ));
    setPin(nextPin);
    setError("");
    if (nextPin.length !== 4 || busy) return;

    setBusy(true);
    try {
      const valid = await invoke<boolean>("app_pin_verify", { pin: nextPin });
      if (valid) onUnlock();
      else {
        setPin("");
        setGlyphs([]);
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
        <div className={`pin-gate-entry md-field md-field--filled${error ? " has-error" : ""}`}>
          <span className="pin-gate-field-label" aria-hidden="true">PIN</span>
          <div className="pin-gate-glyphs" aria-hidden="true">
            {glyphs.map((glyph, index) => (
              <svg key={`${index}-${glyph}`} className="pin-gate-glyph" viewBox="0 0 100 100" focusable="false">
                <path d={pinGlyphPaths[glyph]} />
              </svg>
            ))}
            {exitingGlyphs.map(({ id, glyph }) => (
              <svg key={`exit-${id}`} className="pin-gate-glyph is-exiting" viewBox="0 0 100 100" focusable="false">
                <path d={pinGlyphPaths[glyph]} />
              </svg>
            ))}
          </div>
          <input
            id="miru-pin"
            className="pin-gate-input"
            type="text"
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
