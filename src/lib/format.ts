/** Dutch display formats. */
import { weekdayOf } from './tz';

const DAY_SHORT = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const MONTHS = [
  'januari', 'februari', 'maart', 'april', 'mei', 'juni',
  'juli', 'augustus', 'september', 'oktober', 'november', 'december',
];
const DAY_LONG = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];

/** "2026-11-16" → "16-11-2026" */
export function formatDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d}-${m}-${y}`;
}

/** "2026-11-16" → "ma 16-11-2026" */
export function formatDayDate(dateKey: string): string {
  return `${DAY_SHORT[weekdayOf(dateKey)]} ${formatDate(dateKey)}`;
}

/** "2026-11-16" → "ma 16-11" */
export function formatDayShort(dateKey: string): string {
  const [, m, d] = dateKey.split('-');
  return `${DAY_SHORT[weekdayOf(dateKey)]} ${d}-${m}`;
}

export function dayName(dateKey: string): string {
  return DAY_LONG[weekdayOf(dateKey)];
}

/** Hours with a decimal comma: 7.5 → "7,5", 8 → "8". */
export function formatHours(hours: number): string {
  return String(Math.round(hours * 100) / 100).replace('.', ',');
}

/** 320 → "5 u 20 min" */
export function formatMinutes(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} u` : `${h} u ${m} min`;
}

/** "2026-11-16" → "16 november" */
export function formatDayMonth(dateKey: string): string {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** The days of a week: "16 t/m 22 november", "28 december t/m 3 januari". */
export function formatRange(dates: string[]): string {
  const first = dates[0];
  const last = dates[dates.length - 1];
  const start = first.slice(0, 7) === last.slice(0, 7) ? String(Number(first.slice(8))) : formatDayMonth(first);
  return `${start} t/m ${formatDayMonth(last)}`;
}

/** ["ma", "di", "wo"] → "ma, di en wo" */
export function joinWords(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} en ${words[words.length - 1]}`;
}

/** 6.5 → "06:30", for a time field. 24 becomes "23:59", the last time such a field can show. */
export function hourToTime(hour: number): string {
  const minutes = Math.min(24 * 60 - 1, Math.max(0, Math.round(hour * 60)));
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** "06:30" → 6.5, or null when nothing (valid) was filled in. */
export function timeToHour(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return null;
  return time.startsWith('23:59') ? 24 : Number(match[1]) + Number(match[2]) / 60;
}
