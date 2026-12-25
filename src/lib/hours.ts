/**
 * From Timeline data to proposed hours.
 *
 * 1. measureWeek: minutes per day per work location, within working hours.
 *    A stay counts for the location it matches; travel and work-related
 *    stops count for the location they lead to.
 * 2. proposeHours: split the workday norm (8 h) over the day's locations in
 *    half-hour steps, in proportion to the measured time. A regie location gets
 *    its measured time rounded up instead; the other locations share the rest.
 */
import {
  PLACE_RADIUS,
  type DayRecord,
  type HourEntry,
  type MarkedPlace,
  type Settings,
  type Travel,
  type Visit,
  type WeekRecord,
  type WorkLocation,
} from '../types';
import { haversineMeters, matchLocation, nearestWithin } from './geo';
import { HOME_NAME } from './timeline/parser';
import { addDays, atLocalHourMs, dateKeyOf, isWeekend, startOfDayMs } from './tz';
import { weekDates } from './week';

/** A location needs at least this much measured time to get an hour. */
export const MIN_MINUTES_FOR_HOUR = 20;
/** Hours are proposed and edited in steps of half an hour. */
export const HOUR_STEP = 0.5;
/** What a location gets at the least once it counts. */
export const MIN_HOURS_PER_LOCATION = 1;

const MINUTE = 60_000;

export interface UnknownVisit extends Visit {
  date: string;
}

export interface WeekMeasure {
  /** date → locationId → minutes */
  days: Record<string, Record<string, number>>;
  /** Stays during working hours that match no active location and no marked place. */
  unknown: UnknownVisit[];
}

const overlapMs = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
  Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));

export interface MeasureOptions {
  minStayMinutes: number;
  /** Only time between these hours (Amsterdam clock) counts. */
  workStartHour: number;
  workEndHour: number;
  places?: MarkedPlace[];
  /** Jobs that already have hours in this week: they keep matching after they are finished. */
  used?: ReadonlySet<string>;
}

/**
 * @param dates the days to measure (day keys); anything outside them is ignored
 */
export function measureWeek(
  visits: Visit[],
  travels: Travel[],
  locations: WorkLocation[],
  dates: string[],
  options: MeasureOptions,
): WeekMeasure {
  const places = options.places ?? [];
  const ms: Record<string, Record<string, number>> = {};
  const windows = new Map<string, { start: number; end: number }>();
  // Regie is paid per hour, so at a regie location the whole day counts, not only working hours.
  const wholeDays = new Map<string, { start: number; end: number }>();
  for (const date of dates) {
    ms[date] = {};
    windows.set(date, {
      start: atLocalHourMs(date, options.workStartHour),
      end: atLocalHourMs(date, options.workEndHour),
    });
    wholeDays.set(date, { start: startOfDayMs(date), end: startOfDayMs(addDays(date, 1)) });
  }
  const windowsFor = (location: WorkLocation) => (location.regie ? wholeDays : windows);
  const unknown: UnknownVisit[] = [];
  const add = (date: string, locationId: string, value: number) => {
    if (value > 0) ms[date][locationId] = (ms[date][locationId] ?? 0) + value;
  };

  // Short stops (traffic light, petrol station) are dropped before anything else,
  // so travel through them still counts towards the next real stay.
  const stays = visits
    .filter((v) => v.endMs - v.startMs >= options.minStayMinutes * MINUTE)
    .sort((a, b) => a.startMs - b.startMs)
    .map((stay) => {
      const location = matchLocation(stay.lat, stay.lng, locations, { date: dateKeyOf(stay.startMs), used: options.used });
      return { ...stay, location, place: location ? null : nearestWithin(stay.lat, stay.lng, places) };
    });

  stays.forEach((stay, index) => {
    const startDate = dateKeyOf(stay.startMs);

    if (!stay.location) {
      // Unmarked places are listed for review, but only if he was there during working hours.
      // His home needs no question: the Timeline says so itself.
      const window = windows.get(startDate);
      if (!stay.place && stay.name !== HOME_NAME && window && overlapMs(stay.startMs, stay.endMs, window.start, window.end) > 0) {
        const { location: _location, place: _place, ...visit } = stay;
        unknown.push({ ...visit, date: startDate });
      }
      return;
    }

    // Time at the location, per day, within working hours (whole day for regie).
    for (const [date, window] of windowsFor(stay.location)) {
      add(date, stay.location.id, overlapMs(stay.startMs, stay.endMs, window.start, window.end));
    }

    // The way there: travel since the previous stay, plus any work-related stops
    // (builders' merchant, workshop) made on the way. Same day, within working hours.
    const window = windowsFor(stay.location).get(startDate);
    if (!window) return;
    let first = index;
    while (first > 0 && stays[first - 1].place?.kind === 'work' && stays[first - 1].startMs >= window.start) {
      first -= 1;
    }
    const previousEnd = first > 0 ? stays[first - 1].endMs : -Infinity;
    const from = Math.max(previousEnd, window.start);
    const to = Math.min(stay.startMs, window.end);
    let onTheWay = 0;
    for (const travel of travels) onTheWay += overlapMs(travel.startMs, travel.endMs, from, to);
    for (let i = first; i < index; i++) onTheWay += overlapMs(stays[i].startMs, stays[i].endMs, from, to);
    add(startDate, stay.location.id, onTheWay);
  });

  const days: Record<string, Record<string, number>> = {};
  for (const date of dates) {
    days[date] = {};
    for (const [id, value] of Object.entries(ms[date])) days[date][id] = Math.round(value / MINUTE);
  }
  return { days, unknown };
}

