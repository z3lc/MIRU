import { useEffect, useState } from "react";
import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import { WavySlider } from "../components/WavyProgress";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; };

export function AppearanceSettings({ settings, updateSettings }: Props) {
  const [dimValue, setDimValue] = useState(settings.nightDim);
  const [isDraggingDim, setIsDraggingDim] = useState(false);

  useEffect(() => {
    if (!isDraggingDim) setDimValue(settings.nightDim);
  }, [settings.nightDim, isDraggingDim]);

  const updateDimWhileDragging = (value: number) => {
    setDimValue(value);
    updateSettings({ nightDim: value });
  };

  const finishDimDrag = (value = dimValue) => {
    const snapped = Math.min(85, Math.max(10, Math.round((value - 10) / 5) * 5 + 10));
    setIsDraggingDim(false);
    setDimValue(snapped);
    updateSettings({ nightDim: snapped });
  };

  return (
<>

               <section className="settings-card wallpaper-settings">
  <div className="settings-card-heading">
    <div>
      <h2>Background</h2>
    </div>
  </div>

  <label className="wallpaper-label md-field md-field--filled">
    <span className="md-field__label">Image URL</span>

    <input
      className="wallpaper-url-input"
      value={settings.wallpaperUrl}
      onChange={event =>
        updateSettings({ wallpaperUrl: event.target.value })
      }
      placeholder="Paste an image URL, or leave empty for automatic..."
    />
  </label>

</section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Theme</h2>
                    </div>
                  </div>
                  <div className="theme-options" role="group" aria-label="Interface theme">
                    {([ ["light", "Light"], ["dark", "Dark"], ["oled", "OLED"] ] as const).map(([value, label]) => (
                      <button key={value} className={settings.theme === value ? "chosen" : ""} aria-pressed={settings.theme === value} onClick={() => updateSettings({ theme: value })}>
                        <span className={`theme-swatch ${value}`} aria-hidden="true">
                          <svg viewBox="0 0 100 100" focusable="false">
                            <path d="M97.52 44.96C100 47.86 100 52.14 97.52 55.04C94.99 58.01 92.46 60.98 89.93 63.95C88.87 65.19 88.23 66.74 88.1 68.37C87.79 72.26 87.48 76.15 87.17 80.04C86.87 83.84 83.84 86.87 80.04 87.17C76.15 87.48 72.26 87.79 68.37 88.1C66.74 88.23 65.19 88.87 63.95 89.93C60.98 92.46 58.01 94.99 55.04 97.52C52.14 100 47.86 100 44.96 97.52C41.99 94.99 39.02 92.46 36.05 89.93C34.81 88.87 33.26 88.23 31.63 88.1C27.74 87.79 23.85 87.48 19.96 87.17C16.16 86.87 13.13 83.84 12.83 80.04C12.52 76.15 12.21 72.26 11.9 68.37C11.77 66.74 11.13 65.19 10.07 63.95C7.54 60.98 5.01 58.01 2.48 55.04C0 52.14 0 47.86 2.48 44.96C5.01 41.99 7.54 39.02 10.07 36.05C11.13 34.81 11.77 33.26 11.9 31.63C12.21 27.74 12.52 23.85 12.83 19.96C13.13 16.16 16.16 13.13 19.96 12.83C23.85 12.52 27.74 12.21 31.63 11.9C33.26 11.77 34.81 11.13 36.05 10.07C39.02 7.54 41.99 5.01 44.96 2.48C47.86 0 52.14 0 55.04 2.48C58.01 5.01 60.98 7.54 63.95 10.07C65.19 11.13 66.74 11.77 68.37 11.9C72.26 12.21 76.15 12.52 80.04 12.83C83.84 13.13 86.87 16.16 87.17 19.96C87.48 23.85 87.79 27.74 88.1 31.63C88.23 33.26 88.87 34.81 89.93 36.05C92.46 39.02 94.99 41.99 97.52 44.96Z" />
                          </svg>
                        </span>{label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Image quality</h2>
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
                        <span className={`quality-radio quality-swatch ${value}`} aria-hidden="true">
                          <svg viewBox="0 0 100 100" focusable="false">
                            <path d="M97.52 44.96C100 47.86 100 52.14 97.52 55.04C94.99 58.01 92.46 60.98 89.93 63.95C88.87 65.19 88.23 66.74 88.1 68.37C87.79 72.26 87.48 76.15 87.17 80.04C86.87 83.84 83.84 86.87 80.04 87.17C76.15 87.48 72.26 87.79 68.37 88.1C66.74 88.23 65.19 88.87 63.95 89.93C60.98 92.46 58.01 94.99 55.04 97.52C52.14 100 47.86 100 44.96 97.52C41.99 94.99 39.02 92.46 36.05 89.93C34.81 88.87 33.26 88.23 31.63 88.1C27.74 87.79 23.85 87.48 19.96 87.17C16.16 86.87 13.13 83.84 12.83 80.04C12.52 76.15 12.21 72.26 11.9 68.37C11.77 66.74 11.13 65.19 10.07 63.95C7.54 60.98 5.01 58.01 2.48 55.04C0 52.14 0 47.86 2.48 44.96C5.01 41.99 7.54 38.02 10.07 36.05C11.13 34.81 11.77 33.26 11.9 31.63C12.21 27.74 12.52 23.85 12.83 19.96C13.13 16.16 16.16 13.13 19.96 12.83C23.85 12.52 27.74 12.21 31.63 11.9C33.26 11.77 34.81 11.13 36.05 10.07C39.02 7.54 41.99 5.01 44.96 2.48C47.86 0 52.14 0 55.04 2.48C58.01 5.01 60.98 7.54 63.95 10.07C65.19 11.13 66.74 11.77 68.37 11.9C72.26 12.21 76.15 12.52 80.04 12.83C83.84 13.13 86.87 16.16 87.17 19.96C87.48 23.85 88.1 31.63 88.23 33.26C88.87 36.05 92.46 38.02 94.99 41.99 97.52 44.96Z" />
                          </svg>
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
                    </div>

                    <label className="miru-switch" aria-label="Night mode">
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

                  <div className={`night-mode-extension${settings.nightMode ? " is-open" : ""}`} aria-hidden={!settings.nightMode}>
                      <div className="night-mode-extension-inner">
                        <div className="range-setting">
                          <div>
                            <span>Image dimming</span>
                            <strong>{Math.round(dimValue)}%</strong>
                          </div>

                          <WavySlider
                            value={dimValue}
                            min={10}
                            max={85}
                            step="any"
                            ariaLabel="Image dimming"
                            onChangeStart={() => setIsDraggingDim(true)}
                            onChange={updateDimWhileDragging}
                            onChangeEnd={value => finishDimDrag(value)}
                          />

                          <div className="range-labels">
                            <span>Subtle</span>
                            <span>Very dark</span>
                          </div>
                        </div>
                      </div>
                    </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Gallery</h2>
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
