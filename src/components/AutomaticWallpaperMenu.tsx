import { useEffect } from "react";

type Props = { position: { x: number; y: number } | null; onClose: () => void; onReject: () => void; onKeep: () => void };

export function AutomaticWallpaperMenu({ position, onClose, onReject, onKeep }: Props) {
  useEffect(() => {
    if (!position) return;
    const dismiss = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [position, onClose]);

  if (!position) return null;
  const left = Math.max(8, Math.min(position.x, window.innerWidth - 272));
  const top = Math.max(8, Math.min(position.y, window.innerHeight - 116));
  return <div className="automatic-wallpaper-menu-dismiss" onClick={onClose} onContextMenu={event => { event.preventDefault(); onClose(); }}>
    <div className="automatic-wallpaper-menu" style={{ left, top }} role="menu" aria-label="Background options" onClick={event => event.stopPropagation()}>
      <button className="automatic-wallpaper-menu-keep" role="menuitem" onClick={() => { onClose(); onKeep(); }}>
        <span className="miru-symbol" aria-hidden="true">push_pin</span>
        <span>Keep this background</span>
      </button>
      <button className="automatic-wallpaper-menu-next" role="menuitem" onClick={() => { onClose(); onReject(); }}>
        <span className="miru-symbol" aria-hidden="true">thumb_down</span>
        <span>I don't like this background</span>
      </button>
    </div>
  </div>;
}