/**
 * Hours for a regie location: the measured time rounded up to a half hour, except that
 * a day just over the norm (by less than half an hour) is written down as the norm.
 * 7 h 10 min → 7,5 · 8 h 20 min → 8 · 8 h 40 min → 9 (with a norm of 8).
 */
export function regieHours(minutes: number, normHours: number): number {
  const normMinutes = normHours * 60;
  if (minutes > normMinutes && minutes < normMinutes + HOUR_STEP * 60) return normHours;
  return Math.ceil(minutes / (HOUR_STEP * 60)) * HOUR_STEP;
}

/**
 * Proposes the hours for one day, in steps of half an hour.
 * - Regie locations get their measured time rounded up (see regieHours).
 * - The other locations share what is left of `normHours`:
 *   - one location gets all of it;
 *   - several get it in proportion to the measured minutes; every location with at
 *     least 20 measured minutes gets at least 1 hour (or what is left, if less).
 * - Locations with less than 20 measured minutes are dropped.
 * - Without regie, the total is always exactly `normHours`.
 */
export function proposeHours(
  minutesByLocation: Record<string, number>,
  normHours: number,
  regie: ReadonlySet<string> = new Set(),
): HourEntry[] {
  const counted = Object.entries(minutesByLocation).filter(([, minutes]) => minutes >= MIN_MINUTES_FOR_HOUR);
  const regieEntries = counted
    .filter(([id]) => regie.has(id))
    .map(([locationId, minutes]) => ({ locationId, hours: regieHours(minutes, normHours), measuredMinutes: minutes }));
  const regieTotal = regieEntries.reduce((sum, e) => sum + e.hours, 0);
  const others = Object.fromEntries(counted.filter(([id]) => !regie.has(id)));
  return [...regieEntries, ...splitHours(others, normHours - regieTotal)].sort(
    (a, b) => b.measuredMinutes - a.measuredMinutes || a.locationId.localeCompare(b.locationId),
  );
}

