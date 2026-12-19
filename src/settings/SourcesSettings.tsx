import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import { SOURCES } from "../booru";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; toggleSource: (name:string)=>void; };

export function SourcesSettings({ settings, updateSettings, toggleSource }: Props) {
  return (
<>
                <div className="settings-page-heading">
                  <span className="settings-eyebrow">YOUR BOORUS</span>
                  <h1>Sources</h1>
                  <p>Choose which websites MIRU searches.</p>
                </div>

                <section className="settings-card">
                  <div className="source-actions">
                    <h2>Connected sources</h2>

                    <div>
                      <button
                        onClick={() =>
                          updateSettings({
                            sources: Object.fromEntries(
                              SOURCES.map(s => [s, true])
                            ),
                          })
                        }
                      >
                        Enable all
                      </button>

                      <button
                        onClick={() =>
                          updateSettings({
                            sources: Object.fromEntries(
                              SOURCES.map(s => [s, false])
                            ),
                          })
                        }
                      >
                        Disable all
                      </button>
                    </div>
                  </div>

                  {SOURCES.map(name => (
                    <SettingRow
                      key={name}
                      title={name}
                      description={
                        settings.sources[name]
                          ? "Included in searches"
                          : "Excluded from searches"
                      }
                      checked={settings.sources[name] ?? true}
                      onChange={() => toggleSource(name)}
                    />
                  ))}
                </section>
              </>
  );
}
