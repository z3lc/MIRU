import { useState } from "react";
import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import "./ContentSettings.css";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; setNsfwPrompt: (value:boolean)=>void; };

const RATING_OPTIONS: Array<{ value: Settings["ratingPreference"]; label: string; icon: string }> = [
  { value: "general", label: "General", icon: "shield" },
  { value: "sensitive", label: "Sensitive", icon: "visibility" },
  { value: "questionable", label: "Questionable", icon: "warning" },
  { value: "explicit", label: "Explicit", icon: "18_up_rating" },
];

export function ContentSettings({ settings, updateSettings, setNsfwPrompt }: Props) {
  const [ratingMenuOpen, setRatingMenuOpen] = useState(false);
  const selectedRating = RATING_OPTIONS.find(option => option.value === settings.ratingPreference) ?? RATING_OPTIONS[0];
  const chooseRating = (value: Settings["ratingPreference"]) => {
    if (value === "explicit" && settings.ratingPreference !== "explicit") setNsfwPrompt(true);
    else updateSettings({ ratingPreference: value, nsfw: value !== "general" });
  };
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
                  <p className="settings-description">Choose the highest content rating MIRU should show. Providers with their own rating systems are translated into these four levels.</p>
                  <div className="rating-preference-field">
                    <span className="rating-preference-label">Maximum rating</span>
                    <div className="gallery-sort-control dns-provider-control rating-preference-control" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setRatingMenuOpen(false); }} onKeyDown={event => { if (event.key === "Escape") setRatingMenuOpen(false); }}>
                      <button
                        type="button"
                        className="gallery-sort-trigger"
                        aria-label={`Maximum rating: ${selectedRating.label}`}
                        aria-expanded={ratingMenuOpen}
                        onClick={() => setRatingMenuOpen(current => !current)}
                      >
                        <span className="miru-symbol" aria-hidden="true">{selectedRating.icon}</span>
                        <span className="gallery-sort-trigger-label">{selectedRating.label}</span>
                        <span className={`miru-symbol gallery-sort-chevron ${ratingMenuOpen ? "open" : ""}`} aria-hidden="true">expand_more</span>
                      </button>
                      {ratingMenuOpen && (
                        <div className="gallery-sort-menu dns-provider-menu" role="menu" aria-label="Maximum content rating">
                          <span
                            className="gallery-sort-indicator"
                            aria-hidden="true"
                            style={{ transform: `translateY(${RATING_OPTIONS.findIndex(option => option.value === settings.ratingPreference) * 44}px)` }}
                          />
                          {RATING_OPTIONS.map(option => (
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={settings.ratingPreference === option.value}
                              className={settings.ratingPreference === option.value ? "selected" : ""}
                              key={option.value}
                              onClick={() => chooseRating(option.value)}
                            >
                              <span className="miru-symbol" aria-hidden="true">{option.icon}</span>
                              <span>{option.label}</span>
                              {settings.ratingPreference === option.value && <span className="miru-symbol gallery-sort-check" aria-hidden="true">check</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

              </>
  );
}