/** Splits `hours` over the locations in proportion to their minutes (see proposeHours). */
function splitHours(minutesByLocation: Record<string, number>, hours: number): HourEntry[] {
  // Work in whole steps (half hours) so the arithmetic stays exact.
  const norm = Math.max(0, Math.round(hours / HOUR_STEP));
  if (norm === 0) return [];
  const minimum = Math.min(norm, Math.round(MIN_HOURS_PER_LOCATION / HOUR_STEP));
  const candidates = Object.entries(minutesByLocation)
    .filter(([, minutes]) => minutes >= MIN_MINUTES_FOR_HOUR)
    .map(([locationId, minutes]) => ({ locationId, minutes }))
    // Longest first; ties in a fixed order so the result never flips between runs.
    .sort((a, b) => b.minutes - a.minutes || a.locationId.localeCompare(b.locationId))
    .slice(0, Math.floor(norm / minimum)); // no more locations than the day has room for

  if (candidates.length === 0) return [];

  const total = candidates.reduce((sum, c) => sum + c.minutes, 0);
  const rows = candidates.map((c) => {
    const ideal = (c.minutes / total) * norm;
    return { ...c, ideal, steps: Math.max(minimum, Math.floor(ideal)) };
  });

  let assigned = rows.reduce((sum, r) => sum + r.steps, 0);
  while (assigned < norm) {
    // Give a step to whoever is furthest below their fair share.
    const row = rows.reduce((best, r) => (r.ideal - r.steps > best.ideal - best.steps ? r : best));
    row.steps += 1;
    assigned += 1;
  }
  while (assigned > norm) {
    // Take a step from whoever is furthest above their fair share (never below the minimum).
    const row = rows
      .filter((r) => r.steps > minimum)
      .reduce((best, r) => (r.steps - r.ideal > best.steps - best.ideal ? r : best));
    row.steps -= 1;
    assigned -= 1;
  }

  return rows.map((r) => ({
    locationId: r.locationId,
    hours: r.steps * HOUR_STEP,
    measuredMinutes: r.minutes,
  }));
}

/** New hours for a line; the regie part never exceeds them. */
export function withHours(entry: HourEntry, hours: number): HourEntry {
  return entry.regieHours ? { ...entry, hours, regieHours: Math.min(entry.regieHours, hours) } : { ...entry, hours };
}

/**
 * Adds a job to a day by hand. It gets what is left of the workday. When the day is full
 * already, the longest job gives it half its hours: the day stays as long as it was.
 * Not on a day with a regie job, where the hours are what was really worked.
 */
export function addJob(
  day: DayRecord,
  locationId: string,
  normHours: number,
  regie: ReadonlySet<string>,
): { entries: HourEntry[]; split: boolean } {
  const left = normHours - dayTotal(day) - dayOff(day);
  const longest = day.entries.reduce<HourEntry | null>((best, e) => (!best || e.hours > best.hours ? e : best), null);
  const isRegie = regie.has(locationId) || day.entries.some((e) => regie.has(e.locationId));
  if (left > 0 || !longest || longest.hours < 2 * HOUR_STEP || isRegie) {
    return { entries: [...day.entries, { locationId, hours: left > 0 ? left : 1, measuredMinutes: 0 }], split: false };
  }
  const half = Math.floor(longest.hours / 2 / HOUR_STEP) * HOUR_STEP;
  return {
    entries: [
      ...day.entries.map((e) => (e === longest ? withHours(e, e.hours - half) : e)),
      { locationId, hours: half, measuredMinutes: 0 },
    ],
    split: true,
  };
}

/** The jobs of a day, to compare what he filled in with what the Timeline says. */
export function jobsKey(entries: HourEntry[]): string {
  return entries.map((e) => e.locationId).sort().join();
}

/** Hours worked on a day. Hours off are not in it (see dayOff). */
export function dayTotal(day: DayRecord | undefined): number {
  return day ? day.entries.reduce((sum, e) => sum + e.hours, 0) : 0;
}

export function dayOff(day: DayRecord | undefined): number {
  return day?.offHours ?? 0;
}

/** Hours worked in a week. Hours off are not in it (see weekOff). */
export function weekTotal(week: WeekRecord): number {
  return Object.values(week.days).reduce((sum, day) => sum + dayTotal(day), 0);
}

