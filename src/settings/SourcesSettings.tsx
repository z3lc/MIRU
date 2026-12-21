import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "../types/settings";
import { SOURCES, SOURCE_INFO } from "../booru";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; toggleSource: (name:string)=>void; };
type ProviderStatus = "verified" | "partial" | "not-working";
const LABELS: Record<string, string> = { userId: "User ID", username: "Username", apiKey: "API key" };
const LEGACY_SOURCES = ["Danbooru", "Yande.re", "Konachan", "Safebooru"];
const VERIFIED_SOURCES = new Set(["Danbooru", "Yande.re", "Konachan", "Safebooru", "TBIB", "Genboard"]);
const NOT_WORKING_SOURCES = new Set<string>([]);
const PROVIDER_GROUPS = [
  { title: "Anime", description: "Anime illustrations, characters, series and general booru archives.", sources: ["Danbooru", "Yande.re", "Konachan", "Safebooru", "Gelbooru", "Rule34", "TBIB", "Xbooru", "Genboard", "HypnoHub"] },
  { title: "Furry", description: "Furry-focused artwork and detailed character tagging.", sources: ["e621", "e926"] },
  { title: "Video & animation", description: "Animation-focused archives and moving-image sources.", sources: ["Sakugabooru"] },
  { title: "Wallpapers", description: "High-resolution desktop and daily wallpapers.", sources: ["Wallhaven", "Bing Wallpapers"] },
];

function loadProviderStatuses(): Record<string, ProviderStatus> {
  try {
    const saved = JSON.parse(localStorage.getItem("miru-provider-statuses") || "{}") as Record<string, ProviderStatus>;
    return Object.fromEntries(SOURCES.map(name => [name, saved[name] ?? (VERIFIED_SOURCES.has(name) ? "verified" : "partial")]));
  } catch {
    return Object.fromEntries(SOURCES.map(name => [name, VERIFIED_SOURCES.has(name) ? "verified" : "partial"]));
  }
}

function StatusBadge({ status }: { status: ProviderStatus }) {
  if (status === "verified") return <span className="provider-status verified"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.2 8.2 3.1 3.1 6.5-6.6" /></svg>Verified</span>;
  if (status === "not-working") return <span className="provider-status not-working"><span className="provider-status-symbol">×</span>Not working</span>;
  return <span className="provider-status partial"><span className="provider-status-symbol">−</span>Partial</span>;
}

