
import { useState } from "react";
import { version } from "../../package.json";
import type { SearchTab } from "../hooks/useSearchTabs";

type Props = {
  open: boolean;
  downloadsCount: number;
  favouritesCount: number;
  homeActive: boolean;
  reverseSearchActive: boolean;
  forYouActive: boolean;
  followingActive: boolean;
  followingCount: number;
  favouritesActive: boolean;
  downloadsActive: boolean;
  settingsActive: boolean;
  tabs: SearchTab[];
  activeTabId: string | null;
  onClose: () => void;
  onHome: () => void;
  onReverseSearch: () => void;
  onForYou: () => void;
  onFollowing: () => void;
  onFavourites: () => void;
  onDownloads: () => void;
  onSettings: () => void;
  onSelectTab: (id: string) => void;
  onCreateTab: () => void;
  onCloseTab: (id: string) => void;
};

export function NavigationDrawer({
  open, downloadsCount, favouritesCount, homeActive, reverseSearchActive, forYouActive, favouritesActive,
  downloadsActive, settingsActive, followingActive, followingCount, tabs, activeTabId, onClose, onHome, onForYou, onFollowing,
  onFavourites, onDownloads, onSettings, onSelectTab, onCreateTab, onCloseTab, onReverseSearch,
}: Props) {
  const [logoHovered, setLogoHovered] = useState(false);
  return (
    <div className={`navigation-backdrop ${open ? "is-open" : "is-closed"}`} aria-hidden={!open}>
      <aside
        className={`navigation-drawer ${open ? "is-open" : "is-closed"}`}
        onClick={event => event.stopPropagation()}
        inert={!open}
        aria-label="Main navigation"
      >
        <div className="navigation-heading">
          <span>miru<span className="navigation-dot">.</span></span>
          <button onClick={onClose} aria-label="Close navigation"><span className="miru-symbol" aria-hidden="true">close</span></button>
        </div>
        <div className="navigation-label">LIBRARY</div>
        <button className={`navigation-item ${homeActive ? "active" : ""}`} onClick={onHome}><span className="miru-symbol" aria-hidden="true">home</span>Home</button>
        <button className={`navigation-item ${reverseSearchActive ? "active" : ""}`} onClick={onReverseSearch}><span className="miru-symbol" aria-hidden="true">image_search</span>Reverse Image Search</button>
        <div className="navigation-tabs-heading">
          <span className="navigation-label">TABS</span>
          <button className="navigation-add-tab" onClick={onCreateTab} disabled={tabs.length >= 12} aria-label="New tab" title={tabs.length >= 12 ? "Maximum 12 tabs" : "New tab"}><span className="miru-symbol" aria-hidden="true">add</span></button>
        </div>
        <div className="navigation-tabs">
          {tabs.map(tab => (
            <div className={`navigation-tab ${tab.id === activeTabId ? "active" : ""}`} key={tab.id}>
              <button className="navigation-tab-select" onClick={() => onSelectTab(tab.id)}>
                <span className="miru-symbol" aria-hidden="true">tab</span>
                <span className="navigation-tab-copy">
                  <strong>{tab.name}</strong>
                  <small>{tab.query.trim() || "New search"} · {tab.source} · Page {tab.page}</small>
                </span>
              </button>
              {tabs.length > 1 && <button className="navigation-tab-close" onClick={() => onCloseTab(tab.id)} aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`}><span className="miru-symbol" aria-hidden="true">close</span></button>}
            </div>
          ))}
        </div>
        <button className={`navigation-item ${forYouActive ? "active" : ""}`} onClick={onForYou}><span className="miru-symbol" aria-hidden="true">auto_awesome</span>For You</button>
        <button className={`navigation-item ${followingActive ? "active" : ""}`} onClick={onFollowing}><span className="miru-symbol" aria-hidden="true">person</span>Following<small>{followingCount}</small></button>
        <button className={`navigation-item ${favouritesActive ? "active" : ""}`} onClick={onFavourites}><span className="miru-symbol" aria-hidden="true">favorite</span>Favourites<small>{favouritesCount}</small></button>
        <button className={`navigation-item ${downloadsActive ? "active" : ""}`} onClick={onDownloads}><span className="miru-symbol" aria-hidden="true">download</span>Downloads{downloadsCount > 0 && <small>{downloadsCount}</small>}</button>
        <div className="navigation-label navigation-settings-label">PREFERENCES</div>
        <button className={`navigation-item ${settingsActive ? "active" : ""}`} onClick={onSettings}><span className="miru-symbol" aria-hidden="true">settings</span>Settings</button>
        <div className="navigation-footer"><span className="navigation-footer-logo" onMouseEnter={() => setLogoHovered(true)} onMouseLeave={() => setLogoHovered(false)}>{logoHovered ? "miruwu." : "miru."}</span><span>{`v${version} · u can haz a waifu`}</span></div>
      </aside>
    </div>
  );
}
