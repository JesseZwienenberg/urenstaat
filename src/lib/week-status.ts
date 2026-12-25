/** What a saved week is waiting for: which week to fill in next, and whether it was shared. */
import type { WeekRecord } from '../types';
import { emptyWeek } from './hours';
import { addDays, dateKeyOf, weekdayOf } from './tz';
import { isoWeekOf, shiftWeek, weekDates, weekId, type IsoWeek } from './week';

/** "2026-W47" → a week without anything in it. */
export function emptyWeekFor(id: string): WeekRecord {
  const [year, week] = id.split('-W').map(Number);
  return emptyWeek(year, week, id);
}

/** Nothing worth keeping: he only looked at the week. */
export function isEmptyWeek(week: WeekRecord | undefined): boolean {
  if (!week) return true;
  return (
    week.importedAt === null &&
    week.tools.length === 0 &&
    !week.note?.trim() &&
    Object.values(week.days).every((d) => d.entries.length === 0 && !d.offHours)
  );
}

/** Everything he can change on the timesheet, as text, to compare two versions of a week. */
export function weekSignature(week: WeekRecord): string {
  const days = Object.values(week.days)
    .filter((d) => d.entries.length > 0 || d.offHours)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => [d.date, d.offHours ?? 0, d.entries.map((e) => [e.locationId, e.hours, e.regieHours ?? 0])]);
  const tools = week.tools.map((u) => [u.toolId, u.locationId, u.amount?.trim() ?? '', Boolean(u.regie)]);
  return JSON.stringify([days, tools, week.note?.trim() ?? '']);
}

export type ShareStatus =
  | { kind: 'shared'; how: 'shared' | 'saved'; date: string }
  | { kind: 'changed'; date: string }
  | { kind: 'open' }
  /** A week from before the app kept track. */
  | { kind: 'unknown' };

export function shareStatus(week: WeekRecord): ShareStatus {
  if (week.sharedAt === undefined) return { kind: week.tracked ? 'open' : 'unknown' };
  const date = dateKeyOf(week.sharedAt);
  if (week.sharedAs !== undefined && week.sharedAs !== weekSignature(week)) return { kind: 'changed', date };
  return { kind: 'shared', how: week.sharedHow ?? 'shared', date };
}

/** How long after its Sunday a week that was not shared still follows changes to jobs. */
const OPEN_DAYS = 14;

/** A week he is still working on. Older or shared weeks are left exactly as they are. */
export function isOpenWeek(week: WeekRecord, today: string): boolean {
  return week.sharedAt === undefined && addDays(weekDates(week)[6], OPEN_DAYS) >= today;
}

/**
 * The week he most likely wants to fill in now, or null when that one is done.
 * Last week as long as it is started but not shared, and on Monday and Tuesday also when he
 * has not started on it; otherwise this week.
 */
export function weekToDo(weeks: Record<string, WeekRecord>, today: string): IsoWeek | null {
  const current = isoWeekOf(today);
  const last = shiftWeek(current, -1);
  const lastWeek = weeks[weekId(last)];
  const early = [1, 2].includes(weekdayOf(today));
  if (isEmptyWeek(lastWeek) ? early : shareStatus(lastWeek).kind === 'open') return last;
  const status = weeks[weekId(current)] && shareStatus(weeks[weekId(current)]).kind;
  return status === 'shared' ? null : current;
}
