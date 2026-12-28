export function SettingRow({ title, description, checked, onChange, disabled = false }: { title: string; description: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <div className="setting-row">
      <div><strong>{title}</strong><small>{description}</small></div>
      <label className="miru-switch" aria-label={title}>
        <input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} />
        <span />
      </label>
    </div>
  );
}
