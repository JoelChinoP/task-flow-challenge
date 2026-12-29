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

const longDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium' });
const time = new Intl.DateTimeFormat('es', { timeStyle: 'short' });

/** Due dates are instants: they are written and read in the time zone of this device. */
export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function describeDueDate(dueAt: string, now: Date) {
  const due = new Date(dueAt);
  const overdue = due < now;
  const isToday = due.toDateString() === now.toDateString();
  const day = isToday ? 'hoy' : `el ${longDate.format(due)}`;
  return { text: `${overdue ? 'Venció' : 'Vence'} ${day}, ${time.format(due)}`, overdue };
}

/** Value for a datetime-local field. Swedish writes dates almost like ISO 8601. */
export const toLocalInput = (iso: string) =>
  new Date(iso).toLocaleString('sv').slice(0, 16).replace(' ', 'T');

/** A date without zone is read as local time. */
export const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);
