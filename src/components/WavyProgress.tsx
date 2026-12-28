import { useId } from "react";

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

/**
 * Shared Material-inspired wavy indicator.
 * Wave motion is a compositor-friendly SVG transform; React only updates when
 * the actual value changes, never on animation frames.
 */
function WavyRail({ value, className = "", status = "active", interactive = false }: WavyProgressProps & { interactive?: boolean }) {
  const clipId = `miru-wavy-${useId().replace(/:/g, "")}`;
  const progress = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const marker = 1000 * progress / 100;
  const clipWidth = Math.max(0, marker - 7);
  return (
    <div className={`miru-wavy-rail ${interactive ? "is-interactive" : "is-progress"} ${status} ${className}`.trim()}>
      <svg className="miru-wavy-svg" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={clipWidth} height="40" />
          </clipPath>
        </defs>
        <path className="miru-wavy-inactive" d={`M${Math.min(990, marker + 8)} 20 H989`} />
        <g className="miru-wavy-active-clip" clipPath={`url(#${clipId})`}>
          <g className="miru-wavy-motion">
            <path className="miru-wavy-active" d={`M-72 20 ${Array.from({ length: 16 }, (_, i) => {
              const x = i * 72 - 72;
              return `C${x + 12} 13 ${x + 24} 13 ${x + 36} 20 C${x + 48} 27 ${x + 60} 27 ${x + 72} 20`;
            }).join(" ")}`} />
          </g>
        </g>
        <path className="miru-wavy-marker" d="M0 5 V35" transform={`translate(${marker} 0)`} />
        <circle className="miru-wavy-terminal" cx="995" cy="20" r="4.5" />
      </svg>
    </div>
  );
}

export function WavyProgress({ value, className, status = "active", ariaLabel = "Progress" }: WavyProgressProps) {
  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.max(0, Math.min(100, value)))}
    >
      <WavyRail value={value} className={className} status={status} />
    </div>
  );
}

export function WavySlider({ value, min, max, step = 1, ariaLabel, className, disabled, onChange, onChangeStart, onChangeEnd }: WavySliderProps) {
  const progress = max > min ? ((value - min) / (max - min)) * 100 : 0;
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
        onPointerDown={onChangeStart}
        onChange={event => onChange(Number(event.currentTarget.value))}
        onPointerUp={event => onChangeEnd?.(Number(event.currentTarget.value))}
        onPointerCancel={event => onChangeEnd?.(Number(event.currentTarget.value))}
        onKeyUp={event => {
          if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
            onChangeEnd?.(Number(event.currentTarget.value));
          }
        }}
        onBlur={event => onChangeEnd?.(Number(event.currentTarget.value))}
      />
    </div>
  );
}
