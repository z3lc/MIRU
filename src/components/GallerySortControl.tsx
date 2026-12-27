import { useState } from "react";
import type { GallerySortMode } from "../hooks/useGalleryPosts";

const OPTIONS: Array<{ value: GallerySortMode; label: string; icon: string }> = [
  { value: "newest", label: "Newest first", icon: "schedule" },
  { value: "quality-high", label: "Highest quality", icon: "high_quality" },
  { value: "quality-low", label: "Lowest quality", icon: "photo_size_select_small" },
  { value: "oldest", label: "Oldest first", icon: "history" },
];

export function GallerySortControl({ value, onChange }: { value: GallerySortMode; onChange: (value: GallerySortMode) => void }) {
  const [open, setOpen] = useState(false);
  const selected = OPTIONS.find(option => option.value === value) ?? OPTIONS[0];
  return <div className="gallery-sort-control">
    <button type="button" className="gallery-sort-trigger" aria-label={`Sort current page: ${selected.label}`} aria-expanded={open} onClick={() => setOpen(current => !current)}>
      <span className="miru-symbol" aria-hidden="true">sort</span>
      <span className="gallery-sort-trigger-label">{selected.label}</span>
      <span className={`miru-symbol gallery-sort-chevron ${open ? "open" : ""}`} aria-hidden="true">expand_more</span>
    </button>
    {open && <>
      <button type="button" className="gallery-sort-dismiss" aria-label="Close sort menu" onClick={() => setOpen(false)} />
      <div className="gallery-sort-menu" role="menu" aria-label="Sort current page">
        <span className="gallery-sort-indicator" aria-hidden="true" style={{ transform: `translateY(${OPTIONS.findIndex(option => option.value === value) * 44}px)` }} />
        {OPTIONS.map(option => <button type="button" role="menuitemradio" aria-checked={value === option.value} className={value === option.value ? "selected" : ""} key={option.value} onClick={() => onChange(option.value)}>
          <span className="miru-symbol" aria-hidden="true">{option.icon}</span><span>{option.label}</span>
          {value === option.value && <span className="miru-symbol gallery-sort-check" aria-hidden="true">check</span>}
        </button>)}
      </div>
    </>}
  </div>;
}
