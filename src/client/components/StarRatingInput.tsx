import { useId, useState } from 'react';
import { formatHalfStars } from '@shared/books';

interface StarRatingInputProps {
  value: number | null;
  onChange: (next: number | null) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  showClearButton?: boolean;
  ariaLabel?: string;
}

const STAR_PATH =
  'M12 2.4l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.31 6.16 20.38l1.12-6.5-4.73-4.61 6.53-.95L12 2.4z';

function starLabel(halfStars: number): string {
  const formatted = formatHalfStars(halfStars);
  return halfStars <= 2 ? `${formatted} estrela` : `${formatted} estrelas`;
}

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
  size = 'md',
  showClearButton = true,
  ariaLabel = 'Pontuação em estrelas',
}: StarRatingInputProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const clipBaseId = useId();
  const displayValue = hovered ?? value ?? 0;
  const iconPx = size === 'sm' ? 24 : 28;

  function handleSelect(level: number) {
    if (disabled) return;
    onChange(value === level ? null : level);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        role="group"
        aria-label={ariaLabel}
        onMouseLeave={() => setHovered(null)}
        className="inline-flex items-center gap-1"
      >
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const leftHalf = starIndex * 2 - 1;
          const rightHalf = starIndex * 2;
          const fillState: 'empty' | 'half' | 'full' =
            displayValue >= rightHalf
              ? 'full'
              : displayValue >= leftHalf
                ? 'half'
                : 'empty';
          const clipId = `${clipBaseId}-half-${starIndex}`;

          return (
            <div
              key={starIndex}
              className="relative inline-flex items-center justify-center"
              style={{ width: iconPx, height: iconPx }}
            >
              <svg
                width={iconPx}
                height={iconPx}
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="pointer-events-none"
              >
                {fillState === 'half' && (
                  <defs>
                    <clipPath id={clipId}>
                      <rect x="0" y="0" width="12" height="24" />
                    </clipPath>
                  </defs>
                )}
                <path
                  d={STAR_PATH}
                  fill="var(--soft)"
                  stroke="rgba(192, 79, 109, 0.22)"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                {fillState === 'full' && (
                  <path
                    d={STAR_PATH}
                    fill="var(--star)"
                    stroke="var(--star)"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                )}
                {fillState === 'half' && (
                  <path
                    d={STAR_PATH}
                    fill="var(--star)"
                    stroke="var(--star)"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                    clipPath={`url(#${clipId})`}
                  />
                )}
              </svg>

              <button
                type="button"
                disabled={disabled}
                aria-label={starLabel(leftHalf)}
                aria-pressed={value === leftHalf}
                onMouseEnter={() => !disabled && setHovered(leftHalf)}
                onFocus={() => !disabled && setHovered(leftHalf)}
                onBlur={() => setHovered(null)}
                onClick={() => handleSelect(leftHalf)}
                className="absolute inset-y-0 left-0 w-1/2 cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-l"
              />
              <button
                type="button"
                disabled={disabled}
                aria-label={starLabel(rightHalf)}
                aria-pressed={value === rightHalf}
                onMouseEnter={() => !disabled && setHovered(rightHalf)}
                onFocus={() => !disabled && setHovered(rightHalf)}
                onBlur={() => setHovered(null)}
                onClick={() => handleSelect(rightHalf)}
                className="absolute inset-y-0 right-0 w-1/2 cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-r"
              />
            </div>
          );
        })}
      </div>

      {value !== null ? (
        <div className="flex items-center gap-2.5">
          <span className="text-[13px] font-bold text-[var(--accent-dark)] tabular-nums">
            {formatHalfStars(value)} / 5,0
          </span>
          {showClearButton && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(null)}
              className="text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] transition-colors cursor-pointer disabled:opacity-50"
            >
              Remover estrelas
            </button>
          )}
        </div>
      ) : (
        <span className="text-[12px] text-[var(--muted)]">Toque nas meias estrelas</span>
      )}
    </div>
  );
}
