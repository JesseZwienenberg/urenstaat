import { useMemo } from 'react';
import { applyProposals, jobsKey, proposalsFor, unknownVisits } from '../../lib/hours';
import { byWerknummer } from '../../lib/location';
import { isWeekend } from '../../lib/tz';
import { lastWorkedOn } from '../../lib/week-status';
import { useStore } from '../../store';
import type { DayRecord, WeekRecord } from '../../types';

/** Everything a day card needs, for the week screen and the screen of one day. */
export function useDays(week: WeekRecord) {
  const { locations, places, settings, weeks, updateWeek } = useStore();
  const locationById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const active = useMemo(() => locations.filter((l) => !l.archived).sort(byWerknummer), [locations]);
  const regie = useMemo(() => new Set(locations.filter((l) => l.regie).map((l) => l.id)), [locations]);

  // Only looked at, never saved from here: a week that was filled in stays as it is.
  const data = useMemo(() => ({ locations, places }), [locations, places]);
  const unknown = useMemo(() => unknownVisits(week, data, settings), [week, data, settings]);
  const proposals = useMemo(() => proposalsFor(week, data, settings), [week, data, settings]);

  const setDay = (day: DayRecord) => {
    // What the Timeline says now, he has seen: the same file does not ask again.
    const settled = day.manual && !day.differs && proposals[day.date] ? { settledFor: jobsKey(proposals[day.date]) } : {};
    return updateWeek(week.id, (w) => ({ ...w, days: { ...w.days, [day.date]: { ...day, ...settled } } }));
  };

  function resetDay(date: string) {
    void updateWeek(week.id, (w) => {
      const { [date]: _old, ...rest } = w.days;
      const fresh = applyProposals({ ...w, days: rest }, locations, settings, places).week.days[date];
      return { ...w, days: { ...rest, [date]: fresh } };
    });
  }

  /** The jobs to choose from: the ones he worked on last come first. */
  function likely(date: string) {
    const last = lastWorkedOn(date, weeks);
    return [...active].sort((a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? '') || byWerknummer(a, b));
  }

  const cardProps = (date: string) => ({
    weekId: week.id,
    day: week.days[date] ?? { date, entries: [], manual: false },
    norm: settings.normHours,
    active: likely(date),
    locationById,
    regie,
    visits: unknown.filter((u) => u.date === date),
    proposed: proposals[date],
    canReset: week.importedAt !== null && !isWeekend(date),
    onChange: setDay,
    onReset: () => resetDay(date),
  });

  return { data, unknown, locationById, setDay, cardProps };
}
