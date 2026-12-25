/** The weekly flow: get the hours (step 2), check them (3), materials (4), share the timesheet (5). */
import { useMemo } from 'react';
import { emptyWeekFor } from '../../lib/week-status';
import { useStore } from '../../store';
import type { WeekRecord } from '../../types';
import { DocumentStep } from './DocumentStep';
import { HoursStep } from './HoursStep';
import { ImportStep } from './ImportStep';
import { MaterialsStep } from './MaterialsStep';

export function useWeek(id: string): WeekRecord {
  const { weeks } = useStore();
  const saved = weeks[id];
  // A week is only saved once something is filled in: looking at one leaves nothing behind.
  return useMemo(() => saved ?? emptyWeekFor(id), [saved, id]);
}

export function WeekFlow({ weekId: id, step, date }: { weekId: string; step: 2 | 3 | 4 | 5; date?: string }) {
  const week = useWeek(id);
  if (step === 2) return <ImportStep week={week} />;
  if (step === 3) return <HoursStep week={week} />;
  if (step === 4) return <MaterialsStep week={week} date={date} />;
  return <DocumentStep week={week} />;
}
