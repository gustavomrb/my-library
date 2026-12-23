import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface PrototypeVariantOption {
  key: string;
  name: string;
}

interface PrototypeSwitcherProps {
  variants: readonly PrototypeVariantOption[];
  current: string;
  paramName?: string;
}

/**
 * Floating bottom-center switcher for throwaway UI prototypes.
 * Hidden in production builds. Supports left/right arrow keys when no text input is focused.
 */
export function PrototypeSwitcher({
  variants,
  current,
  paramName = 'variant',
}: PrototypeSwitcherProps) {
  const [searchParams, setSearchParams] = useSearchParams();

  const currentIndex = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  );
  const activeVariant = variants[currentIndex] ?? variants[0];

  function goToIndex(nextIndex: number) {
    if (variants.length === 0) return;
    const wrapped = ((nextIndex % variants.length) + variants.length) % variants.length;
    const nextOption = variants[wrapped];
    if (!nextOption) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set(paramName, nextOption.key);
    setSearchParams(nextParams, { replace: true });
  }

  useEffect(() => {
    if (!import.meta.env.DEV) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToIndex(currentIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToIndex(currentIndex + 1);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (!import.meta.env.DEV || !activeVariant) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Seletor de variantes do protótipo"
      className="fixed left-1/2 -translate-x-1/2 z-50 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 pointer-events-auto"
    >
      <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--surface)] px-2 py-1.5 shadow-[var(--shadow-modal)] border border-white/10">
        <button
          type="button"
          onClick={() => goToIndex(currentIndex - 1)}
          aria-label="Variante anterior (seta esquerda)"
          className="w-8 h-8 rounded-full grid place-items-center text-[var(--surface)]/80 hover:text-[var(--surface)] hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ChevronLeft aria-hidden="true" className="w-4 h-4" />
        </button>

        <div className="px-2 text-center select-none">
          <span className="text-[11px] uppercase tracking-wider text-[var(--surface)]/65 font-semibold block leading-none">
            Protótipo · ← →
          </span>
          <span className="text-[13px] font-display font-bold whitespace-nowrap leading-tight">
            {activeVariant.key} ({activeVariant.name})
          </span>
        </div>

        <button
          type="button"
          onClick={() => goToIndex(currentIndex + 1)}
          aria-label="Próxima variante (seta direita)"
          className="w-8 h-8 rounded-full grid place-items-center text-[var(--surface)]/80 hover:text-[var(--surface)] hover:bg-white/10 transition-colors cursor-pointer"
        >
          <ChevronRight aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