export function weekOff(week: WeekRecord): number {
  return Object.values(week.days).reduce((sum, day) => sum + dayOff(day), 0);
}

/** Monday–Friday of the week: the only days that get automatic proposals. */
export function workdaysOf(week: WeekRecord): string[] {
  return weekDates(week).filter((date) => !isWeekend(date));
}

/** The jobs with hours in this week. */
export function usedJobs(week: WeekRecord): Set<string> {
  return new Set(Object.values(week.days).flatMap((d) => d.entries.map((e) => e.locationId)));
}

/** The jobs and marked places the hours are worked out with. */
export interface MatchData {
  locations: WorkLocation[];
  places: MarkedPlace[];
}

/** Minutes and proposed hours per workday, from the week's stored Timeline data. Changes nothing. */
function workOut(week: WeekRecord, { locations, places }: MatchData, settings: Settings) {
  const workdays = workdaysOf(week);
  const regie = new Set(locations.filter((l) => l.regie).map((l) => l.id));
  const measure = measureWeek(week.visits, week.travels, locations, workdays, { ...settings, places, used: usedJobs(week) });
  const proposed = Object.fromEntries(
    workdays.map((date) => [date, proposeHours(measure.days[date], settings.normHours, regie)]),
  );
  return { workdays, measure, proposed };
}

/**
 * Works out the proposals for a week from its stored Timeline data: after an import, or when he
 * asks for it. Days he edited by hand keep their hours; only their measured times are refreshed.
 * Opening a saved week must never do this: a week that was sent has to stay as it was.
 */
export function applyProposals(
  week: WeekRecord,
  locations: WorkLocation[],
  settings: Settings,
  places: MarkedPlace[] = [],
): { week: WeekRecord; unknown: UnknownVisit[] } {
  const { workdays, measure, proposed } = workOut(week, { locations, places }, settings);
  const days: Record<string, DayRecord> = { ...week.days };
  for (const date of workdays) {
    const existing = days[date];
    if (existing?.manual) days[date] = withMeasured(existing, measure.days[date]);
    else if (week.importedAt !== null) days[date] = { date, manual: false, entries: proposed[date] };
  }
  return { week: { ...week, days }, unknown: measure.unknown };
}

function withMeasured(day: DayRecord, minutes: Record<string, number>): DayRecord {
  return { ...day, entries: day.entries.map((e) => ({ ...e, measuredMinutes: minutes[e.locationId] ?? 0 })) };
}

/**
 * Brings a week up to date after a job or marked place was added or changed. Only the days
 * where that change makes a difference get new hours; every other day stays as it was,
 * also when for example the hours per workday were changed in the meantime.
 */
export function applyChange(week: WeekRecord, before: MatchData, after: MatchData, settings: Settings): WeekRecord {
  if (week.importedAt === null) return week;
  const was = workOut(week, before, settings);
  const is = workOut(week, after, settings);
  const days = { ...week.days };
  let changed = false;
  for (const date of is.workdays) {
    if (JSON.stringify(was.proposed[date]) === JSON.stringify(is.proposed[date])) continue;
    changed = true;
    const existing = days[date];
    days[date] = existing?.manual
      ? withMeasured(existing, is.measure.days[date])
      : { date, manual: false, entries: is.proposed[date] };
  }
  return changed ? { ...week, days } : week;
}

/** What the Timeline says per workday, also for days he filled in himself. Changes nothing. */
export function proposalsFor(week: WeekRecord, data: MatchData, settings: Settings): Record<string, HourEntry[]> {
  return week.importedAt === null ? {} : workOut(week, data, settings).proposed;
}

/**
 * After an import: marks days he filled in himself for which the Timeline has other jobs, so he
 * can check them. His own hours stay. A day he settled for the same Timeline jobs is left alone.
 */