function SourceConfig({ name, settings, updateSettings }: { name: string; settings: Settings; updateSettings: Props["updateSettings"] }) {
  const fields = SOURCE_INFO[name]?.credentials ?? [];
  const [values, setValues] = useState<Record<string,string>>({});
  const [shown, setShown] = useState<Record<string,boolean>>({});
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { invoke<boolean>("source_credentials_present", { source: name }).then(setSaved).catch(() => setStatus("Error: Secure credential storage is unavailable.")); }, [name]);
  if (!fields.length && name !== "Wallhaven") return <div className="source-config-ready">Ready to search. No account credentials are needed.</div>;
  const options = settings.sourceOptions[name] ?? {};
  const setOption = (key: string, value: string) => updateSettings({ sourceOptions: { ...settings.sourceOptions, [name]: { ...options, [key]: value } } });
  const save = async () => {
    setBusy(true); setStatus("");
    try { await invoke("source_credentials_store", { source: name, credentials: values }); setSaved(true); setValues({}); setStatus("Credentials saved securely."); }
    catch (error) { setStatus(`Error: ${String(error)}`); } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true); setStatus("");
    try { await invoke("source_credentials_clear", { source: name }); setSaved(false); setValues({}); setStatus("Saved credentials cleared."); }
    catch (error) { setStatus(`Error: ${String(error)}`); } finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true); setStatus("Testing connection…");
    try { const message = await invoke<string>("source_test_connection", { source: name, credentials: values }); setStatus(message); }
    catch (error) { setStatus(`Error: ${String(error)}`); } finally { setBusy(false); }
  };
  return <div className="source-config">
    {name === "Wallhaven" && <div className="source-config-fields source-option-fields">
      <label>Minimum resolution<input value={options.resolution ?? ""} placeholder="e.g. 2560x1440" onChange={event => setOption("resolution", event.target.value)} /></label>
      <label>Aspect ratio<select value={options.ratios ?? ""} onChange={event => setOption("ratios", event.target.value)}><option value="">Any</option><option value="16x9">16:9</option><option value="16x10">16:10</option><option value="21x9">21:9</option><option value="32x9">32:9</option></select></label>
      <label>Categories<select value={options.categories ?? "111"} onChange={event => setOption("categories", event.target.value)}><option value="010">Anime</option><option value="100">General</option><option value="111">All categories</option></select></label>
      <label>Purity<select value={options.purity ?? "100"} onChange={event => setOption("purity", event.target.value)}><option value="100">Safe</option><option value="110">Safe + Sketchy</option><option value="111">All (NSFW requires API key)</option></select></label>
      <label>Sort by<select value={options.sorting ?? "date_added"} onChange={event => setOption("sorting", event.target.value)}><option value="date_added">Recently added</option><option value="relevance">Relevance</option><option value="random">Random</option><option value="views">Views</option><option value="favorites">Favorites</option></select></label>
      <label>Colour filter<input value={options.colors ?? ""} placeholder="Optional hex colour, e.g. 660000" onChange={event => setOption("colors", event.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6))} /></label>
    </div>}
    <div className="source-config-fields">{fields.map(field => <label key={field}>{LABELS[field] ?? field}
      <span className="source-secret-input"><input type={field === "apiKey" && !shown[field] ? "password" : "text"} autoComplete="off" value={values[field] ?? ""} onChange={event => setValues(current => ({ ...current, [field]: event.target.value }))} placeholder={saved ? "Saved securely · enter to replace" : `Enter ${LABELS[field] ?? field}`} />
      {field === "apiKey" && <button type="button" onClick={() => setShown(current => ({ ...current, [field]: !current[field] }))}>{shown[field] ? "Hide" : "Show"}</button>}</span>
    </label>)}</div>
    <div className="source-config-actions"><button disabled={busy || !Object.values(values).some(Boolean)} onClick={save}>Save</button><button disabled={busy} onClick={test}>Test connection</button>{saved && <button disabled={busy} onClick={clear}>Clear</button>}
      {saved && <small>Credentials saved</small>}{status && <small className={`source-status ${status.startsWith("Error:") ? "is-error" : ""}`}>{status}</small>}</div>
  </div>;
}

export function SourcesSettings({ settings, updateSettings, toggleSource }: Props) {
  const configClips = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => { for (const name of SOURCES) configClips.current[name]?.toggleAttribute("inert", !(settings.sources[name] ?? LEGACY_SOURCES.includes(name))); }, [settings.sources]);
  const renderSource = (name: string) => {
    const enabled = settings.sources[name] ?? LEGACY_SOURCES.includes(name);
    const info = SOURCE_INFO[name];
    const status = getProviderStatus(name);
    return <article className={`source-entry source-provider-card ${enabled ? "is-enabled" : ""}`} key={name}>
      <div className="source-provider-top">
        <div className="source-provider-heading"><h3>{name}</h3><StatusBadge status={status} /></div>
        <div className="source-toggle-wrap"><small>{enabled ? "ON" : "OFF"}</small><label className="miru-switch"><input type="checkbox" checked={enabled} onChange={() => toggleSource(name)} /><span /></label></div>
      </div>
      <p className="source-description">{info.description}</p>
      {info.limitation && <p className="source-limitation">{info.limitation}</p>}
      <div className="source-config-clip" ref={element => { configClips.current[name] = element; }} aria-hidden={!enabled}><div className="source-config-inner"><SourceConfig name={name} settings={settings} updateSettings={updateSettings} /></div></div>
    </article>;
  };
  return <>
    <div className="settings-page-heading"><span className="settings-eyebrow">YOUR BOORUS</span><h1>Sources</h1><p>Browse providers by category, manage which ones MIRU searches, and keep track of what you've tested.</p></div>
    <section className="settings-card source-manager-card">
      <div className="source-actions"><h2>Connected sources</h2><div>
        <button onClick={() => updateSettings({ sources: Object.fromEntries(SOURCES.map(s => [s, true])) })}>Enable all</button>
        <button onClick={() => updateSettings({ sources: Object.fromEntries(SOURCES.map(s => [s, false])) })}>Disable all</button>
      </div></div>
      <div className="provider-status-legend"><StatusBadge status="verified" /><span>Autocomplete and tags tested and working</span><StatusBadge status="partial" /><span>Basic provider works; some features may be incomplete</span><StatusBadge status="not-working" /><span>Currently failing tests</span></div>
      {PROVIDER_GROUPS.map(group => <section className="provider-group" key={group.title}>
        <header className="provider-group-heading"><div><h2>{group.title}</h2><p>{group.description}</p></div><span>{group.sources.length} providers</span></header>
        <div className="provider-grid">{group.sources.filter(name => SOURCES.includes(name)).map(renderSource)}</div>
      </section>)}
    </section>
  </>;
}function getProviderStatus(name: string): ProviderStatus {
  if (VERIFIED_SOURCES.has(name)) return "verified";
  if (NOT_WORKING_SOURCES.has(name)) return "not-working";
  return "partial";
}

