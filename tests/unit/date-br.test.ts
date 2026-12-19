import { describe, expect, it } from 'vitest';
import {
  buildCalendarMonthGrid,
  formatIsoDateLongPtBr,
  formatIsoDateToBr,
  maskBrDateInput,
  parseBrDateToIso,
  parseIsoDateParts,
} from '@client/lib/date-br';

describe('date-br helpers', () => {
  it('converte ISO YYYY-MM-DD para formato BR DD/MM/AAAA e rejeita datas inválidas', () => {
    expect(formatIsoDateToBr('2026-01-10')).toBe('10/01/2026');
    expect(formatIsoDateToBr('2024-02-29')).toBe('29/02/2024');
    expect(formatIsoDateToBr('2026-02-29')).toBe('');
    expect(formatIsoDateToBr(null)).toBe('');
    expect(formatIsoDateToBr('')).toBe('');
  });

  it('converte DD/MM/AAAA para ISO YYYY-MM-DD validando calendário real', () => {
    expect(parseBrDateToIso('10/01/2026')).toBe('2026-01-10');
    expect(parseBrDateToIso('29/02/2024')).toBe('2024-02-29');
    expect(parseBrDateToIso('29/02/2026')).toBeNull();
    expect(parseBrDateToIso('31/04/2026')).toBeNull();
    expect(parseBrDateToIso('10/01/26')).toBeNull();
    expect(parseBrDateToIso('')).toBeNull();
  });

  it('aplica máscara progressiva DD/MM/AAAA durante digitação', () => {
    expect(maskBrDateInput('')).toBe('');
    expect(maskBrDateInput('1')).toBe('1');
    expect(maskBrDateInput('10')).toBe('10');
    expect(maskBrDateInput('100')).toBe('10/0');
    expect(maskBrDateInput('1001')).toBe('10/01');
    expect(maskBrDateInput('10012026')).toBe('10/01/2026');
    expect(maskBrDateInput('10/01/2026999')).toBe('10/01/2026');
    expect(maskBrDateInput('ab10cd01ef2026')).toBe('10/01/2026');
  });

  it('formata data por extenso em pt-BR para acessibilidade', () => {
    expect(formatIsoDateLongPtBr('2026-01-10')).toBe('10 de janeiro de 2026');
    expect(formatIsoDateLongPtBr('2026-03-05')).toBe('5 de março de 2026');
  });

  it('gera grade de 42 células iniciando no domingo com dias do mês anterior/seguinte', () => {
    // Janeiro de 2026 começa na quinta-feira (index 4), então 4 dias de dezembro/2025 precedem
    const grid = buildCalendarMonthGrid(2026, 1);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toEqual({ iso: '2025-12-28', day: 28, inCurrentMonth: false });
    expect(grid[4]).toEqual({ iso: '2026-01-01', day: 1, inCurrentMonth: true });
    expect(grid[34]).toEqual({ iso: '2026-01-31', day: 31, inCurrentMonth: true });
    expect(grid[35]).toEqual({ iso: '2026-02-01', day: 1, inCurrentMonth: false });
    expect(parseIsoDateParts('2026-01-10')).toEqual({ year: 2026, month: 1, day: 10 });
  });
});
