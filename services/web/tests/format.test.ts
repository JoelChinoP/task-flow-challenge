import { expect, it } from 'vitest';
import { describeDueDate, formatDuration, fromLocalInput, toLocalInput } from '../src/lib/format';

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
  [new Date(2026, 11, 28, 9, 5), 'Venció el 28 dic 2026, 9:05', true],
  [new Date(2026, 11, 29, 17, 29), 'Venció hoy, 17:29', true],
  [new Date(2026, 11, 29, 23, 0), 'Vence hoy, 23:00', false],
  [new Date(2027, 0, 31, 17, 30), 'Vence el 31 ene 2027, 17:30', false],
])('describes the due date %s as "%s"', (due, text, overdue) => {
  const now = new Date(2026, 11, 29, 17, 30);
  expect(describeDueDate(due.toISOString(), now)).toEqual({ text, overdue });
});

it('converts between the local field and the instant that travels', () => {
  expect(fromLocalInput('2027-01-31T17:30')).toBe('2027-01-31T22:30:00.000Z');
  expect(toLocalInput('2027-01-31T22:30:00.000Z')).toBe('2027-01-31T17:30');
  expect(fromLocalInput('')).toBeNull();
});
