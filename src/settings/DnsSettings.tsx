import { useEffect, useState } from "react";
import type { Settings } from "../types/settings";
import { notifyToast } from "../lib/toast";
import "./DnsSettings.css";
type Resolver = { id: string; name: string; doh: string; ipv4: string; detail: string };
const RESOLVERS: Resolver[] = [
  { id: "cloudflare", name: "Cloudflare", doh: "https://cloudflare-dns.com/dns-query", ipv4: "1.1.1.1, 1.0.0.1", detail: "Fast public resolver with DNSSEC support." },
  { id: "quad9", name: "Quad9", doh: "https://dns.quad9.net/dns-query", ipv4: "9.9.9.9, 149.112.112.112", detail: "Privacy-focused resolver with malicious-domain blocking." },
  { id: "adguard", name: "AdGuard DNS", doh: "https://dns.adguard-dns.com/dns-query", ipv4: "94.140.14.14, 94.140.15.15", detail: "Blocks many ads, trackers and malicious domains." },
  { id: "uncensored", name: "UncensoredDNS", doh: "https://anycast.uncensoreddns.org/dns-query", ipv4: "91.239.100.100", detail: "Independent, non-censoring resolver run by a privacy-minded operator." },
];
const OPTIONS = [{ value: "system", label: "System", icon: "settings" }, ...RESOLVERS.map(({ id, name }) => ({ value: id, label: name, icon: "dns" })), { value: "custom", label: "Custom DoH endpoint", icon: "tune" }];
export function DnsSettings({ settings, updateSettings, tunnelActive }: { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; tunnelActive: boolean }) {
  const selected = settings.dnsProvider;
  const [custom, setCustom] = useState(settings.dnsCustomEndpoint);
  useEffect(() => setCustom(settings.dnsCustomEndpoint), [settings.dnsCustomEndpoint]);
  const [open, setOpen] = useState(false);
  const [latencies, setLatencies] = useState<Record<string, number | null>>({});
  const [testing, setTesting] = useState(false);
  const resolver = RESOLVERS.find(item => item.id === selected);
  const doh = selected === "custom" ? custom.trim() : resolver?.doh ?? "";
  const ipv4 = resolver?.ipv4 ?? "";
  const selectedOption = OPTIONS.find(option => option.value === selected) ?? OPTIONS[0];
  const customValid = (() => { try { const url = new URL(custom.trim()); return url.protocol === "https:" && !!url.hostname && !url.username && !url.password && !url.hash; } catch { return false; } })();
  const testResolvers = async () => {
    setTesting(true);
    setLatencies(Object.fromEntries(RESOLVERS.map(item => [item.id, -1])));
    const packet = new Uint8Array([0,0,1,0,0,1,0,0,0,0,0,0,7,101,120,97,109,112,108,101,3,99,111,109,0,0,1,0,1]);
    const dns = btoa(String.fromCharCode(...packet)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    await Promise.all(RESOLVERS.map(async item => {
      const started = performance.now();
      try {
        const response = await fetch(`${item.doh}?dns=${dns}`, { headers: { Accept: "application/dns-message" }, cache: "no-store", signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setLatencies(current => ({ ...current, [item.id]: Math.round(performance.now() - started) }));
      } catch { setLatencies(current => ({ ...current, [item.id]: null })); }
    }));
    setTesting(false);
  };
  const copy = async (value: string, label: string) => {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); notifyToast(`${label} copied to clipboard.`, { title: "DNS settings", tone: "success" }); }
    catch { notifyToast("Clipboard access wasn't available.", { title: "DNS settings", tone: "error" }); }
  };
  return (
    <section className="settings-card integration-card dns-card">
      <div className="integration-card-heading">
        <div className="integration-title"><span className="miru-symbol" aria-hidden="true">dns</span><h2>Private DNS</h2></div>
        <span className="photoprism-status">{tunnelActive ? "Tunnel DNS" : selected === "system" || (selected === "custom" && !customValid) ? "System DNS" : "DoH selected"}</span>
      </div>
      <p className="dns-intro">Use encrypted DNS without a VPN. DNS-over-HTTPS (DoH) encrypts domain lookups, while regular traffic still takes its normal route.</p>
      <div className="dns-provider-row">
        <div className="dns-field">
          <span>DNS provider</span>
          <div className="gallery-sort-control dns-provider-control" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
            <button type="button" className="gallery-sort-trigger" aria-label={`DNS provider: ${selectedOption.label}`} aria-expanded={open} onClick={() => { const next = !open; setOpen(next); if (next) void testResolvers(); }}>
              <span className="miru-symbol" aria-hidden="true">{selectedOption.icon}</span><span className="gallery-sort-trigger-label">{selectedOption.label}</span><span className={`miru-symbol gallery-sort-chevron ${open ? "open" : ""}`} aria-hidden="true">expand_more</span>
            </button>
            {open && <div className="gallery-sort-menu dns-provider-menu" role="menu" aria-label="DNS provider">
              <span className="gallery-sort-indicator" aria-hidden="true" style={{ transform: `translateY(${OPTIONS.findIndex(option => option.value === selected) * 44}px)` }} />
              {OPTIONS.map(option => <button type="button" role="menuitemradio" aria-checked={selected === option.value} className={selected === option.value ? "selected" : ""} key={option.value} onClick={() => updateSettings({ dnsProvider: option.value })}>
                <span className="miru-symbol" aria-hidden="true">{option.icon}</span><span className="dns-option-name">{option.label}</span>{option.value !== "custom" && option.value !== "system" && <span className="dns-option-latency" aria-label={latencies[option.value] === -1 ? "Testing" : typeof latencies[option.value] === "number" ? `${latencies[option.value]} milliseconds` : "Unavailable"}>{latencies[option.value] === -1 ? "…" : typeof latencies[option.value] === "number" ? `${latencies[option.value]} ms` : latencies[option.value] === null ? "unavailable" : testing ? "…" : "—"}</span>}{selected === option.value && <span className="miru-symbol gallery-sort-check" aria-hidden="true">check</span>}
              </button>)}
            </div>}
          </div>
        </div>
        {selected === "system" ? <div className="dns-provider-detail"><strong>System DNS</strong><span>Use the DNS servers configured by your operating system or network.</span></div> : resolver && <div className="dns-provider-detail"><strong>{resolver.name}</strong><span>{resolver.detail}</span></div>}
      </div>
      {selected === "system" ? null : selected === "custom" ? (
        <label className="dns-field dns-custom-field"><span>DoH endpoint URL</span><input value={custom} onChange={event => setCustom(event.target.value)} onBlur={() => updateSettings({ dnsCustomEndpoint: custom.trim() })} placeholder="https://dns.example.com/dns-query" spellCheck={false} /></label>
      ) : (
        <div className="dns-values">
          <div><span>DNS-over-HTTPS endpoint</span><code>{doh}</code><button onClick={() => void copy(doh, "DoH endpoint")}>Copy</button></div>
          <div><span>IPv4 addresses</span><code>{ipv4}</code><button onClick={() => void copy(ipv4, "DNS addresses")}>Copy</button></div>
        </div>
      )}
      {selected === "custom" && <div className="dns-values"><div><span>Custom endpoint</span><code>{doh || "Enter a valid HTTPS endpoint"}</code><button disabled={!customValid} onClick={() => void copy(doh, "DoH endpoint")}>Copy</button></div></div>}
      <div className="dns-notice"><span className="miru-symbol" aria-hidden="true">info</span><p>MIRU resolves booru searches, source checks, image requests, downloads and release checks through this provider when no tunnel is active. WARP and WireGuard use their own tunnel DNS while connected. PhotoPrism and MIRU-SERVER API connections stay direct so private/LAN endpoints keep working.</p></div>
      <p className="dns-footnote">DoH encrypts DNS lookups, not your IP address or all network traffic. {selected === "custom" && !customValid ? "The custom endpoint is not valid yet, so System DNS remains in use." : "Custom endpoints must use HTTPS. Their hostname is bootstrapped using System DNS."}</p>
    </section>
  );
}
