import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type LegacySource = { id: string; name: string; detail: string; location: string; detected: boolean; data: Record<string, unknown> };
type Preview = { location: string; sources: LegacySource[] };
const KEYS = ["miru-settings", "miru-favourites", "miru-favourite-posts", "miru-saved-posts", "miru-recent-searches", "miru-search-counts"];
function count(value: unknown) { return Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 0; }

export function DeveloperSettings() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("Checking for data from the previous installation…");
  const [busy, setBusy] = useState(false);
  useEffect(() => { invoke<Preview>("inspect_legacy_local_storage").then(result => { setPreview(result); setMessage(result.sources.some(source => Object.values(source.data).some(value => count(value) > 0)) ? "Choose one or more sources to review." : "No usable legacy data was detected."); }).catch(() => { setPreview(null); setMessage("No usable legacy data was detected."); }); }, []);

  const selectedSources = preview?.sources.filter(source => selected.includes(source.id) && source.detected && Object.values(source.data).some(value => count(value) > 0)) ?? [];
  const selectedData = Object.assign({}, ...selectedSources.map(source => source.data));
  const found = KEYS.filter(key => count(selectedData[key]) > 0);

  function toggleSource(id: string, checked: boolean) {
    setSelected(current => checked ? [...current, id] : current.filter(sourceId => sourceId !== id));
  }

  function importData() {
    if (!preview) return;
    setBusy(true);
    try {
      for (const key of KEYS) {
        const incoming = selectedData[key];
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

  return <>
    <div className="settings-page-heading"><span className="settings-eyebrow">ADVANCED TOOLS</span><h1>Developer Settings</h1><p>Utilities for diagnosing and moving MIRU data.</p></div>
    <section className="settings-card developer-settings"><div className="developer-settings-heading"><h2>Legacy data import</h2><p>Select which source databases to import. Existing production data takes precedence when records are merged. Source databases remain untouched.</p></div><div className="developer-import-status" role="status">{message}</div>{preview && <div className="developer-import-preview"><small>Choose source databases</small><div className="developer-import-sources">{preview.sources.map(source => {
      const entries = Object.values(source.data).reduce<number>((sum, value) => sum + count(value), 0);
      const usable = source.detected && entries > 0;
      const reason = !source.detected ? "Not detected" : entries === 0 ? "No importable data" : `${entries} importable records`;
      return <label className={`developer-import-source${usable ? "" : " unavailable"}`} key={source.id}><input type="checkbox" checked={selected.includes(source.id)} disabled={!usable || busy} onChange={event => toggleSource(source.id, event.target.checked)} /><span className="developer-import-source-copy"><strong>{source.name}</strong><small>{source.detail}</small><code>{source.location}</code></span><span className="developer-import-source-count">{reason}</span></label>;
    })}</div>{selectedSources.length > 0 && <><small>Preview of selected sources</small><ul>{selectedSources.map(source => <li className="developer-import-selected" key={source.id}><span>{source.name}</span><strong>{Object.values(source.data).reduce<number>((sum, value) => sum + count(value), 0)} records</strong></li>)}</ul><ul>{found.map(key => <li key={key}><span>{key.replace("miru-", "").replace(/-/g, " ")}</span><strong>{count(selectedData[key])} entries</strong></li>)}</ul></>}</div>}{selectedSources.length > 0 && found.length > 0 && <button className="developer-import-button" disabled={busy} onClick={importData}>Import selected data</button>}</section>
  </>;
}
