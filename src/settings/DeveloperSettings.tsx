import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Preview = { location: string; data: Record<string, unknown> };
const KEYS = ["miru-settings", "miru-favourites", "miru-favourite-posts", "miru-saved-posts", "miru-recent-searches", "miru-search-counts"];
function count(value: unknown) { return Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 0; }

export function DeveloperSettings() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("Checking for data from the previous installation…");
  const [busy, setBusy] = useState(false);
  useEffect(() => { invoke<Preview>("inspect_legacy_local_storage").then(result => { setPreview(result); setMessage(Object.values(result.data).some(value => count(value) > 0) ? "Legacy data is ready to review." : "No usable legacy data was detected."); }).catch(() => { setPreview(null); setMessage("No usable legacy data was detected."); }); }, []);

  function importData() {
    if (!preview) return;
    setBusy(true);
    try {
      for (const key of KEYS) {
        const incoming = preview.data[key];
        if (incoming === undefined) continue;
        const current = JSON.parse(localStorage.getItem(key) || "null");
        if (key === "miru-settings") {
          const old = incoming as Record<string, unknown>;
          const now = current && typeof current === "object" ? current as Record<string, unknown> : {};
          const combined = { ...old, ...now };
          if (Array.isArray(old.blacklistedTags) || Array.isArray(now.blacklistedTags)) combined.blacklistedTags = [...new Set([...(Array.isArray(now.blacklistedTags) ? now.blacklistedTags : []), ...(Array.isArray(old.blacklistedTags) ? old.blacklistedTags : [])])];
          localStorage.setItem(key, JSON.stringify(combined));
        } else if (key === "miru-search-counts") {
          const a = current && typeof current === "object" ? current as Record<string, number> : {};
          const b = incoming as Record<string, number>;
          localStorage.setItem(key, JSON.stringify(Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => [k, Math.max(a[k] || 0, b[k] || 0)]))));
        } else {
          const a = Array.isArray(current) ? current : [];
          const b = Array.isArray(incoming) ? incoming : [];
          const identity = (item: unknown) => item && typeof item === "object" ? `${(item as Record<string, unknown>).source}:${(item as Record<string, unknown>).id}` : String(item);
          const merged = [...a, ...b].filter((item, index, all) => all.findIndex(other => identity(other) === identity(item)) === index);
          localStorage.setItem(key, JSON.stringify(merged));
        }
      }
      setMessage("Import complete. MIRU will reload your merged data.");
      window.setTimeout(() => window.location.reload(), 700);
    } catch (error) { setMessage(`Import failed: ${String(error)}`); setBusy(false); }
  }

  const found = preview ? KEYS.filter(key => count(preview.data[key]) > 0) : [];
  return <>
    <div className="settings-page-heading"><span className="settings-eyebrow">ADVANCED TOOLS</span><h1>Developer Settings</h1><p>Utilities for diagnosing and moving MIRU data.</p></div>
    <section className="settings-card developer-settings"><div className="developer-settings-heading"><h2>Legacy data import</h2><p>Review and merge personal data from the previous MIRU installation. Its source files remain untouched.</p></div><div className="developer-import-status" role="status">{message}</div>{preview && found.length > 0 && <><div className="developer-import-preview"><small>Found at <code>{preview.location}</code></small><ul>{found.map(key => <li key={key}><span>{key.replace("miru-", "").replace(/-/g, " ")}</span><strong>{count(preview.data[key])} entries</strong></li>)}</ul></div><button className="developer-import-button" disabled={busy} onClick={importData}>Import legacy data</button></>}</section>
  </>;
}
