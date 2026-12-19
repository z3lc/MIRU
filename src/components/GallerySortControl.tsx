import type { GallerySortMode } from "../hooks/useGalleryPosts";

const OPTIONS: Array<[GallerySortMode, string]> = [
  ["newest", "Newest First"],
  ["quality-high", "Highest Quality First"],
  ["quality-low", "Lowest Quality First"],
  ["oldest", "Oldest First"],
];

export function GallerySortControl({ value, onChange }: { value: GallerySortMode; onChange: (value: GallerySortMode) => void }) {
  return <label className="gallery-sort-control">
    <span>Sort current page</span>
    <select aria-label="Sort current page" value={value} onChange={event => onChange(event.target.value as GallerySortMode)}>
      {OPTIONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </label>;
}
