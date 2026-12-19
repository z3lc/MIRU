import { useEffect } from "react";

type Props = { position: { x: number; y: number } | null; onClose: () => void; onReject: () => void };

export function AutomaticWallpaperMenu({ position, onClose, onReject }: Props) {
  useEffect(() => {
    if (!position) return;
    const dismiss = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [position, onClose]);

  if (!position) return null;
  const left = Math.max(8, Math.min(position.x, window.innerWidth - 240));
  const top = Math.max(8, Math.min(position.y, window.innerHeight - 60));
  return <div className="automatic-wallpaper-menu-dismiss" onClick={onClose} onContextMenu={event => { event.preventDefault(); onClose(); }}>
    <div className="automatic-wallpaper-menu" style={{ left, top }} role="menu" onClick={event => event.stopPropagation()}>
      <button role="menuitem" onClick={() => { onClose(); onReject(); }}>I don't like this background.</button>
    </div>
  </div>;
}
