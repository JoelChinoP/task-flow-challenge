import { expect, it } from 'vitest';
import { describeDueDate, formatDuration } from '../src/lib/format';

it.each([
  [0, 'Menos de 1 s'],
  [45, '45 s'],
  [59.6, '1 min'],
  [900, '15 min'],
  [5400, '1 h 30 min'],
  [3605, '1 h'],
  [180_000, '2 d 2 h'],
])('formats %d seconds as "%s"', (seconds, expected) => {
  expect(formatDuration(seconds)).toBe(expected);
});

it.each([
  ['2026-12-28', 'Venció el 28 dic 2026', true],
  ['2026-12-29', 'Vence hoy', false],
  ['2027-01-31', 'Vence el 31 ene 2027', false],
])('describes the due date %s as "%s"', (dueDate, text, overdue) => {
  const lateEvening = new Date(2026, 11, 29, 23, 30);
  expect(describeDueDate(dueDate, lateEvening)).toEqual({ text, overdue });
});