export function markDifferences(week: WeekRecord, data: MatchData, settings: Settings): WeekRecord {
  const proposed = proposalsFor(week, data, settings);
  const days = { ...week.days };
  for (const [date, entries] of Object.entries(proposed)) {
    const day = days[date];
    if (!day?.manual || entries.length === 0) continue;
    const key = jobsKey(entries);
    const { differs: _old, ...rest } = day;
    days[date] = key !== jobsKey(day.entries) && key !== day.settledFor ? { ...rest, differs: true } : rest;
  }
  return { ...week, days };
}

/** Whether working the week out again now would give other hours than are saved. */
export function isOutdated(week: WeekRecord, data: MatchData, settings: Settings): boolean {
  if (week.importedAt === null) return false;
  const { workdays, proposed } = workOut(week, data, settings);
  const key = (entries: HourEntry[]) => entries.map((e) => `${e.locationId}:${e.hours}`).sort().join();
  return workdays.some((date) => !week.days[date]?.manual && key(week.days[date]?.entries ?? []) !== key(proposed[date]));
}

/** Measured minutes per job on Saturday and Sunday. Never filled in by itself, only suggested. */
export function weekendWork(week: WeekRecord, data: MatchData, settings: Settings): Record<string, HourEntry[]> {
  const dates = weekDates(week).filter(isWeekend);
  const { days } = measureWeek(week.visits, week.travels, data.locations, dates, {
    ...settings,
    places: data.places,
    used: usedJobs(week),
  });
  return Object.fromEntries(
    dates.map((date) => [
      date,
      Object.entries(days[date])
        .filter(([, minutes]) => minutes >= MIN_MINUTES_FOR_HOUR)
        .map(([locationId, minutes]) => ({ locationId, hours: measuredHours(minutes), measuredMinutes: minutes })),
    ]),
  );
}

/** Measured time as hours for the timesheet: rounded up to a half hour. */
export function measuredHours(minutes: number): number {
  return Math.max(HOUR_STEP, Math.ceil(minutes / (HOUR_STEP * 60)) * HOUR_STEP);
}

/** Under this part of a full workday, a proposal of the full workday is worth a question. */
const SHORT_DAY = 0.75;

/**
 * The measured minutes of a day that got a full workday proposed while he was there much
 * shorter, or null when there is nothing to ask. Not for days he checked or changed himself.
 */
export function shortDayMinutes(day: DayRecord | undefined, normHours: number, regie: ReadonlySet<string>): number | null {
  if (!day || day.manual || day.entries.length === 0 || day.entries.some((e) => regie.has(e.locationId))) return null;
  const minutes = day.entries.reduce((sum, e) => sum + e.measuredMinutes, 0);
  return minutes > 0 && minutes < normHours * 60 * SHORT_DAY ? minutes : null;
}

/** Unknown stays at the same place taken together, longest first. */
export interface UnknownPlace {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
  visits: UnknownVisit[];
}

export function groupUnknown(visits: UnknownVisit[]): UnknownPlace[] {
  const groups: UnknownPlace[] = [];
  for (const visit of visits) {
    const group = groups.find((g) => haversineMeters(g.lat, g.lng, visit.lat, visit.lng) <= PLACE_RADIUS);
    if (group) {
      group.visits.push(visit);
      group.name ??= visit.name;
      group.address ??= visit.address;
    } else groups.push({ lat: visit.lat, lng: visit.lng, name: visit.name, address: visit.address, visits: [visit] });
  }
  const length = (g: UnknownPlace) => g.visits.reduce((sum, v) => sum + v.endMs - v.startMs, 0);
  return groups.sort((a, b) => length(b) - length(a));
}

/** The stays during working hours at places the app does not know. */
export function unknownVisits(week: WeekRecord, data: MatchData, settings: Settings): UnknownVisit[] {
  return workOut(week, data, settings).measure.unknown;
}

export function emptyWeek(isoYear: number, isoWeek: number, id: string): WeekRecord {
  return {
    id,
    isoYear,
    isoWeek,
    visits: [],
    travels: [],
    importedAt: null,
    days: {},
    tools: [],
    updatedAt: Date.now(),
  };
}
