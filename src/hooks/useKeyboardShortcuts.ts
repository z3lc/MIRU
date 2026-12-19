import { useEffect } from "react";
import type { BooruPost } from "../booru";

export function useKeyboardShortcuts({selected,moveViewer,closeViewer,settingsOpen,setSettingsOpen,contextMenu,setContextMenu,menuOpen,setMenuOpen}:{selected:BooruPost|null;moveViewer:(direction:number)=>void;closeViewer:()=>void;settingsOpen:boolean;setSettingsOpen:(open:boolean)=>void;contextMenu:unknown;setContextMenu:(menu:null)=>void;menuOpen:boolean;setMenuOpen:(open:boolean)=>void}) {
  useEffect(() => {
    function handleKeyDown(event:KeyboardEvent) {
      if (contextMenu && event.key === "Escape") { setContextMenu(null); return; }
      if (menuOpen) { if (event.key === "Escape") setMenuOpen(false); return; }
      if (selected) {
        if (event.key === "Escape") closeViewer();
        if (event.key === "ArrowLeft") moveViewer(-1);
        if (event.key === "ArrowRight") moveViewer(1);
      } else if (settingsOpen && event.key === "Escape") setSettingsOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, moveViewer, closeViewer, settingsOpen, setSettingsOpen, contextMenu, setContextMenu, menuOpen, setMenuOpen]);
}
