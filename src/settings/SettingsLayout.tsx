import type { ReactNode } from "react";
import type { SettingsSection } from "../types/settings";

export function SettingsLayout({ section, onSectionChange, children }: { section:SettingsSection; onSectionChange:(section:SettingsSection)=>void; children:ReactNode }) {
  return (
    <section className="settings-page">
      <aside className="settings-sidebar">
        <div className="settings-sidebar-heading"><span>YOUR PREFERENCES</span></div>
        <button className={section === "appearance" ? "selected" : ""} onClick={() => onSectionChange("appearance")}><span>◐</span>Appearance</button>
        <button className={section === "sources" ? "selected" : ""} onClick={() => onSectionChange("sources")}><span>◎</span>Sources</button>
        <button className={section === "content" ? "selected" : ""} onClick={() => onSectionChange("content")}><span>◈</span>Content</button>
        <button className={section === "integrations" ? "selected" : ""} onClick={() => onSectionChange("integrations")}><span>⌘</span>Integrations</button>
        <button className={section === "about" ? "selected" : ""} onClick={() => onSectionChange("about")}><span>ⓘ</span>About</button>
        <button className={section === "developer" ? "selected" : ""} onClick={() => onSectionChange("developer")}><span>⌘</span>Developer Settings</button>
        <div className="settings-sidebar-footer">MIRU · Preferences</div>
      </aside>
      <div className="settings-main">{children}</div>
    </section>
  );
}
