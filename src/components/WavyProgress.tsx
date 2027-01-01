type WavyProgressProps = {
  value: number;
  className?: string;
  status?: "active" | "complete" | "failed";
  ariaLabel?: string;
};

type WavySliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number | "any";
  onChangeStart?: () => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
};

function clampProgress(value: number) {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}

/**
 * MICL's Material 3 Expressive wavy progress geometry, adapted to use an
 * explicit CSS fraction so it works in WebViews without typed attr() support.
 */
function WavyRail({
  value,
  className = "",
  status = "active",
  interactive = false,
  ariaLabel,
}: WavyProgressProps & { interactive?: boolean }) {
  const progress = clampProgress(value) / 100;
  const style = {
    "--miru-progress-fraction": progress,
    ...(interactive ? { "--miru-slider-value": `${progress * 100}%` } : {}),
  } as React.CSSProperties;

  return (
    <div
      className={`miru-wavy-rail micl-linear-progress ${interactive ? "is-interactive" : "is-progress"} ${status} ${className}`.trim()}
      role={interactive ? undefined : "progressbar"}
      aria-label={interactive ? undefined : ariaLabel}
      aria-valuemin={interactive ? undefined : 0}
      aria-valuemax={interactive ? undefined : 100}
      aria-valuenow={progress * 100}
      style={style}
    >
      <div className="micl-linear-progress__wave" aria-hidden="true" />
      {interactive && <span className="miru-wavy-slider-thumb" aria-hidden="true" />}
    </div>
  );
}

export function WavyProgress({
  value,
  className,
  status = "active",
  ariaLabel = "Progress",
}: WavyProgressProps) {
  return (
    <WavyRail
      value={clampProgress(value)}
      className={className}
      status={status}
      ariaLabel={ariaLabel}
    />
  );
}

export function WavySlider({
  value,
  min,
  max,
  step = 1,
  ariaLabel,
  className,
  disabled,
  onChange,
  onChangeStart,
  onChangeEnd,
}: WavySliderProps) {
  const progress = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const finish = (nextValue: number) => onChangeEnd?.(nextValue);
  const updateSliderVisual = (input: HTMLInputElement) => {
    const range = max - min;
    const fraction = range > 0 ? Math.max(0, Math.min(1, (Number(input.value) - min) / range)) : 0;
    const rail = input.parentElement?.querySelector<HTMLElement>(".miru-wavy-rail");
    // Update the visual directly in the native input event, before React state
    // updates or heavier appearance-preview work can complete.
    rail?.style.setProperty("--miru-slider-value", `${fraction * 100}%`);
    rail?.style.setProperty("--miru-progress-fraction", String(fraction));
  };

  return (
    <div className={`miru-wavy-slider ${className ?? ""}`.trim()}>
      <WavyRail value={progress} interactive />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={ariaLabel}
        disabled={disabled}
        onPointerDown={() => onChangeStart?.()}
        onPointerUp={event => finish(Number(event.currentTarget.value))}
        onPointerCancel={event => finish(Number(event.currentTarget.value))}
        onInput={event => updateSliderVisual(event.currentTarget)}
        onChange={event => onChange(Number(event.currentTarget.value))}
        onKeyUp={event => {
          if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
            finish(Number(event.currentTarget.value));
          }
        }}
        onBlur={event => finish(Number(event.currentTarget.value))}
      />
    </div>
  );
}
