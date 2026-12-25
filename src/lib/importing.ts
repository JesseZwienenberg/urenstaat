/** Putting a Timeline file into weeks. */
import type { Settings, WeekRecord } from '../types';
import { applyProposals, markDifferences, measureWeek, MIN_MINUTES_FOR_HOUR, unknownVisits, usedJobs, type MatchData } from './hours';
import { sliceTimeline, type ParsedTimeline } from './timeline/parser';
import { dateKeyOf } from './tz';
import { shiftWeek, isoWeekOf, weekDates, weekId, weekRangeMs, type IsoWeek } from './week';
import { emptyWeekFor } from './week-status';

const DAY_MS = 86_400_000;

export interface ImportResult {
  week: WeekRecord;
  /** Days on which he was at one of his jobs, the weekend included. */
  jobDays: string[];
  /** Whether the file says anything useful about this week: jobs, or places the app does not know. */
  useful: boolean;
}

export function importWeek(week: WeekRecord, timeline: ParsedTimeline, data: MatchData, settings: Settings): ImportResult {
  const { startMs, endMs } = weekRangeMs(week);
  // Keep the day before as well: Monday's first drive starts from Sunday's last stay.
  const { visits, travels } = sliceTimeline(timeline, startMs - DAY_MS, endMs);
  const result = markDifferences(
    applyProposals({ ...week, visits, travels, importedAt: Date.now() }, data.locations, settings, data.places).week,
    data,
    settings,
  );
  const { days } = measureWeek(visits, travels, data.locations, weekDates(week), {
    ...settings,
    places: data.places,
    used: usedJobs(week),
  });
  const jobDays = Object.keys(days).filter((d) => Object.values(days[d]).some((minutes) => minutes >= MIN_MINUTES_FOR_HOUR));
  return { week: result, jobDays, useful: jobDays.length > 0 || unknownVisits(result, data, settings).length > 0 };
}

/** How far back other weeks from the same file are offered. */
const WEEKS_BACK = 5;

/**
 * Other weeks in the same file that can be filled in too: finished weeks of the last month
 * without a Timeline yet, on which he was at one of his jobs. Oldest first.
 */
export function otherWeeks(
  timeline: ParsedTimeline,
  chosen: IsoWeek,
  weeks: Record<string, WeekRecord>,
  data: MatchData,
  settings: Settings,
  today: string,
): ImportResult[] {
  const current = isoWeekOf(today);
  const found: ImportResult[] = [];
  for (let back = WEEKS_BACK; back >= 1; back--) {
    const id = weekId(shiftWeek(current, -back));
    const week = weeks[id] ?? emptyWeekFor(id);
    if (id === weekId(chosen) || week.importedAt !== null || week.sharedAt !== undefined) continue;
    const result = importWeek(week, timeline, data, settings);
    if (result.jobDays.length > 0) found.push(result);
  }
  return found;
}

/** The last day the file says anything about. */
export function lastDayOf(timeline: ParsedTimeline): string | null {
  const last = timeline.visits.at(-1);
  return last ? dateKeyOf(last.endMs - 1) : null;
}
