import { isTauri } from "@tauri-apps/api/core";
import { version } from "../../package.json";

function getPlatformInfo(): { name: string; detail: string } {
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isWindows = /Windows/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua);
  const isLinux = /Linux/i.test(ua) && !isAndroid;

  const name = isIos ? "iOS" : isAndroid ? "Android" : isWindows ? "Windows" : isMac ? "macOS" : isLinux ? "Linux" : "Unknown";
  const device = isIos || isAndroid ? "Mobile" : "Desktop";
  const runtime = isTauri() ? "Tauri 2 app" : "Web browser";
  return { name, detail: `${device} · ${runtime}` };
}

const links = [
  {
    icon: "code",
    title: "Source code",
    description: "Explore how MIRU is built.",
    href: "https://github.com/z3lc/MIRU",
    action: "GitHub",
  },
  {
    icon: "system_update",
    title: "Releases",
    description: "Find builds, release notes and updates.",
    href: "https://github.com/z3lc/MIRU/releases",
    action: "View releases",
  },
  {
    icon: "bug_report",
    title: "Issues & feedback",
    description: "Report a bug or suggest an improvement.",
    href: "https://github.com/z3lc/MIRU/issues",
    action: "Open issues",
  },
  {
    icon: "policy",
    title: "License",
    description: "PolyForm Noncommercial License 1.0.0.",
    href: "https://polyformproject.org/licenses/noncommercial/1.0.0/",
    action: "Read license",
  },
];

export function AboutSettings({ logoUrl }: { logoUrl: string }) {
  const platform = getPlatformInfo();

  return (
    <div className="about-page">
      <section className="about-hero settings-card">
        <div className="about-hero-brand">
          <img src={logoUrl} alt="MIRU app icon" />
          <div>
            <h2>MIRU<span>.</span></h2>
          </div>
        </div>
        <div className="about-version-pill">
          <span className="miru-symbol" aria-hidden="true">verified</span>
          Version {version}
        </div>
      </section>

      <section className="about-details-grid" aria-label="Application details">
        <article className="about-detail-card">
          <span className="miru-symbol" aria-hidden="true">tag</span>
          <span className="about-detail-label">VERSION</span>
          <strong>{version}</strong>
          <small>Current installation</small>
        </article>
        <article className="about-detail-card">
          <span className="miru-symbol" aria-hidden="true">devices</span>
          <span className="about-detail-label">PLATFORM</span>
          <strong>{platform.name}</strong>
          <small>{platform.detail}</small>
        </article>
      </section>

      <section className="settings-card about-links-card">
        <div className="settings-card-heading">
          <div>
            <h2>Explore MIRU</h2>
            <p>Everything around the project, in one place.</p>
          </div>
        </div>
        <div className="about-links-list">
          {links.map(link => (
            <a className="about-link-row" href={link.href} target="_blank" rel="noreferrer" key={link.title}>
              <span className="about-link-icon miru-symbol" aria-hidden="true">{link.icon}</span>
              <span className="about-link-copy">
                <strong>{link.title}</strong>
                <small>{link.description}</small>
              </span>
              <span className="about-link-action">{link.action}</span>
              <span className="miru-symbol about-link-arrow" aria-hidden="true">open_in_new</span>
            </a>
          ))}
        </div>
      </section>

      <section className="settings-card about-footer-card">
        <div className="about-footer-mark">miru<span>.</span></div>
        <div>
          <h2>Made with <span className="about-inline-heart miru-symbol" aria-label="love">favorite</span> by Zel.</h2>
        </div>
      </section>
      <p className="about-build-note">MIRU {version} · Tauri 2 · React · TypeScript</p>
    </div>
  );
}
