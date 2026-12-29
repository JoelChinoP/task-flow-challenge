import { expect, it } from 'vitest';
import { formatDuration } from '../src/lib/format';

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