function StatusBadge({ status }: { status: ProviderStatus }) {
  if (status === "verified") return <span className="provider-status verified"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.2 8.2 3.1 3.1 6.5-6.6" /></svg>Verified</span>;
  if (status === "not-working") return <span className="provider-status not-working"><span className="provider-status-symbol">×</span>Not working</span>;
  return <span className="provider-status partial"><span className="provider-status-symbol">−</span>Partial</span>;
}

function SourceConfig({ name, settings, updateSettings }: { name: string; settings: Settings; updateSettings: Props["updateSettings"] }) {
  const fields = SOURCE_INFO[name]?.credentials ?? [];
  const [values, setValues] = useState<Record<string,string>>({});
  const [shown, setShown] = useState<Record<string,boolean>>({});
  const [saved, setSaved] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { invoke<boolean>("source_credentials_present", { source: name }).then(setSaved).catch(() => setStatus("Error: Secure credential storage is unavailable.")); }, [name]);
  if (!fields.length && name !== "Wallhaven") return <div className="source-config-ready">Ready to search. No account credentials are needed.</div>;
  const options = settings.sourceOptions[name] ?? {};
  const setOption = (key: string, value: string) => updateSettings({ sourceOptions: { ...settings.sourceOptions, [name]: { ...options, [key]: value } } });
  const save = async () => {
    setBusy(true); setStatus("");
    try { await invoke("source_credentials_store", { source: name, credentials: values }); setSaved(true); setValues({}); setStatus("Credentials saved securely."); }
    catch (error) { setStatus(`Error: ${String(error)}`); } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true); setStatus("");
    try { await invoke("source_credentials_clear", { source: name }); setSaved(false); setValues({}); setStatus("Saved credentials cleared."); }
    catch (error) { setStatus(`Error: ${String(error)}`); } finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true); setStatus("Testing connection…");
    try { const message = await invoke<string>("source_test_connection", { source: name, credentials: values }); setStatus(message); }
    catch (error) { setStatus(`Error: ${String(error)}`); } finally { setBusy(false); }
  };
  return <div className="source-config">
    {name === "Wallhaven" && <div className="source-config-fields source-option-fields">
      <label>Minimum resolution<input value={options.resolution ?? ""} placeholder="e.g. 2560x1440" onChange={event => setOption("resolution", event.target.value)} /></label>
      <label>Aspect ratio<select value={options.ratios ?? ""} onChange={event => setOption("ratios", event.target.value)}><option value="">Any</option><option value="16x9">16:9</option><option value="16x10">16:10</option><option value="21x9">21:9</option><option value="32x9">32:9</option></select></label>
      <label>Categories<select value={options.categories ?? "111"} onChange={event => setOption("categories", event.target.value)}><option value="010">Anime</option><option value="100">General</option><option value="111">All categories</option></select></label>
      <label>Purity<select value={options.purity ?? "100"} onChange={event => setOption("purity", event.target.value)}><option value="100">Safe</option><option value="110">Safe + Sketchy</option><option value="111">All (NSFW requires API key)</option></select></label>
      <label>Sort by<select value={options.sorting ?? "date_added"} onChange={event => setOption("sorting", event.target.value)}><option value="date_added">Recently added</option><option value="relevance">Relevance</option><option value="random">Random</option><option value="views">Views</option><option value="favorites">Favorites</option></select></label>
      <label>Colour filter<input value={options.colors ?? ""} placeholder="Optional hex colour, e.g. 660000" onChange={event => setOption("colors", event.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6))} /></label>
    </div>}
    <div className="source-config-fields">{fields.map(field => <label key={field}>{LABELS[field] ?? field}
      <span className="source-secret-input"><input type={field === "apiKey" && !shown[field] ? "password" : "text"} autoComplete="off" value={values[field] ?? ""} onChange={event => setValues(current => ({ ...current, [field]: event.target.value }))} placeholder={saved ? "Saved securely · enter to replace" : `Enter ${LABELS[field] ?? field}`} />
      {field === "apiKey" && <button type="button" onClick={() => setShown(current => ({ ...current, [field]: !current[field] }))}>{shown[field] ? "Hide" : "Show"}</button>}</span>
    </label>)}</div>
    <div className="source-config-actions"><button disabled={busy || !Object.values(values).some(Boolean)} onClick={save}>Save</button><button disabled={busy} onClick={test}>Test connection</button>{saved && <button disabled={busy} onClick={clear}>Clear</button>}
      {saved && <small>Credentials saved</small>}{status && <small className={`source-status ${status.startsWith("Error:") ? "is-error" : ""}`}>{status}</small>}</div>
  </div>;
}

