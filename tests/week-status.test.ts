import { describe, expect, it } from 'vitest';
import { backupDue } from '../src/lib/backup';
import { addJob, applyChange, emptyWeek, groupUnknown, isOutdated, measuredHours, shortDayMinutes } from '../src/lib/hours';
import { isEmptyWeek, isOpenWeek, lastWorkday, missingDays, shareStatus, weekSignature, weekToDo } from '../src/lib/week-status';
import { DEFAULT_SETTINGS, type WeekRecord, type WorkLocation } from '../src/types';

const week = (n: number, extra: Partial<WeekRecord> = {}): WeekRecord => ({
  ...emptyWeek(2026, n, `2026-W${n}`),
  days: { x: { date: 'x', manual: true, entries: [{ locationId: 'A', hours: 8, measuredMinutes: 0 }] } },
  tracked: true,
  ...extra,
});
const byId = (...weeks: WeekRecord[]) => Object.fromEntries(weeks.map((w) => [w.id, w]));
const shared = (w: WeekRecord): WeekRecord => ({ ...w, sharedAt: Date.parse('2026-11-20T15:00:00Z'), sharedAs: weekSignature(w) });

describe('which week is next', () => {
  const [monday, saturday] = ['2026-11-23', '2026-11-28']; // week 48
  it('is this week, or on Monday and Tuesday last week when that is not filled in', () => {
    expect(weekToDo({}, saturday)?.isoWeek).toBe(48);
    expect(weekToDo({}, monday)?.isoWeek).toBe(47);
    expect(weekToDo({}, '2026-11-24')?.isoWeek).toBe(47);
    expect(weekToDo({}, '2026-11-25')?.isoWeek).toBe(48);
  });
  it('is last week as long as that is started but not shared', () => {
    expect(weekToDo(byId(week(47)), saturday)?.isoWeek).toBe(47);
    expect(weekToDo(byId(shared(week(47))), monday)?.isoWeek).toBe(48);
  });
  it('is nothing when this week is shared', () => {
    expect(weekToDo(byId(shared(week(47)), shared(week(48))), saturday)).toBeNull();
  });
  it('does not nag about weeks from before the app kept track', () => {
    expect(weekToDo(byId(week(47, { tracked: undefined })), monday)?.isoWeek).toBe(48);
    expect(shareStatus(week(47, { tracked: undefined })).kind).toBe('unknown');
  });
  it('knows week 53', () => {
    expect(weekToDo({}, '2027-01-04')).toEqual({ isoYear: 2026, isoWeek: 53 });
  });
});

describe('shared weeks', () => {
  it('notices a change after sharing, but not a new measured time', () => {
    const w = shared(week(47));
    expect(shareStatus(w)).toEqual({ kind: 'shared', how: 'shared', date: '2026-11-20' });
    const entry = w.days.x.entries[0];
    const withEntry = (e: object) => ({ ...w, days: { x: { ...w.days.x, entries: [{ ...entry, ...e }] } } });
    expect(shareStatus(withEntry({ measuredMinutes: 400 })).kind).toBe('shared');
    expect(shareStatus(withEntry({ hours: 7 })).kind).toBe('changed');
  });
  it('are closed, and so are old ones', () => {
    expect(isOpenWeek(week(47), '2026-11-28')).toBe(true);
    expect(isOpenWeek(shared(week(47)), '2026-11-28')).toBe(false);
    expect(isOpenWeek(week(47), '2026-12-07')).toBe(false);
  });
  it('a week that was only looked at is empty', () => {
    expect(isEmptyWeek(emptyWeek(2026, 47, '2026-W47'))).toBe(true);
    expect(isEmptyWeek({ ...emptyWeek(2026, 47, '2026-W47'), days: { x: { date: 'x', manual: true, entries: [] } } })).toBe(true);
    expect(isEmptyWeek(week(47))).toBe(false);
  });
});

