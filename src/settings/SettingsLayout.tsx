import { useState } from "react";
import type { ReactNode } from "react";
import type { SettingsSection } from "../types/settings";

export function SettingsLayout({ section, onSectionChange, children }: { section:SettingsSection; onSectionChange:(section:SettingsSection)=>void; children:ReactNode }) {
  const [developerUnlocked, setDeveloperUnlocked] = useState(false);
  const [aboutClicks, setAboutClicks] = useState(0);
  const handleAboutClick = () => {
    onSectionChange("about");
    const nextClicks = aboutClicks + 1;
    setAboutClicks(nextClicks);
    if (nextClicks >= 7) setDeveloperUnlocked(true);
  };
  return (
    <section className="settings-page">
      <aside className="settings-sidebar">
        <div className="settings-sidebar-heading"><span>YOUR PREFERENCES</span></div>
        <button className={section === "appearance" ? "selected" : ""} onClick={() => onSectionChange("appearance")}><span className="miru-symbol" aria-hidden="true">palette</span>Appearance</button>
        <button className={section === "sources" ? "selected" : ""} onClick={() => onSectionChange("sources")}><span className="miru-symbol" aria-hidden="true">photo_library</span>Sources</button>
        <button className={section === "content" ? "selected" : ""} onClick={() => onSectionChange("content")}><span className="miru-symbol" aria-hidden="true">tune</span>Content</button>
        <button className={section === "miru-server" ? "selected" : ""} onClick={() => onSectionChange("miru-server")}><span className="miru-symbol" aria-hidden="true">dns</span>MIRU Server</button>
        <button className={section === "security" ? "selected" : ""} onClick={() => onSectionChange("security")}><span className="miru-symbol" aria-hidden="true">shield</span>Security</button>
        <button className={section === "integrations" ? "selected" : ""} onClick={() => onSectionChange("integrations")}><span className="miru-symbol" aria-hidden="true">extension</span>Integrations</button>
        <button className={section === "about" ? "selected" : ""} onClick={handleAboutClick}><span className="miru-symbol" aria-hidden="true">info</span>About</button>
        {developerUnlocked && <button className={section === "developer" ? "selected" : ""} onClick={() => onSectionChange("developer")}><span className="miru-symbol" aria-hidden="true">code</span>Developer Settings</button>}
        <div className="settings-sidebar-footer">MIRU · Preferences</div>
      </aside>
      <div className="settings-main">{children}</div>
    </section>
  );
}