export function SourcesSettings({ settings, updateSettings, toggleSource }: Props) {
  const configClips = useRef<Record<string, HTMLDivElement | null>>({});
  const [providerStatuses, setProviderStatuses] = useState<Record<string, ProviderStatus>>(loadProviderStatuses);
  useEffect(() => { localStorage.setItem("miru-provider-statuses", JSON.stringify(providerStatuses)); }, [providerStatuses]);
  useEffect(() => { for (const name of SOURCES) configClips.current[name]?.toggleAttribute("inert", !(settings.sources[name] ?? LEGACY_SOURCES.includes(name))); }, [settings.sources]);
  const renderSource = (name: string) => {
    const enabled = settings.sources[name] ?? LEGACY_SOURCES.includes(name);
    const info = SOURCE_INFO[name];
    const status = providerStatuses[name] ?? "partial";
    const id = name.replace(/[^a-z0-9]/gi, "-");
    return <article className={`source-entry source-provider-card ${enabled ? "is-enabled" : ""}`} key={name}>
      <div className="source-provider-top">
        <div className="source-provider-heading"><h3>{name}</h3><StatusBadge status={status} /></div>
        <div className="source-toggle-wrap"><small>{enabled ? "ON" : "OFF"}</small><label className="miru-switch"><input type="checkbox" checked={enabled} onChange={() => toggleSource(name)} /><span /></label></div>
      </div>
      <p className="source-description">{info.description}</p>
      {info.limitation && <p className="source-limitation">{info.limitation}</p>}
      <div className="source-status-editor">
        <label htmlFor={`provider-status-${id}`}>Testing status</label>
        <select id={`provider-status-${id}`} value={status} onChange={event => setProviderStatuses(current => ({ ...current, [name]: event.target.value as ProviderStatus }))}>
          <option value="verified">Verified</option><option value="partial">Partial</option><option value="not-working">Not working</option>
        </select>
      </div>
      <div className="source-config-clip" ref={element => { configClips.current[name] = element; }} aria-hidden={!enabled}><div className="source-config-inner"><SourceConfig name={name} settings={settings} updateSettings={updateSettings} /></div></div>
    </article>;
  };
  return <>
    <div className="settings-page-heading"><span className="settings-eyebrow">YOUR BOORUS</span><h1>Sources</h1><p>Browse providers by category, manage which ones MIRU searches, and keep track of what you've tested.</p></div>
    <section className="settings-card source-manager-card">
      <div className="source-actions"><h2>Connected sources</h2><div>
        <button onClick={() => updateSettings({ sources: Object.fromEntries(SOURCES.map(s => [s, true])) })}>Enable all</button>
        <button onClick={() => updateSettings({ sources: Object.fromEntries(SOURCES.map(s => [s, false])) })}>Disable all</button>
      </div></div>
      <div className="provider-status-legend"><StatusBadge status="verified" /><span>Autocomplete and tags tested and working</span><StatusBadge status="partial" /><span>Basic provider works; some features may be incomplete</span><StatusBadge status="not-working" /><span>Currently failing tests</span></div>
      {PROVIDER_GROUPS.map(group => <section className="provider-group" key={group.title}>
        <header className="provider-group-heading"><div><h2>{group.title}</h2><p>{group.description}</p></div><span>{group.sources.length} providers</span></header>
        <div className="provider-grid">{group.sources.filter(name => SOURCES.includes(name)).map(renderSource)}</div>
      </section>)}
    </section>
  </>;
}