describe('a job added or changed later', () => {
  const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+01:00`);
  const job = (id: string, lat: number, extra: Partial<WorkLocation> = {}): WorkLocation => ({
    id, werknummer: id, name: id, address: '', lat, lng: 5, radius: 150, archived: false, ...extra,
  });
  const [A, B] = [job('A', 52), job('B', 52.1)];
  const base: WeekRecord = {
    ...emptyWeek(2026, 47, '2026-W47'),
    importedAt: 1,
    visits: [
      { startMs: at('2026-11-16', '08:00'), endMs: at('2026-11-16', '16:00'), lat: 52, lng: 5 },
      { startMs: at('2026-11-17', '08:00'), endMs: at('2026-11-17', '16:00'), lat: 52.1, lng: 5 },
    ],
    days: { '2026-11-16': { date: '2026-11-16', manual: false, entries: [{ locationId: 'A', hours: 8, measuredMinutes: 480 }] } },
  };
  const data = (...locations: WorkLocation[]) => ({ locations, places: [] });

  it('fills only the days it makes a difference for, also with other settings by now', () => {
    const next = applyChange(base, data(A), data(A, B), { ...DEFAULT_SETTINGS, normHours: 7 });
    expect(next.days['2026-11-16']).toBe(base.days['2026-11-16']);
    expect(next.days['2026-11-17'].entries).toEqual([{ locationId: 'B', hours: 7, measuredMinutes: 480 }]);
  });
  it('changes nothing when a job is finished', () => {
    expect(applyChange(base, data(A), data({ ...A, archived: true, archivedOn: '2026-11-20' }), DEFAULT_SETTINGS)).toBe(base);
    // Finished in an older version, without a date.
    expect(applyChange(base, data(A), data({ ...A, archived: true }), DEFAULT_SETTINGS)).toBe(base);
  });
  it('gives days before the end date to the finished job when a new one is at the same address', () => {
    const done = { ...A, archived: true, archivedOn: '2026-11-16' };
    const next = applyChange({ ...base, days: {} }, data(), data(done, job('C', 52)), DEFAULT_SETTINGS);
    expect(next.days['2026-11-16'].entries[0].locationId).toBe('A');
  });
  it('knows when the saved hours are no longer what the app would propose', () => {
    expect(isOutdated(base, data(A), DEFAULT_SETTINGS)).toBe(false);
    expect(isOutdated(base, data(A, B), DEFAULT_SETTINGS)).toBe(true);
  });
});

describe('short days', () => {
  const day = (minutes: number, manual = false) => ({ date: 'x', manual, entries: [{ locationId: 'A', hours: 8, measuredMinutes: minutes }] });
  it('asks under six of eight hours, unless he checked the day', () => {
    expect(shortDayMinutes(day(25), 8, new Set())).toBe(25);
    expect(shortDayMinutes(day(359), 8, new Set())).toBe(359);
    expect(shortDayMinutes(day(360), 8, new Set())).toBeNull();
    expect(shortDayMinutes(day(25, true), 8, new Set())).toBeNull();
    expect(shortDayMinutes(day(25), 8, new Set(['A']))).toBeNull(); // regie: measured time already
    expect(shortDayMinutes(day(0), 8, new Set())).toBeNull();
  });
  it('rounds measured time up to half hours', () => {
    expect([10, 30, 31, 190].map(measuredHours)).toEqual([0.5, 0.5, 1, 3.5]);
  });
});

it('takes stays at the same unknown place together, longest first', () => {
  const visit = (date: string, lat: number, hours: number) => ({ date, startMs: 0, endMs: hours * 3_600_000, lat, lng: 5 });
  const groups = groupUnknown([visit('a', 52, 1), visit('b', 52.1, 5), visit('c', 52.0003, 1)]);
  expect(groups.map((g) => g.visits.map((v) => v.date))).toEqual([['b'], ['a', 'c']]);
});

it('reminds him of a backup after a month, and not again for a week after "Later"', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const daysAgo = (n: number) => now - n * 86_400_000;
  const weeks = [week(46), week(47)];
  expect(backupDue(DEFAULT_SETTINGS, weeks, now)).toBe(true);
  expect(backupDue(DEFAULT_SETTINGS, [week(47)], now)).toBe(false);
  expect(backupDue({ ...DEFAULT_SETTINGS, lastBackupAt: daysAgo(29) }, weeks, now)).toBe(false);
  expect(backupDue({ ...DEFAULT_SETTINGS, lastBackupAt: daysAgo(31) }, weeks, now)).toBe(true);
  expect(backupDue({ ...DEFAULT_SETTINGS, backupSnoozedAt: daysAgo(6) }, weeks, now)).toBe(false);
});

describe('day by day', () => {
  const day = (date: string, ...jobs: [string, number][]) => ({
    date, manual: true, entries: jobs.map(([locationId, hours]) => ({ locationId, hours, measuredMinutes: 0 })),
  });
  const job = (id: string, archived = false): WorkLocation => ({
    id, werknummer: id, name: id, address: '', lat: 0, lng: 0, radius: 150, archived,
  });
  const w47 = week(47, { days: { '2026-11-19': day('2026-11-19', ['A', 5], ['B', 3]) } });

  it('finds the last day with work, also over the weekend, but not from long ago or for a finished job', () => {
    expect(lastWorkday('2026-11-23', byId(w47), [job('A'), job('B')])?.date).toBe('2026-11-19');
    expect(lastWorkday('2026-11-25', byId(w47), [job('A'), job('B')])).toBeNull();
    expect(lastWorkday('2026-11-20', byId(w47), [job('A'), job('B', true)])).toBeNull();
  });
  it('knows which workdays are missing, without holidays', () => {
    expect(missingDays(w47, '2026-11-19')).toEqual(['2026-11-16', '2026-11-17', '2026-11-18']);
    expect(missingDays(emptyWeek(2026, 52, '2026-W52'))).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  });
  it('gives a second job half of a full day, or what is left', () => {
    const hours = (d: Parameters<typeof addJob>[0], regie = new Set<string>()) =>
      addJob(d, 'C', 8, regie).entries.map((e) => `${e.locationId}${e.hours}`).join();
    expect(hours(day('x'))).toBe('C8');
    expect(hours(day('x', ['A', 5]))).toBe('A5,C3');
    expect(hours(day('x', ['A', 8]))).toBe('A4,C4');
    expect(hours(day('x', ['A', 5], ['B', 3]))).toBe('A2.5,B3,C2.5');
    expect(hours(day('x', ['A', 8]), new Set(['A']))).toBe('A8,C1'); // regie: really worked, so never cut
  });
});
