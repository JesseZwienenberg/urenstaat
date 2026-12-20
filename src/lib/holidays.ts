/**
 * Dutch public holidays (officiële feestdagen), for a label on the day cards.
 * They only label the day: the hour rules are unchanged, so a holiday he worked on is filled in as usual.
 */
import { addDays, toDateKey, weekdayOf } from './tz';

/** Easter Sunday as yyyy-MM-dd (Gregorian calendar, anonymous algorithm). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toDateKey(year, month, day);
}

/** All Dutch public holidays of a year, by date. */
export function holidaysOf(year: number): Record<string, string> {
  const easter = easterSunday(year);
  // Koningsdag is 27 April, or the Saturday before when that is a Sunday.
  const kingsDay = toDateKey(year, 4, 27);
  return {
    [toDateKey(year, 1, 1)]: 'Nieuwjaarsdag',
    [addDays(easter, -2)]: 'Goede Vrijdag',
    [easter]: '1e Paasdag',
    [addDays(easter, 1)]: '2e Paasdag',
    [weekdayOf(kingsDay) === 0 ? addDays(kingsDay, -1) : kingsDay]: 'Koningsdag',
    [toDateKey(year, 5, 5)]: 'Bevrijdingsdag',
    [addDays(easter, 39)]: 'Hemelvaartsdag',
    [addDays(easter, 49)]: '1e Pinksterdag',
    [addDays(easter, 50)]: '2e Pinksterdag',
    [toDateKey(year, 12, 25)]: '1e Kerstdag',
    [toDateKey(year, 12, 26)]: '2e Kerstdag',
  };
}

const cache = new Map<number, Record<string, string>>();

/** The name of the holiday on this day ("1e Kerstdag"), or undefined on an ordinary day. */
export function holidayName(dateKey: string): string | undefined {
  const year = Number(dateKey.slice(0, 4));
  let holidays = cache.get(year);
  if (!holidays) {
    holidays = holidaysOf(year);
    cache.set(year, holidays);
  }
  return holidays[dateKey];
}
