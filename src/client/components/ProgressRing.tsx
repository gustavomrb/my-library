import { clamp } from '@shared/books';

interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
}

export function ProgressRing({
  percent,
  size = 56,
  strokeWidth = 4.5,
}: ProgressRingProps) {
  const clamped = clamp(Math.round(percent), 0, 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`Progresso de leitura: ${clamped}%`}
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        focusable="false"
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--soft)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="progress-transition transition-[stroke-dashoffset] duration-200 ease-out"
        />
      </svg>
      <span
        aria-hidden="true"
        className="absolute font-display font-bold text-[var(--ink)] tabular-nums"
        style={{ fontSize: size >= 52 ? '12.5px' : '10.5px' }}
      >
        {clamped}%
      </span>
    </div>
  );
}
