import { useEffect, useState } from "react";
import type { Settings } from "../types/settings";
import { SettingRow } from "../components/SettingRow";
import { imageReferrerPolicy } from "../lib/media";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; wallpaperLayers: {a:string;b:string}; activeWallpaperLayer: "a"|"b"; };

export function AppearanceSettings({ settings, updateSettings, wallpaperLayers, activeWallpaperLayer }: Props) {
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
                        <strong>{Math.round(dimValue)}%</strong>
                      </div>

                      <div
                        className={`android-wavy-slider${isDraggingDim ? " is-dragging" : ""}`}
                        style={{ "--slider-progress": `${((dimValue - 10) / 75) * 100}%`, "--slider-position": `${((dimValue - 10) / 75) * 100}%` } as React.CSSProperties}
                      >
                        <div className="android-wavy-track" aria-hidden="true">
                          <span className="android-wavy-fill" />
                        </div>
                        <span className="android-wavy-terminal" aria-hidden="true" />
                        <span className="android-wavy-thumb" aria-hidden="true" />
                        <input
                          type="range"
                          min="10"
                          max="85"
                          step="any"
                          value={dimValue}
                          aria-label="Image dimming"
                          onPointerDown={() => setIsDraggingDim(true)}
                          onChange={event => updateDimWhileDragging(Number(event.target.value))}
                          onPointerUp={event => finishDimDrag(Number(event.currentTarget.value))}
                          onPointerCancel={event => finishDimDrag(Number(event.currentTarget.value))}
                          onKeyUp={event => {
                            if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
                              finishDimDrag(Number(event.currentTarget.value));
                            }
                          }}
                          onBlur={() => {
                            if (isDraggingDim) finishDimDrag();
                          }}
                        />
                      </div>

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
