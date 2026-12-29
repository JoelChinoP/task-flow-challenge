const UNITS = [
  ['d', 86_400],
  ['h', 3_600],
  ['min', 60],
  ['s', 1],
] as const;

/** Keeps the two largest consecutive units: 5400 → "1 h 30 min". */
export function formatDuration(seconds: number): string {
  let rest = Math.round(seconds);
  if (rest < 1) return 'Menos de 1 s';

  const first = UNITS.findIndex(([, size]) => rest >= size);
  const parts: string[] = [];
  for (const [unit, size] of UNITS.slice(first, first + 2)) {
    const amount = Math.floor(rest / size);
    rest %= size;
    if (amount > 0) parts.push(`${amount} ${unit}`);
  }
  return parts.join(' ');
}

const shortDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
const preciseDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'medium' });

export const formatDate = (iso: string) => shortDate.format(new Date(iso));
export const formatPreciseDate = (iso: string) => preciseDate.format(new Date(iso));

// A due date is a day without time zone; parsed as UTC, it has to be shown in UTC.
const day = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' });

/** What is left until a due date, compared with the current day on this device. */
export function describeDueDate(dueDate: string, now = new Date()) {
  // Swedish writes dates as YYYY-MM-DD, so they compare as text.
  const today = now.toLocaleDateString('sv');
  if (dueDate === today) return { text: 'Vence hoy', overdue: false };
  const text = day.format(new Date(dueDate));
  return dueDate < today
    ? { text: `Venció el ${text}`, overdue: true }
    : { text: `Vence el ${text}`, overdue: false };
}
