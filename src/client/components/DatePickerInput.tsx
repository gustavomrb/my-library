import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { getLocalTodayIsoDate } from '@shared/books';
import {
  PT_BR_MONTHS,
  PT_BR_WEEKDAYS,
  addDaysIso,
  buildCalendarMonthGrid,
  formatIsoDateLongPtBr,
  formatIsoDateToBr,
  getWeekBoundaryIso,
  maskBrDateInput,
  parseBrDateToIso,
  parseIsoDateParts,
  shiftMonthClampedIso,
  toIsoDate,
} from '../lib/date-br';

export interface DatePickerInputProps {
  id: string;
  value: string | null;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  calendarAriaLabel?: string;
  openCalendarAriaLabel?: string;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
}

const POPOVER_WIDTH = 340;
const POPOVER_ESTIMATED_HEIGHT = 432;
const VIEWPORT_MARGIN = 12;

export function DatePickerInput({
  id,
  value,
  onChange,
  disabled = false,
  placeholder = 'dd/mm/aaaa',
  calendarAriaLabel = 'Calendário',
  openCalendarAriaLabel = 'Abrir calendário',
}: DatePickerInputProps) {
  const todayIso = getLocalTodayIsoDate();
  const todayParts = parseIsoDateParts(todayIso)!;

  const [text, setText] = useState<string>(() => formatIsoDateToBr(value));
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);

  const initialParts = parseIsoDateParts(value) ?? todayParts;
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month); // 1..12
  const [activeDateIso, setActiveDateIso] = useState<string>(() => value ?? todayIso);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const pendingDayFocusRef = useRef<string | null>(null);
  const didFocusOnOpenRef = useRef(false);
  const prevDisabledRef = useRef(disabled);
  const lastSelectRef = useRef<{ target: HTMLElement | null; at: number } | null>(null);
  const pendingRestoreAfterEnableRef = useRef<HTMLElement | null>(null);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const errorId = `${id}-error`;

  // Mantém o texto sincronizado quando `value` muda externamente (ex.: limpar, hoje, troca de Estado de leitura)
  useEffect(() => {
    setText(formatIsoDateToBr(value));
    setInvalid(false);
    const parts = parseIsoDateParts(value);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
  }, [value]);

  const updatePopoverPosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
    const popoverHeight = popoverRef.current?.offsetHeight || POPOVER_ESTIMATED_HEIGHT;

    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const placeAbove = spaceBelow < popoverHeight && spaceAbove > spaceBelow;

    const rawTop = placeAbove ? rect.top - popoverHeight - 6 : rect.bottom + 6;
    const top = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rawTop, window.innerHeight - popoverHeight - VIEWPORT_MARGIN),
    );
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - width - VIEWPORT_MARGIN),
    );

    setCoords((prev) =>
      prev && prev.top === top && prev.left === left && prev.width === width
        ? prev
        : { top, left, width },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition, viewYear, viewMonth]);

  const restoreFocusToOpener = useCallback(() => {
    const target = openerRef.current ?? inputRef.current;
    if (target && target.isConnected) {
      target.focus({ preventScroll: true });
    }
  }, []);

  const closeCalendar = useCallback(
    (restoreFocus: boolean) => {
      if (restoreFocus) {
        restoreFocusToOpener();
      }
      setOpen(false);
    },
    [restoreFocusToOpener],
  );

  useEffect(() => {
    if (!open) {
      didFocusOnOpenRef.current = false;
      pendingDayFocusRef.current = null;
      return;
    }
    if (!coords) return;

    const popoverEl = popoverRef.current;
    if (!popoverEl) return;

    if (!didFocusOnOpenRef.current) {
      didFocusOnOpenRef.current = true;
      const targetButton = popoverEl.querySelector<HTMLButtonElement>(
        `[data-date="${activeDateIso}"]`,
      );
      if (targetButton) {
        targetButton.focus({ preventScroll: true });
      } else {
        popoverEl.querySelector<HTMLButtonElement>('[data-date]')?.focus({ preventScroll: true });
      }
      return;
    }

    if (pendingDayFocusRef.current) {
      const targetIso = pendingDayFocusRef.current;
      const targetButton = popoverEl.querySelector<HTMLButtonElement>(
        `[data-date="${targetIso}"]`,
      );
      if (targetButton) {
        pendingDayFocusRef.current = null;
        targetButton.focus({ preventScroll: true });
      }
    }
  }, [activeDateIso, coords, open, viewMonth, viewYear]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      closeCalendar(false);
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeCalendar(true);
        return;
      }

      if (event.key === 'Tab' && popoverRef.current) {
        const focusables = Array.from(
          popoverRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;

        const activeEl = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
          if (!activeEl || activeEl === first || !popoverRef.current.contains(activeEl)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!activeEl || activeEl === last || !popoverRef.current.contains(activeEl)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    let rafId: number | null = null;

    function handleReposition() {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updatePopoverPosition();
      });
    }

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, { capture: true });
    };
  }, [closeCalendar, open, updatePopoverPosition]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    const wasDisabled = prevDisabledRef.current;
    prevDisabledRef.current = disabled;

    if (!wasDisabled && disabled) {
      const last = lastSelectRef.current;
      if (last && Date.now() - last.at < 1000) {
        pendingRestoreAfterEnableRef.current = last.target;
        lastSelectRef.current = null;
      }
      return;
    }

    if (wasDisabled && !disabled && pendingRestoreAfterEnableRef.current) {
      const target = pendingRestoreAfterEnableRef.current;
      pendingRestoreAfterEnableRef.current = null;
      const active = document.activeElement;
      if (
        target.isConnected &&
        (active === null || active === document.body || active === document.documentElement)
      ) {
        target.focus({ preventScroll: true });
      }
    }
  }, [disabled]);

  const cells = useMemo(() => buildCalendarMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const weekRows = useMemo(() => {
    const rows: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

  const tabbableDayIso = useMemo(() => {
    if (cells.some((cell) => cell.iso === activeDateIso && cell.inCurrentMonth)) {
      return activeDateIso;
    }
    if (cells.some((cell) => cell.iso === value && cell.inCurrentMonth)) {
      return value!;
    }
    if (cells.some((cell) => cell.iso === todayIso && cell.inCurrentMonth)) {
      return todayIso;
    }
    return toIsoDate(viewYear, viewMonth, 1);
  }, [activeDateIso, cells, todayIso, value, viewMonth, viewYear]);

  const yearOptions = useMemo(() => {
    const minYear = Math.min(1900, viewYear);
    const maxYear = Math.max(todayParts.year + 10, viewYear);
    const list: number[] = [];
    for (let y = maxYear; y >= minYear; y--) {
      list.push(y);
    }
    return list;
  }, [todayParts.year, viewYear]);

  function openCalendar(opener: HTMLElement | null) {
    if (disabled) return;
    openerRef.current = opener;
    const targetIso = value ?? todayIso;
    const parts = parseIsoDateParts(targetIso) ?? todayParts;
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setActiveDateIso(targetIso);
    setOpen(true);
  }

  function toggleCalendar() {
    if (open) {
      closeCalendar(true);
    } else {
      openCalendar(triggerButtonRef.current);
    }
  }

  function handleInputChange(raw: string) {
    const masked = maskBrDateInput(raw);
    setText(masked);

    if (masked === '') {
      setInvalid(false);
      if (value !== null) {
        onChange(null);
      }
      return;
    }

    if (masked.length === 10) {
      const iso = parseBrDateToIso(masked);
      if (iso) {
        setInvalid(false);
        const parts = parseIsoDateParts(iso);
        if (parts) {
          setViewYear(parts.year);
          setViewMonth(parts.month);
        }
        if (iso !== value) {
          onChange(iso);
        }
      } else {
        setInvalid(true);
      }
      return;
    }

    setInvalid(false);
  }

  function handleInputBlur() {
    const trimmed = text.trim();
    if (trimmed === '') {
      setInvalid(false);
      if (value !== null) {
        onChange(null);
      }
      return;
    }

    const iso = parseBrDateToIso(trimmed);
    if (iso) {
      setInvalid(false);
      if (iso !== value) {
        onChange(iso);
      }
      return;
    }

    // Reverte para o último valor válido caso a digitação esteja incompleta ou inválida
    setText(formatIsoDateToBr(value));
    setInvalid(false);
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      openCalendar(inputRef.current);
    }
  }

  function moveActiveDate(nextIso: string) {
    const parts = parseIsoDateParts(nextIso);
    if (!parts) return;
    pendingDayFocusRef.current = nextIso;
    setActiveDateIso(nextIso);
    if (parts.year !== viewYear) setViewYear(parts.year);
    if (parts.month !== viewMonth) setViewMonth(parts.month);
  }

  function handleGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const focused = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-date]');
    const baseIso = focused?.dataset.date ?? tabbableDayIso;
    let nextIso: string | null = null;

    switch (event.key) {
      case 'ArrowLeft':
        nextIso = addDaysIso(baseIso, -1);
        break;
      case 'ArrowRight':
        nextIso = addDaysIso(baseIso, 1);
        break;
      case 'ArrowUp':
        nextIso = addDaysIso(baseIso, -7);
        break;
      case 'ArrowDown':
        nextIso = addDaysIso(baseIso, 7);
        break;
      case 'Home':
        nextIso = getWeekBoundaryIso(baseIso, 'start');
        break;
      case 'End':
        nextIso = getWeekBoundaryIso(baseIso, 'end');
        break;
      case 'PageUp':
        nextIso = shiftMonthClampedIso(baseIso, event.shiftKey ? -12 : -1);
        break;
      case 'PageDown':
        nextIso = shiftMonthClampedIso(baseIso, event.shiftKey ? 12 : 1);
        break;
      default:
        return;
    }

    event.preventDefault();
    moveActiveDate(nextIso);
  }

  function goToPreviousMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goToNextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleSelectIso(iso: string) {
    setText(formatIsoDateToBr(iso));
    setInvalid(false);
    const parts = parseIsoDateParts(iso);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
    setActiveDateIso(iso);
    lastSelectRef.current = {
      target: openerRef.current ?? inputRef.current,
      at: Date.now(),
    };
    closeCalendar(true);
    if (iso !== value) {
      onChange(iso);
    }
  }

  function handleSelectToday() {
    handleSelectIso(getLocalTodayIsoDate());
  }

  function handleClearFromCalendar() {
    setText('');
    setInvalid(false);
    lastSelectRef.current = {
      target: openerRef.current ?? inputRef.current,
      at: Date.now(),
    };
    closeCalendar(true);
    if (value !== null) {
      onChange(null);
    }
  }

  const popover =
    open && coords
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-modal="false"
            aria-label={calendarAriaLabel}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
            }}
            className="z-[80] soft-card rounded-[20px] p-2.5 md:p-3.5 shadow-[var(--shadow-popover)] border border-[var(--border-strong)] select-none"
          >
            {/* Cabeçalho de mês/ano */}
            <div className="flex items-center justify-between gap-1.5 mb-2.5 md:mb-3">
              <button
                type="button"
                aria-label="Mês anterior"
                onClick={goToPreviousMonth}
                className="w-11 h-11 md:w-8 md:h-8 rounded-xl bg-[var(--bg)] text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors cursor-pointer shrink-0"
              >
                <ChevronLeft aria-hidden="true" className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5 min-w-0">
                <select
                  aria-label="Mês"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="h-11 md:h-8 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-[13px] font-display font-semibold text-[var(--ink)] outline-2 outline-transparent focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30 cursor-pointer"
                >
                  {PT_BR_MONTHS.map((monthName, idx) => (
                    <option key={monthName} value={idx + 1}>
                      {monthName}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Ano"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="h-11 md:h-8 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2 text-[13px] font-display font-semibold text-[var(--ink)] outline-2 outline-transparent focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30 cursor-pointer"
                >
                  {yearOptions.map((yearOption) => (
                    <option key={yearOption} value={yearOption}>
                      {yearOption}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                aria-label="Próximo mês"
                onClick={goToNextMonth}
                className="w-11 h-11 md:w-8 md:h-8 rounded-xl bg-[var(--bg)] text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors cursor-pointer shrink-0"
              >
                <ChevronRight aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>

            {/* Grade de calendário WAI-ARIA */}
            <div
              role="grid"
              aria-label={`${PT_BR_MONTHS[viewMonth - 1] ?? ''} de ${viewYear}`}
              onKeyDown={handleGridKeyDown}
            >
              {/* Dias da semana (Domingo a Sábado) */}
              <div role="row" className="grid grid-cols-7 gap-0.5 md:gap-1 mb-1">
                {PT_BR_WEEKDAYS.map((weekday, idx) => (
                  <div
                    key={`${weekday.full}-${idx}`}
                    role="columnheader"
                    title={weekday.full}
                    aria-label={weekday.full}
                    className="h-7 grid place-items-center text-[12px] font-semibold text-[var(--muted)]"
                  >
                    {weekday.short}
                  </div>
                ))}
              </div>

              {/* Semanas */}
              <div className="space-y-0.5 md:space-y-1">
                {weekRows.map((row, rowIndex) => (
                  <div key={rowIndex} role="row" className="grid grid-cols-7 gap-0.5 md:gap-1">
                    {row.map((cell) => {
                      const isSelected = value === cell.iso;
                      const isToday = todayIso === cell.iso;
                      const isTabbable = cell.iso === tabbableDayIso;
                      return (
                        <div key={cell.iso} role="gridcell" aria-selected={isSelected}>
                          <button
                            type="button"
                            data-date={cell.iso}
                            tabIndex={isTabbable ? 0 : -1}
                            aria-label={formatIsoDateLongPtBr(cell.iso)}
                            aria-pressed={isSelected}
                            aria-current={isToday ? 'date' : undefined}
                            onFocus={() => setActiveDateIso(cell.iso)}
                            onClick={() => handleSelectIso(cell.iso)}
                            className={[
                              'w-full h-11 md:h-8 rounded-xl text-[13px] transition-colors cursor-pointer grid place-items-center',
                              isSelected
                                ? 'bg-[var(--accent)] text-[var(--surface)] font-semibold shadow-[var(--shadow-sm)]'
                                : isToday
                                  ? 'bg-[var(--accent-tint)] text-[var(--accent-dark)] font-semibold border border-[var(--accent)]/35 hover:bg-[var(--soft-hover)]'
                                  : cell.inCurrentMonth
                                    ? 'text-[var(--ink)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] font-medium'
                                    : 'text-[var(--muted-soft)] hover:bg-[var(--bg)] hover:text-[var(--ink-2)]',
                            ].join(' ')}
                          >
                            {cell.day}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Rodapé rápido */}
            <div className="flex items-center justify-between gap-2 mt-2.5 md:mt-3 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={handleSelectToday}
                className="min-h-[44px] md:min-h-[32px] inline-flex items-center px-3 rounded-lg text-[12px] font-semibold text-[var(--accent-dark)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
              >
                Hoje
              </button>
              {value !== null && (
                <button
                  type="button"
                  onClick={handleClearFromCalendar}
                  className="min-h-[44px] md:min-h-[32px] inline-flex items-center px-3 rounded-lg text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          disabled={disabled}
          value={text}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={handleInputBlur}
          onKeyDown={handleInputKeyDown}
          className={[
            'soft-input !pr-12 md:!pr-11 tabular-nums',
            invalid ? '!border-[var(--danger)]' : '',
          ].join(' ')}
        />
        <button
          ref={triggerButtonRef}
          type="button"
          disabled={disabled}
          aria-label={openCalendarAriaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={toggleCalendar}
          className="absolute right-0.5 md:right-1.5 w-11 h-11 md:w-8 md:h-8 rounded-lg text-[var(--muted)] hover:text-[var(--accent-dark)] hover:bg-[var(--soft)] disabled:opacity-40 disabled:cursor-not-allowed grid place-items-center transition-colors cursor-pointer"
        >
          <Calendar aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
      {invalid && (
        <p id={errorId} role="alert" className="mt-1 text-[12px] font-medium text-[var(--danger)]">
          Data inválida. Use o formato dd/mm/aaaa.
        </p>
      )}
      {popover}
    </div>
  );
}
