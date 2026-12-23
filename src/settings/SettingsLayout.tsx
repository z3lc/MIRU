import type { ReactNode } from "react";
import type { SettingsSection } from "../types/settings";

export function SettingsLayout({ section, onSectionChange, children }: { section:SettingsSection; onSectionChange:(section:SettingsSection)=>void; children:ReactNode }) {
  return (
    <section className="settings-page">
      <aside className="settings-sidebar">
        <div className="settings-sidebar-heading"><span>YOUR PREFERENCES</span></div>
        <button className={section === "appearance" ? "selected" : ""} onClick={() => onSectionChange("appearance")}><span className="miru-symbol" aria-hidden="true">palette</span>Appearance</button>
        <button className={section === "sources" ? "selected" : ""} onClick={() => onSectionChange("sources")}><span className="miru-symbol" aria-hidden="true">images</span>Sources</button>
        <button className={section === "content" ? "selected" : ""} onClick={() => onSectionChange("content")}><span className="miru-symbol" aria-hidden="true">tune</span>Content</button>
        <button className={section === "miru-server" ? "selected" : ""} onClick={() => onSectionChange("miru-server")}><span className="miru-symbol" aria-hidden="true">dns</span>MIRU Server</button>
        <button className={section === "security" ? "selected" : ""} onClick={() => onSectionChange("security")}><span className="miru-symbol" aria-hidden="true">shield</span>Security</button>
        <button className={section === "integrations" ? "selected" : ""} onClick={() => onSectionChange("integrations")}><span className="miru-symbol" aria-hidden="true">extension</span>Integrations</button>
        <button className={section === "about" ? "selected" : ""} onClick={() => onSectionChange("about")}><span className="miru-symbol" aria-hidden="true">info</span>About</button>
        <button className={section === "developer" ? "selected" : ""} onClick={() => onSectionChange("developer")}><span className="miru-symbol" aria-hidden="true">code</span>Developer Settings</button>
        <div className="settings-sidebar-footer">MIRU · Preferences</div>
      </aside>
      <div className="settings-main">{children}</div>
    </section>
  );
}
