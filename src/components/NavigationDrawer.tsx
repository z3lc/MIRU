import { Download, Heart, Home, Settings, Sparkles, X, Plus, PanelsTopLeft, UserRound, Image } from "lucide-react";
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
  if (!open) return null;
  return (
    <div className="navigation-backdrop" onClick={onClose}>
      <aside className="navigation-drawer" onClick={event => event.stopPropagation()}>
        <div className="navigation-heading">
          <span>miru<span className="navigation-dot">.</span></span>
          <button onClick={onClose} aria-label="Close navigation"><X aria-hidden="true" /></button>
        </div>
        <div className="navigation-label">LIBRARY</div>
        <button className={`navigation-item ${homeActive ? "active" : ""}`} onClick={onHome}><Home aria-hidden="true" />Home</button>
        <button className={`navigation-item ${reverseSearchActive ? "active" : ""}`} onClick={onReverseSearch}><Image aria-hidden="true" />Reverse Image Search</button>
        <div className="navigation-tabs-heading">
          <span className="navigation-label">TABS</span>
          <button className="navigation-add-tab" onClick={onCreateTab} disabled={tabs.length >= 12} aria-label="New tab" title={tabs.length >= 12 ? "Maximum 12 tabs" : "New tab"}><Plus aria-hidden="true" /></button>
        </div>
        <div className="navigation-tabs">
          {tabs.map(tab => (
            <div className={`navigation-tab ${tab.id === activeTabId ? "active" : ""}`} key={tab.id}>
              <button className="navigation-tab-select" onClick={() => onSelectTab(tab.id)}>
                <PanelsTopLeft aria-hidden="true" />
                <span className="navigation-tab-copy">
                  <strong>{tab.name}</strong>
                  <small>{tab.query.trim() || "New search"} · {tab.source} · Page {tab.page}</small>
                </span>
              </button>
              {tabs.length > 1 && <button className="navigation-tab-close" onClick={() => onCloseTab(tab.id)} aria-label={`Close ${tab.name}`} title={`Close ${tab.name}`}><X aria-hidden="true" /></button>}
            </div>
          ))}
        </div>
        <button className={`navigation-item ${forYouActive ? "active" : ""}`} onClick={onForYou}><Sparkles aria-hidden="true" />For You</button>
        <button className={`navigation-item ${followingActive ? "active" : ""}`} onClick={onFollowing}><UserRound aria-hidden="true" />Following<small>{followingCount}</small></button>
        <button className={`navigation-item ${favouritesActive ? "active" : ""}`} onClick={onFavourites}><Heart aria-hidden="true" />Favourites<small>{favouritesCount}</small></button>
        <button className={`navigation-item ${downloadsActive ? "active" : ""}`} onClick={onDownloads}><Download aria-hidden="true" />Downloads{downloadsCount > 0 && <small>{downloadsCount}</small>}</button>
        <div className="navigation-label navigation-settings-label">PREFERENCES</div>
        <button className={`navigation-item ${settingsActive ? "active" : ""}`} onClick={onSettings}><Settings aria-hidden="true" />Settings</button>
        <div className="navigation-footer"><span className="navigation-footer-logo">miru.</span><span>{`v${version} · u can haz a waifu`}</span></div>
      </aside>
    </div>
  );
}
