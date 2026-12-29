import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; tagInput: string; setTagInput: (value:string)=>void; addBlacklistedTag: ()=>void; removeBlacklistedTag: (tag:string)=>void; setNsfwPrompt: (value:boolean)=>void; };

export function ContentSettings({ settings, updateSettings, tagInput, setTagInput, addBlacklistedTag, removeBlacklistedTag, setNsfwPrompt }: Props) {
  return (
<>

                <section className="settings-card">
                  <h2>Download filenames</h2>
                  <p className="settings-description">Choose how saved files are named. Available tokens: {"{source}"}, {"{id}"}, {"{artist}"}, {"{title}"}. The file extension is added automatically.</p>
                  <label className="md-field md-field--filled"><span className="md-field__label">Filename template</span><input value={settings.downloadFilenameTemplate} onChange={event => updateSettings({ downloadFilenameTemplate: event.target.value })} placeholder="{source}-{id}" /></label>
                  <small className="blacklist-empty">Example: {settings.downloadFilenameTemplate.split("{source}").join("danbooru").split("{id}").join("12345").split("{artist}").join("artist_name").split("{title}").join("artwork")}.jpg</small>
                </section>

                <section className="settings-card">
                  <h2>Automatic favourites</h2>
                  <SettingRow title="Automatically favourite saved posts" description="Add a post to favourites when you mark it as saved." checked={settings.autoFavouriteSaved} onChange={value => updateSettings({ autoFavouriteSaved: value })} />
                  <SettingRow title="Automatically favourite downloaded/imported posts" description="Add a post to favourites after a successful download or PhotoPrism upload." checked={settings.autoFavouriteDownloaded} onChange={value => updateSettings({ autoFavouriteDownloaded: value })} />
                  <SettingRow title="Auto favourite images inside collections" description="Automatically add an image to Favourites when it is added to a collection." checked={settings.autoFavouriteCollections} onChange={value => updateSettings({ autoFavouriteCollections: value })} />
                </section>

                <section className="settings-card">
                  <h2>Rating preferences</h2>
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
                    <div className="content-warning" role="note">
                      <span className="content-warning-icon miru-symbol" aria-hidden="true">info</span>
                      <span>
                        Adult content is enabled. Source rating systems may differ,
                        so some posts may not be classified consistently.
                      </span>
                    </div>
                  )}
                </section>

                <section className="settings-card">
                  <h2>Tag blacklist</h2>

                  <div className="blacklist-input">
                    <label className="md-field md-field--filled"><span className="md-field__label">Tag to block</span>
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
                    </label>

                    <button
                      disabled={!tagInput.trim()}
                      onClick={addBlacklistedTag}
                    >
                      Add
                    </button>
                  </div>

                  <div className="blacklist-tags">
                    {settings.blacklistedTags.map(tag => (
                      <span className="search-tag blacklist-tag" key={tag}>
                        {tag}
                        <button type="button" className="search-tag-remove" aria-label={`Remove ${tag} from blacklist`} title="Remove tag" onClick={() => removeBlacklistedTag(tag)}>
                          <span className="miru-symbol" aria-hidden="true">close</span>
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
