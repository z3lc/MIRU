import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "../../types/settings";

export function usePhotoPrism(settings: Settings) {
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle"|"testing"|"connected"|"error">("idle");
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [message, setMessage] = useState("");

  async function testConnection(): Promise<boolean> {
    const serverUrl = settings.photoPrismUrl.trim().replace(/\/+$/, "");
    const username = settings.photoPrismUsername.trim();
    if (!serverUrl || !username || !password.trim()) {
      setStatus("error"); setMessage("Please fill in all three fields."); return false;
    }
    setStatus("testing"); setMessage("Connecting to PhotoPrism...");
    try {
      const result = await invoke<string>("photoprism_test_connection", { serverUrl, username, appPassword: password });
      setStatus("connected"); setMessage(result || "Successfully connected!"); return true;
    } catch (error) { setStatus("error"); setMessage(String(error)); return false; }
  }
  async function saveConnection() {
    if (!await testConnection()) return;
    try {
      await invoke("photoprism_store_password", { appPassword: password });
      setPassword(""); setPasswordSaved(true); setMessage("Connected! Your app password has been saved securely.");
    } catch (error) { setStatus("error"); setMessage(`Connected, but couldn't save password: ${String(error)}`); }
  }
  return { password, setPassword, status, setStatus, passwordSaved, setPasswordSaved, message, setMessage, testConnection, saveConnection };
}
