import {
  isRealCalendarDate,
  parseIsoDateParts,
  type IsoDateParts,
} from '@shared/books';

export { parseIsoDateParts, type IsoDateParts };

export const PT_BR_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export const PT_BR_WEEKDAYS = [
  { short: 'D', full: 'Domingo' },
  { short: 'S', full: 'Segunda-feira' },
  { short: 'T', full: 'Terça-feira' },
  { short: 'Q', full: 'Quarta-feira' },
  { short: 'Q', full: 'Quinta-feira' },
  { short: 'S', full: 'Sexta-feira' },
  { short: 'S', full: 'Sábado' },
] as const;

export interface CalendarDayCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

export function toIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDateToBr(iso: string | null | undefined): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return '';
  const d = String(parts.day).padStart(2, '0');
  const m = String(parts.month).padStart(2, '0');
  const y = String(parts.year).padStart(4, '0');
  return `${d}/${m}/${y}`;
}

export function formatIsoDateLongPtBr(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const monthLabel = PT_BR_MONTHS[parts.month - 1];
  if (!monthLabel) return iso;
  const monthName = monthLabel.toLocaleLowerCase('pt-BR');
  return `${parts.day} de ${monthName} de ${parts.year}`;
}

export function parseBrDateToIso(br: string): string | null {
  const trimmed = br.trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (!isRealCalendarDate(year, month, day)) return null;
  return toIsoDate(year, month, day);
}

export function maskBrDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function addDaysIso(iso: string, deltaDays: number): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function shiftMonthClampedIso(iso: string, deltaMonths: number): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const target = new Date(Date.UTC(parts.year, parts.month - 1 + deltaMonths, 1));
  const year = target.getUTCFullYear();
  const month = target.getUTCMonth() + 1;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return toIsoDate(year, month, Math.min(parts.day, maxDay));
}

export function getWeekBoundaryIso(iso: string, edge: 'start' | 'end'): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  return addDaysIso(iso, edge === 'start' ? -weekday : 6 - weekday);
}

/** Constrói a grade de 42 dias para um mês 1..12 (1 = Janeiro, 12 = Dezembro). */
export function buildCalendarMonthGrid(year: number, month: number): CalendarDayCell[] {
  const monthIndex = month - 1;
  const firstDayOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstDayOfMonth.getUTCDay(); // 0 = Sunday
  const gridStart = new Date(Date.UTC(year, monthIndex, 1 - startWeekday));

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      Date.UTC(gridStart.getUTCFullYear(), gridStart.getUTCMonth(), gridStart.getUTCDate() + i),
    );
    const cellYear = cellDate.getUTCFullYear();
    const cellMonth = cellDate.getUTCMonth() + 1;
    const cellDay = cellDate.getUTCDate();
    cells.push({
      iso: toIsoDate(cellYear, cellMonth, cellDay),
      day: cellDay,
      inCurrentMonth: cellYear === year && cellMonth === month,
    });
  }
  return cells;
}
