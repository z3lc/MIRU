import { useRef } from "react";
import { notifyToast } from "../lib/toast";
type Props = { exportLibrary: () => Promise<boolean>; importLibrary: (file: File) => Promise<void> };
export function LibrarySettings({ exportLibrary, importLibrary }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <div className="settings-page-heading"><span className="settings-eyebrow">BACKUPS & RESTORE</span><h1>Library</h1><p>Back up your MIRU library, settings and local preferences.</p></div>
    <section className="settings-card library-backup-card">
      <h2>Export backup</h2><p className="settings-description">Create a JSON backup containing your saved searches, favourite tags, collections and MIRU settings. Encrypted image files remain in local storage and are not included.</p>
      <button className="settings-primary-button" onClick={() => { void exportLibrary().then(exported => { if (exported) notifyToast("Backup exported successfully.", { title: "MIRU backup", tone: "success" }); }).catch(error => notifyToast(`Export failed: ${String(error)}`, { title: "MIRU backup", tone: "error" })); }}><span className="miru-symbol">file_download</span> Export MIRU backup</button>
    </section>
    <section className="settings-card library-backup-card">
      <h2>Import backup</h2><p className="settings-description">Restore a previous MIRU JSON backup. A full backup replaces the current local settings and library data.</p>
      <input ref={input} hidden type="file" accept="application/json,.json" onChange={event => { const file = event.target.files?.[0]; if (file) void importLibrary(file).then(() => notifyToast("Backup imported.", { title: "MIRU backup", tone: "success" })).catch(error => notifyToast(String(error), { title: "MIRU backup", tone: "error" })); event.currentTarget.value = ""; }} />
      <button onClick={() => input.current?.click()}><span className="miru-symbol">file_upload</span> Choose backup file</button>
    </section>
  </>;
}
