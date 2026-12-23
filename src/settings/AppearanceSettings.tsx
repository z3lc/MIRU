import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import { imageReferrerPolicy } from "../lib/media";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; wallpaperLayers: {a:string;b:string}; activeWallpaperLayer: "a"|"b"; };

export function AppearanceSettings({ settings, updateSettings, wallpaperLayers, activeWallpaperLayer }: Props) {
  return (
<>
                <div className="settings-page-heading">
                  <span className="settings-eyebrow">PERSONALISE MIRU</span>
                  <h1>Appearance</h1>
                  <p>Make MIRU feel right at home.</p>
                </div>

               <section className="settings-card wallpaper-settings">
  <div className="settings-card-heading">
    <div>
      <h2>Background</h2>
      <p>Choose your own image, or let MIRU handle it.</p>
    </div>
  </div>

  <label className="wallpaper-label">
    Image URL

    <input
      className="wallpaper-url-input"
      value={settings.wallpaperUrl}
      onChange={event =>
        updateSettings({ wallpaperUrl: event.target.value })
      }
      placeholder="Paste an image URL, or leave empty for automatic..."
    />
  </label>

  <div className="wallpaper-preview">
    {settings.wallpaperUrl.trim() ? (
      <img
        src={settings.wallpaperUrl}
        referrerPolicy={imageReferrerPolicy(settings.wallpaperUrl)}
        alt="Custom wallpaper preview"
      />
    ) : (
      <img
        src={
          activeWallpaperLayer === "a"
            ? wallpaperLayers.a
            : wallpaperLayers.b
        }
        referrerPolicy={imageReferrerPolicy(activeWallpaperLayer === "a" ? wallpaperLayers.a : wallpaperLayers.b)}
        alt="Automatic wallpaper preview"
      />
    )}

    <span>
      {settings.wallpaperUrl.trim()
        ? "CUSTOM BACKGROUND"
        : "AUTOMATIC BACKGROUND"}
    </span>
  </div>
</section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Theme</h2>
                      <p>Choose a light, dark or true black interface.</p>
                    </div>
                  </div>
                  <div className="theme-options" role="group" aria-label="Interface theme">
                    {([ ["light", "Light"], ["dark", "Dark"], ["oled", "OLED"] ] as const).map(([value, label]) => (
                      <button key={value} className={settings.theme === value ? "chosen" : ""} aria-pressed={settings.theme === value} onClick={() => updateSettings({ theme: value })}>
                        <span className={`theme-swatch ${value}`} />{label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Image quality</h2>
                      <p>Choose how images are loaded in the gallery.</p>
                    </div>
                  </div>

                  <div className="quality-options">
                    {([
                      ["full", "Full", "Original quality"],
                      ["medium", "Medium", "Balanced"],
                      ["low", "Low", "Faster loading"],
                    ] as const).map(([value, label, description]) => (
                      <button
                        key={value}
                        className={settings.quality === value ? "chosen" : ""}
                        onClick={() => updateSettings({ quality: value })}
                      >
                        <span className="quality-radio">
                          {settings.quality === value ? "●" : "○"}
                        </span>
                        <strong>{label}</strong>
                        <small>{description}</small>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Search cache</h2>
                      <p>
                        Keep previous search results locally so revisiting
                        pages doesn't send another request.
                      </p>
                    </div>
                  </div>

                  <div className="cache-size-options">
                    {[0, 128, 256, 512, 1024, 2048].map(size => (
                      <button
                        key={size}
                        className={settings.cacheSizeMb === size ? "chosen" : ""}
                        onClick={() => updateSettings({ cacheSizeMb: size })}
                      >
                        {size === 0
                          ? "Off"
                          : size >= 1024
                            ? `${size / 1024} GB`
                            : `${size} MB`}
                      </button>
                    ))}
                  </div>

                  <div className="cache-description">
                    {settings.cacheSizeMb === 0
                      ? "Caching disabled. Existing cached results will be cleared."
                      : `Maximum cache size: ${
                          settings.cacheSizeMb >= 1024
                            ? `${settings.cacheSizeMb / 1024} GB`
                            : `${settings.cacheSizeMb} MB`
                        }. Oldest results are removed automatically.`}
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Night mode</h2>
                      <p>Dim artwork while keeping the interface readable.</p>
                    </div>

                    <label className="miru-switch">
                      <input
                        type="checkbox"
                        checked={settings.nightMode}
                        onChange={event =>
                          updateSettings({ nightMode: event.target.checked })
                        }
                      />
                      <span />
                    </label>
                  </div>

                  {settings.nightMode && (
                    <div className="range-setting">
                      <div>
                        <span>Image dimming</span>
                        <strong>{settings.nightDim}%</strong>
                      </div>

                      <input
                        type="range"
                        min="10"
                        max="85"
                        step="5"
                        value={settings.nightDim}
                        onChange={event =>
                          updateSettings({
                            nightDim: Number(event.target.value),
                          })
                        }
                      />

                      <div className="range-labels">
                        <span>Subtle</span>
                        <span>Very dark</span>
                      </div>
                    </div>
                  )}
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Gallery</h2>
                      <p>Fine-tune how posts appear.</p>
                    </div>
                  </div>

                  <SettingRow
                    title="Compact gallery"
                    description="Fit more images into each row."
                    checked={settings.compactGallery}
                    onChange={value =>
                      updateSettings({ compactGallery: value })
                    }
                  />

                  <SettingRow
                    title="Show source labels"
                    description="Display the booru name on each post."
                    checked={settings.showSource}
                    onChange={value =>
                      updateSettings({ showSource: value })
                    }
                  />

                  <SettingRow
                    title="Reduce motion"
                    description="Disable hover animations and transitions."
                    checked={settings.reduceMotion}
                    onChange={value =>
                      updateSettings({ reduceMotion: value })
                    }
                  />
                </section>
              </>
  );
}
