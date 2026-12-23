import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isIos } from "../lib/platform";

type SteamAuthStatus = {
  connected: boolean;
  accountName: string | null;
};

type SteamQrLogin = {
  qrDataUrl: string;
  challengeUrl: string;
};

type SteamAuthEvent = {
  status: "connected" | "error";
  accountName?: string;
  message?: string;
};

type Status = "loading" | "disconnected" | "connecting" | "waiting" | "connected" | "error";

export function SteamWorkshopSettings({ compact = false }: { compact?: boolean }) {
  const ios = isIos();
  const [status, setStatus] = useState<Status>("loading");
  const [accountName, setAccountName] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [challengeUrl, setChallengeUrl] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    void listen<SteamAuthEvent>("steam-workshop-auth", event => {
      if (!active) return;
      if (event.payload.status === "connected") {
        setStatus("connected");
        setAccountName(event.payload.accountName ?? null);
        setQrDataUrl(null);
        setChallengeUrl(null);
        setMessage("Steam is connected. Workshop downloads are ready.");
      } else {
        setStatus("error");
        setQrDataUrl(null);
        setChallengeUrl(null);
        setMessage(event.payload.message ?? "Steam login failed. Please try again.");
      }
    }).then(stop => {
      unlisten = stop;
      if (!active) stop();
    });

    void invoke<SteamAuthStatus>("steam_workshop_auth_status")
      .then(result => {
        if (!active) return;
        setStatus(result.connected ? "connected" : "disconnected");
        setAccountName(result.accountName);
      })
      .catch(error => {
        if (!active) return;
        setStatus("error");
        setMessage(String(error));
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  async function connect() {
    setStatus("connecting");
    setMessage("Starting a secure Steam QR login…");
    setQrDataUrl(null);
    setChallengeUrl(null);
    try {
      const result = await invoke<SteamQrLogin>("steam_workshop_login_start");
      setQrDataUrl(result.qrDataUrl);
      setChallengeUrl(result.challengeUrl);
      setStatus("waiting");
      setMessage("Scan the QR code with the Steam mobile app and approve the login.");
    } catch (error) {
      setStatus("error");
      setMessage(String(error));
    }
  }

  async function disconnect() {
    setStatus("connecting");
    setMessage("");
    try {
      await invoke("steam_workshop_disconnect");
      setAccountName(null);
      setQrDataUrl(null);
      setChallengeUrl(null);
      setStatus("disconnected");
      setMessage("Steam has been disconnected. Searching remains available without an account.");
    } catch (error) {
      setStatus("error");
      setMessage(String(error));
    }
  }

  const statusLabel =
    status === "connected" ? "Connected" :
    status === "waiting" ? "Awaiting approval" :
    status === "connecting" || status === "loading" ? "Connecting" :
    status === "error" ? "Connection failed" : "Not connected";

  return (
    <section className={`settings-card steam-workshop-settings${compact ? " compact" : ""}`}>
      <div className="settings-card-heading">
        <div>
          <h2 className="integration-heading"><span className="miru-symbol" aria-hidden="true">sports_esports</span> Steam Workshop</h2>
          <p>Download original MP4 and WebM wallpapers from the Wallpaper Engine Workshop.</p>
        </div>
        <span className={`photoprism-status ${status === "connected" ? "connected" : status === "error" ? "error" : status === "waiting" || status === "connecting" ? "testing" : "idle"}`}>
          {statusLabel}
        </span>
      </div>

      <p className="steam-workshop-explainer">
        Searching, tags and previews are public and never need a Steam login. Connect the Steam account
        that owns Wallpaper Engine only to download original Workshop files. MIRU downloads them directly,
        without Wallpaper Engine or MIRU Server.
      </p>

      {ios && <p className="steam-workshop-message">Workshop search works here, but Steam authentication and video downloads are currently desktop-only.</p>}

      {status === "connected" && (
        <div className="steam-workshop-connected">
          <span className="miru-symbol" aria-hidden="true">verified_user</span>
          <span>Connected{accountName ? ` as ${accountName}` : ""}. Your session is stored securely in the system keyring.</span>
        </div>
      )}

      {qrDataUrl && status === "waiting" && (
        <div className="steam-workshop-qr-panel">
          <img className="steam-workshop-qr" src={qrDataUrl} alt="Steam QR login code" />
          <div>
            <strong>Scan with the Steam mobile app</strong>
            <p>Open Steam Guard, scan this QR code, then approve the sign-in. The code expires after five minutes.</p>
            {challengeUrl && <a href={challengeUrl} target="_blank" rel="noreferrer">Open Steam sign-in link ↗</a>}
          </div>
        </div>
      )}

      {message && <p className={`steam-workshop-message ${status === "error" ? "is-error" : ""}`}>{message}</p>}

      {!ios && <div className="source-actions steam-workshop-actions">
        <small>{status === "connected" ? "Steam refresh token is kept in your OS keyring, never in MIRU settings or source code." : "No login is needed to search. Downloads will ask you to connect Steam if required."}</small>
        <div>
          {status === "connected" ? (
            <button onClick={() => void disconnect()}><span className="miru-symbol" style={{ fontSize: 14 }} aria-hidden="true">logout</span> Disconnect</button>
          ) : (
            <button onClick={() => void connect()} disabled={status === "loading" || status === "connecting" || status === "waiting"}><span className="miru-symbol" style={{ fontSize: 14 }} aria-hidden="true">qr_code_2</span> {status === "waiting" ? "Waiting for Steam…" : "Connect with Steam QR"}</button>
          )}
        </div>
      </div>}
    </section>
  );
}
