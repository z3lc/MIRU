import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; tagInput: string; setTagInput: (value:string)=>void; addBlacklistedTag: ()=>void; removeBlacklistedTag: (tag:string)=>void; setNsfwPrompt: (value:boolean)=>void; };

export function ContentSettings({ settings, updateSettings, tagInput, setTagInput, addBlacklistedTag, removeBlacklistedTag, setNsfwPrompt }: Props) {
  return (
<>
                <div className="settings-page-heading">
                  <span className="settings-eyebrow">CONTENT PREFERENCES</span>
                  <h1>Content</h1>
                  <p>Control what MIRU is allowed to display.</p>
                </div>

                <section className="settings-card">
                  <h2>Automatic favourites</h2>
                  <p>Choose which successful actions add posts to favourites.</p>
                  <SettingRow title="Automatically favourite saved posts" description="Add a post to favourites when you mark it as saved." checked={settings.autoFavouriteSaved} onChange={value => updateSettings({ autoFavouriteSaved: value })} />
                  <SettingRow title="Automatically favourite downloaded/imported posts" description="Add a post to favourites after a successful download or PhotoPrism upload." checked={settings.autoFavouriteDownloaded} onChange={value => updateSettings({ autoFavouriteDownloaded: value })} />
                </section>

                <section className="settings-card">
                  <h2>Rating preferences</h2>
                  <p>
                    Keep adult content disabled unless you explicitly enable it.
                  </p>

                  <SettingRow
                    title="Enable NSFW posts"
                    description="Allow adult-rated content in search results."
                    checked={settings.nsfw}
                    onChange={value => {
                      if (value) setNsfwPrompt(true);
                      else updateSettings({ nsfw: false });
                    }}
                  />

                  {settings.nsfw && (
                    <div className="content-warning">
                      Adult content is enabled. Source rating systems may
                      differ, so some posts may not be classified consistently.
                    </div>
                  )}
                </section>

                <section className="settings-card">
                  <h2>Tag blacklist</h2>
                  <p>Posts containing these tags will be hidden from your gallery.</p>

                  <div className="blacklist-input">
                    <input
                      value={tagInput}
                      onChange={event => setTagInput(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addBlacklistedTag();
                        }
                      }}
                      placeholder="Add a tag..."
                    />

                    <button
                      disabled={!tagInput.trim()}
                      onClick={addBlacklistedTag}
                    >
                      Add
                    </button>
                  </div>

                  <div className="blacklist-tags">
                    {settings.blacklistedTags.map(tag => (
                      <span className="blacklist-tag" key={tag}>
                        {tag}
                        <button type="button" aria-label={`Remove ${tag} from blacklist`} title="Remove tag" onClick={() => removeBlacklistedTag(tag)}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  {settings.blacklistedTags.length === 0 && (
                    <small className="blacklist-empty">No tags blocked.</small>
                  )}
                </section>
              </>
  );
}
