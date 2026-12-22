import { Minus, Plus } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { formatHalfStars } from '@shared/books';

interface StarRatingInputProps {
  value: number | null;
  onChange: (next: number | null) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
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
  ariaLabel = 'Pontuação em estrelas',
}: StarRatingInputProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const clipBaseId = useId();
  const sliderId = useId();
  const displayValue = hovered ?? value ?? 0;
  const iconPx = size === 'sm' ? 30 : 34;

  function handleSelect(level: number) {
    if (disabled) return;
    onChange(value === level ? null : level);
  }

  function handleStep(delta: -1 | 1) {
    if (disabled) return;
    const current = value ?? 0;
    const next = Math.max(0, Math.min(10, current + delta));
    onChange(next === 0 ? null : next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      handleStep(1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      handleStep(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      onChange(null);
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(10);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div
          role="group"
          aria-label={ariaLabel}
          onKeyDown={handleKeyDown}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setHovered(null);
          }}
          className="inline-flex items-center gap-0 sm:gap-0.5"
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
                className="relative inline-flex items-center justify-center w-[56px] sm:w-[48px] h-11 shrink-0"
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
                    fill="var(--surface)"
                    stroke="var(--muted)"
                    strokeWidth="1.4"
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
                  tabIndex={value === leftHalf ? 0 : -1}
                  aria-label={starLabel(leftHalf)}
                  aria-pressed={value === leftHalf}
                  onPointerEnter={(e) => {
                    if (!disabled && e.pointerType === 'mouse') setHovered(leftHalf);
                  }}
                  onFocus={() => !disabled && setHovered(leftHalf)}
                  onBlur={() => setHovered(null)}
                  onClick={() => handleSelect(leftHalf)}
                  className="absolute inset-y-0 left-0 w-1/2 min-w-[28px] sm:min-w-[24px] min-h-[44px] cursor-pointer disabled:cursor-not-allowed active:bg-[var(--accent-tint)]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-l-lg transition-colors"
                />
                <button
                  type="button"
                  disabled={disabled}
                  tabIndex={
                    value === rightHalf || (value === null && starIndex === 1) ? 0 : -1
                  }
                  aria-label={starLabel(rightHalf)}
                  aria-pressed={value === rightHalf}
                  onPointerEnter={(e) => {
                    if (!disabled && e.pointerType === 'mouse') setHovered(rightHalf);
                  }}
                  onFocus={() => !disabled && setHovered(rightHalf)}
                  onBlur={() => setHovered(null)}
                  onClick={() => handleSelect(rightHalf)}
                  className="absolute inset-y-0 right-0 w-1/2 min-w-[28px] sm:min-w-[24px] min-h-[44px] cursor-pointer disabled:cursor-not-allowed active:bg-[var(--accent-tint)]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-r-lg transition-colors"
                />
              </div>
            );
          })}
        </div>

        {value !== null ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-bold text-[var(--accent-dark)] tabular-nums">
              {formatHalfStars(value)} / 5,0
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(null)}
              className="min-h-[44px] md:min-h-[32px] inline-flex items-center px-2.5 rounded-lg text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--accent-tint)] transition-colors cursor-pointer disabled:opacity-50"
            >
              Remover estrelas
            </button>
          </div>
        ) : (
          <span className="hidden sm:inline text-[12px] text-[var(--muted)]">
            Clique nas meias estrelas
          </span>
        )}
      </div>

      {/* Controle amplo para toque no celular (>=44x44pt por ajuste de 0,5 estrela) */}
      <div className="sm:hidden flex items-center gap-2 rounded-2xl bg-[var(--bg)] border border-[var(--border)] px-2.5 py-2">
        <button
          type="button"
          disabled={disabled || value === null || value <= 0}
          aria-label="Diminuir meia estrela"
          onClick={() => handleStep(-1)}
          className="w-11 h-11 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink-2)] grid place-items-center shrink-0 hover:bg-[var(--soft)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Minus aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
        </button>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5 px-1">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <label htmlFor={sliderId} className="font-medium text-[var(--muted)]">
              Ajuste fino (0,5)
            </label>
            <span className="font-semibold text-[var(--ink-2)] tabular-nums">
              {value !== null ? `${formatHalfStars(value)} ★` : 'Sem avaliação'}
            </span>
          </div>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={10}
            step={1}
            disabled={disabled}
            aria-label={`${ariaLabel} em passos de meia estrela`}
            aria-valuetext={
              value !== null ? starLabel(value) : 'Sem avaliação'
            }
            value={value ?? 0}
            onChange={(e) => {
              const next = Number(e.target.value);
              onChange(next <= 0 ? null : next);
            }}
            className="w-full h-6 accent-[var(--accent)] cursor-pointer disabled:opacity-50"
          />
        </div>

        <button
          type="button"
          disabled={disabled || (value ?? 0) >= 10}
          aria-label="Aumentar meia estrela"
          onClick={() => handleStep(1)}
          className="w-11 h-11 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink-2)] grid place-items-center shrink-0 hover:bg-[var(--soft)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
