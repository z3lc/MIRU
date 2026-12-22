import type { ReactNode } from "react";
import { Palette, Images, SlidersHorizontal, Plug, Info, Code2, Server, Shield } from "lucide-react";
import type { SettingsSection } from "../types/settings";

export function SettingsLayout({ section, onSectionChange, children }: { section:SettingsSection; onSectionChange:(section:SettingsSection)=>void; children:ReactNode }) {
  return (
    <section className="settings-page">
      <aside className="settings-sidebar">
        <div className="settings-sidebar-heading"><span>YOUR PREFERENCES</span></div>
        <button className={section === "appearance" ? "selected" : ""} onClick={() => onSectionChange("appearance")}><Palette aria-hidden="true" />Appearance</button>
        <button className={section === "sources" ? "selected" : ""} onClick={() => onSectionChange("sources")}><Images aria-hidden="true" />Sources</button>
        <button className={section === "content" ? "selected" : ""} onClick={() => onSectionChange("content")}><SlidersHorizontal aria-hidden="true" />Content</button>
        <button className={section === "miru-server" ? "selected" : ""} onClick={() => onSectionChange("miru-server")}><Server aria-hidden="true" />MIRU Server</button>
        <button className={section === "security" ? "selected" : ""} onClick={() => onSectionChange("security")}><Shield aria-hidden="true" />Security</button>
        <button className={section === "integrations" ? "selected" : ""} onClick={() => onSectionChange("integrations")}><Plug aria-hidden="true" />Integrations</button>
        <button className={section === "about" ? "selected" : ""} onClick={() => onSectionChange("about")}><Info aria-hidden="true" />About</button>
        <button className={section === "developer" ? "selected" : ""} onClick={() => onSectionChange("developer")}><Code2 aria-hidden="true" />Developer Settings</button>
        <div className="settings-sidebar-footer">MIRU · Preferences</div>
      </aside>
      <div className="settings-main">{children}</div>
    </section>
  );
}
