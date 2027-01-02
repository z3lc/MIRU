import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { notifyToast, type ToastTone } from "../lib/toast";

type LegacySource = { id: string; name: string; detail: string; location: string; detected: boolean; data: Record<string, unknown> };
type Preview = { location: string; sources: LegacySource[] };
const KEYS = ["miru-settings", "miru-favourites", "miru-favourite-posts", "miru-saved-posts", "miru-recent-searches", "miru-search-counts"];
function count(value: unknown) { return Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 0; }

export function DeveloperSettings() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("Checking for data from the previous installation…");
  const [busy, setBusy] = useState(false);
  const [spoofInput, setSpoofInput] = useState(() => localStorage.getItem("miru-dev-version-spoof") || "");
  const [spoofMessage, setSpoofMessage] = useState("");
  const [slowDownloadDemo, setSlowDownloadDemo] = useState(() => localStorage.getItem("miru-dev-slow-download") === "true");

  function toggleSlowDownloadDemo(enabled: boolean) {
    setSlowDownloadDemo(enabled);
    if (enabled) localStorage.setItem("miru-dev-slow-download", "true");
    else localStorage.removeItem("miru-dev-slow-download");
    window.dispatchEvent(new CustomEvent("miru-dev-slow-download-change", { detail: enabled }));
  }

  function applyVersionSpoof() {
    const value = spoofInput.trim().replace(/^v/i, "");
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value)) {
      setSpoofMessage("Enter a version like 2.1.3 or v9.9.9.");
      return;
    }
    localStorage.setItem("miru-dev-version-spoof", value);
    setSpoofInput(value);
    setSpoofMessage("Version spoof saved. Reopen Updates to test it.");
  }

  function resetVersionSpoof() {
    localStorage.removeItem("miru-dev-version-spoof");
    setSpoofInput("");
    setSpoofMessage("Version spoof reset. MIRU's real version will be used.");
  }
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
          const oldAliases = old.tagAliases && typeof old.tagAliases === "object" ? old.tagAliases as Record<string, unknown> : {};
          const currentAliases = now.tagAliases && typeof now.tagAliases === "object" ? now.tagAliases as Record<string, unknown> : {};
          combined.tagAliases = Object.fromEntries([...new Set([...Object.keys(currentAliases), ...Object.keys(oldAliases)])].map(tag => [tag, [...new Set([...(Array.isArray(currentAliases[tag]) ? currentAliases[tag] as string[] : []), ...(Array.isArray(oldAliases[tag]) ? oldAliases[tag] as string[] : [])])]]));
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

  return (
    <>
    <section className="settings-card developer-settings">
      <header className="developer-settings-heading">
        <span className="developer-settings-icon miru-symbol" aria-hidden="true">database</span>
        <div>
          <h2>Legacy data import</h2>
          <p>Recover settings and library data from an earlier MIRU installation.</p>
        </div>
      </header>

      <div className="developer-import-status" role="status">
        <span className="miru-symbol" aria-hidden="true">{preview ? (preview.sources.some(source => Object.values(source.data).some(value => count(value) > 0)) ? "info" : "check_circle") : "sync"}</span>
        {message}
      </div>

      {preview && (
        <div className="developer-import-preview">
          <div className="developer-import-section-heading">
            <div><h3>Available sources</h3><p>Select the previous installation(s) to import from.</p></div>
            <span>{preview.sources.filter(source => source.detected).length} detected</span>
          </div>
          <div className="developer-import-sources">
            {preview.sources.map(source => {
              const entries = Object.values(source.data).reduce<number>((sum, value) => sum + count(value), 0);
              const usable = source.detected && entries > 0;
              const reason = !source.detected ? "Not found" : entries === 0 ? "No data" : `${entries} records`;
              return (
                <label className={`developer-import-source${usable ? "" : " unavailable"}`} key={source.id}>
                  <input type="checkbox" checked={selected.includes(source.id)} disabled={!usable || busy} onChange={event => toggleSource(source.id, event.target.checked)} />
                  <span className="developer-import-source-copy">
                    <strong>{source.name}</strong>
                    <small>{source.detail}</small>
                    <code title={source.location}>{source.location}</code>
                  </span>
                  <span className={`developer-import-source-count${usable ? " available" : ""}`}>{reason}</span>
                </label>
              );
            })}
          </div>

          {selectedSources.length > 0 && (
            <div className="developer-import-selection">
              <div className="developer-import-section-heading">
                <div><h3>Import preview</h3><p>Existing data will be merged, not replaced.</p></div>
                <span>{found.reduce((sum, key) => sum + count(selectedData[key]), 0)} items</span>
              </div>
              <div className="developer-import-records">
                {found.map(key => (
                  <div className="developer-import-record" key={key}>
                    <span>{key.replace("miru-", "").replace(/-/g, " ")}</span>
                    <strong>{count(selectedData[key]).toLocaleString()}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedSources.length > 0 && found.length > 0 && (
        <div className="developer-import-actions">
          <span>{selectedSources.length} source{selectedSources.length === 1 ? "" : "s"} selected</span>
          <button className="developer-import-button primary-button" disabled={busy} onClick={importData}>
            <span className="miru-symbol" aria-hidden="true">file_download</span>
            {busy ? "Importing…" : "Import selected data"}
          </button>
        </div>
      )}
    </section>

    <section className="settings-card developer-spoofer-card">
      <header className="developer-settings-heading">
        <span className="developer-settings-icon miru-symbol" aria-hidden="true">science</span>
        <div><h2>Version spoofer</h2><p>Temporarily pretend this installation is running another version to test the Updates screen.</p></div>
      </header>
      <div className="developer-spoofer-controls">
        <label htmlFor="developer-version-spoof">Spoofed version</label>
        <div className="developer-spoofer-input-row md-field md-field--outlined">
          <span aria-hidden="true">v</span>
          <span className="md-field__label">Version number</span>
          <input id="developer-version-spoof" value={spoofInput.replace(/^v/i, "")} onChange={event => setSpoofInput(event.target.value.replace(/^v/i, ""))} onKeyDown={event => { if (event.key === "Enter") applyVersionSpoof(); }} placeholder="2.1.3" inputMode="decimal" />
          <button className="primary-button" onClick={applyVersionSpoof}>Apply</button>
        </div>
        <div className="developer-spoofer-footer">
          <span>{spoofMessage || "Leave unset to use the actual app version."}</span>
          <button className="secondary-button" onClick={resetVersionSpoof}>Reset version spoof</button>
        </div>
      </div>
    </section>

    <section className="settings-card developer-slow-download-card">
      <header className="developer-settings-heading">
        <span className="developer-settings-icon miru-symbol" aria-hidden="true">download_for_offline</span>
        <div><h2>Slow download preview</h2><p>Add a simulated download to the Downloads page to watch the animated progress bar. It takes around two minutes and never downloads a real file.</p></div>
      </header>
      <label className="developer-slow-download-toggle">
        <span><strong>Simulate a slow download</strong><small>{slowDownloadDemo ? "Preview is active. Turn this off to remove it." : "Creates a temporary demo entry in Downloads."}</small></span>
        <span className="miru-switch"><input type="checkbox" checked={slowDownloadDemo} aria-label="Simulate a slow download" onChange={event => toggleSlowDownloadDemo(event.target.checked)} /><span /></span>
      </label>
    </section>

    <section className="settings-card developer-toast-test-card">
      <header className="developer-settings-heading">
        <span className="developer-settings-icon miru-symbol" aria-hidden="true">notifications_active</span>
        <div><h2>Toast notifications</h2><p>Preview notification styling and behaviour without triggering an app action.</p></div>
      </header>
      <div className="developer-toast-test-actions">
        {(["info", "success", "warning", "error"] as ToastTone[]).map(tone => (
          <button key={tone} className={tone === "success" ? "primary-button" : "secondary-button"} onClick={() => notifyToast(`This is a ${tone} test notification. It will dismiss automatically.`, { title: `Test ${tone}`, tone })}>
            <span className="miru-symbol" aria-hidden="true">{tone === "success" ? "check_circle" : tone === "warning" || tone === "error" ? "error" : "info"}</span>
            Test {tone}
          </button>
        ))}
      </div>
    </section>
    </>
  );
}
