import { Download, Heart, Home, Settings, Sparkles, X } from "lucide-react";
import { version } from "../../package.json";

type Props = {
  open: boolean;
  downloadsCount: number;
  favouritesCount: number;
  homeActive: boolean;
  forYouActive: boolean;
  favouritesActive: boolean;
  downloadsActive: boolean;
  settingsActive: boolean;
  onClose: () => void;
  onHome: () => void;
  onForYou: () => void;
  onFavourites: () => void;
  onDownloads: () => void;
  onSettings: () => void;
};

export function NavigationDrawer({ open, downloadsCount, favouritesCount, homeActive, forYouActive, favouritesActive, downloadsActive, settingsActive, onClose, onHome, onForYou, onFavourites, onDownloads, onSettings }: Props) {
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
        <button className={`navigation-item ${forYouActive ? "active" : ""}`} onClick={onForYou}><Sparkles aria-hidden="true" />For You</button>
        <button className={`navigation-item ${favouritesActive ? "active" : ""}`} onClick={onFavourites}><Heart aria-hidden="true" />Favourites<small>{favouritesCount}</small></button>
        <button className={`navigation-item ${downloadsActive ? "active" : ""}`} onClick={onDownloads}><Download aria-hidden="true" />Downloads{downloadsCount > 0 && <small>{downloadsCount}</small>}</button>
        <div className="navigation-label navigation-settings-label">PREFERENCES</div>
        <button className={`navigation-item ${settingsActive ? "active" : ""}`} onClick={onSettings}><Settings aria-hidden="true" />Settings</button>
        <div className="navigation-footer"><span className="navigation-footer-logo">miru.</span><span>{`v${version} · u can haz a waifu`}</span></div>
      </aside>
    </div>
  );
}
