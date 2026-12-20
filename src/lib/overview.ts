/**
 * Totals per job (werknummer) over all saved weeks: hours, regie part, days, weeks and materials.
 * Meant for invoicing a job; nothing here changes the saved weeks.
 */
import type { Tool, WeekRecord, WorkLocation } from '../types';
import { formatDate, formatHours } from './format';
import { addressLine, locationLabel } from './location';
import { compareNames } from './search';
import { weekDates } from './week';

export interface JobWeek {
  id: string;
  isoYear: number;
  isoWeek: number;
  hours: number;
}

export interface JobMaterial {
  name: string;
  /** The amounts added up where they share a unit: "15 m + 2 rol". Empty when none was filled in. */
  amount: string;
  regie: boolean;
}

export interface JobOverview {
  locationId: string;
  location: WorkLocation | undefined;
  hours: number;
  /** The part of `hours` that is regie. */
  regieHours: number;
  /** Days with hours at this job. */
  days: number;
  /** First and last day with hours (yyyy-MM-dd), or the week's Monday for materials only. */
  firstDate: string;
  lastDate: string;
  /** Newest week first. */
  weeks: JobWeek[];
  materials: JobMaterial[];
}

/** "12,5 m" → { value: 12.5, unit: "m" }; text without a leading number → null. */
export function parseAmount(text: string): { value: number; unit: string } | null {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*(.*?)\s*$/.exec(text);
  if (!match) return null;
  return { value: Number(match[1].replace(',', '.')), unit: match[2].toLowerCase() };
}

/** Adds up amounts that share a unit; anything else is listed as written. */
export function sumAmounts(amounts: string[]): string {
  const byUnit = new Map<string, number>();
  const other: string[] = [];
  for (const raw of amounts) {
    const text = raw.trim();
    if (!text) continue;
    const parsed = parseAmount(text);
    if (parsed) byUnit.set(parsed.unit, (byUnit.get(parsed.unit) ?? 0) + parsed.value);
    else other.push(text);
  }
  const summed = [...byUnit].map(([unit, value]) => (unit ? `${formatHours(value)} ${unit}` : formatHours(value)));
  return [...summed, ...other].join(' + ');
}

export function buildOverview(weeks: WeekRecord[], locations: WorkLocation[], tools: Tool[]): JobOverview[] {
  const locationById = new Map(locations.map((l) => [l.id, l]));
  const toolById = new Map(tools.map((t) => [t.id, t]));
  const jobs = new Map<
    string,
    JobOverview & { weekHours: Map<string, JobWeek>; amounts: Map<string, { name: string; regie: boolean; list: string[] }> }
  >();

  const jobOf = (locationId: string, date: string) => {
    let job = jobs.get(locationId);
    if (!job) {
      job = {
        locationId,
        location: locationById.get(locationId),
        hours: 0,
        regieHours: 0,
        days: 0,
        firstDate: date,
        lastDate: date,
        weeks: [],
        materials: [],
        weekHours: new Map(),
        amounts: new Map(),
      };
      jobs.set(locationId, job);
    }
    if (date < job.firstDate) job.firstDate = date;
    if (date > job.lastDate) job.lastDate = date;
    return job;
  };

  for (const week of weeks) {
    for (const day of Object.values(week.days)) {
      for (const entry of day.entries) {
        if (entry.hours <= 0) continue;
        const job = jobOf(entry.locationId, day.date);
        job.hours += entry.hours;
        job.regieHours += job.location?.regie ? entry.hours : Math.min(entry.hours, entry.regieHours ?? 0);
        job.days += 1;
        const w = job.weekHours.get(week.id) ?? { id: week.id, isoYear: week.isoYear, isoWeek: week.isoWeek, hours: 0 };
        w.hours += entry.hours;
        job.weekHours.set(week.id, w);
      }
    }
    for (const usage of week.tools) {
      // A material without a date counts from the week's first day with hours at this job, else its Monday.
      const date =
        [...usage.dates].sort()[0] ??
        weekDates(week).find((d) => week.days[d]?.entries.some((e) => e.locationId === usage.locationId && e.hours > 0)) ??
        weekDates(week)[0];
      const job = jobOf(usage.locationId, date);
      const regie = usage.regie === true;
      const key = `${usage.toolId}|${regie}`;
      const name = toolById.get(usage.toolId)?.name ?? 'Onbekend materiaal';
      const entry = job.amounts.get(key) ?? { name, regie, list: [] };
      entry.list.push(usage.amount ?? '');
      job.amounts.set(key, entry);
      if (!job.weekHours.has(week.id)) {
        job.weekHours.set(week.id, { id: week.id, isoYear: week.isoYear, isoWeek: week.isoWeek, hours: 0 });
      }
    }
  }

  return [...jobs.values()]
    .map(({ weekHours, amounts, ...job }) => ({
      ...job,
      weeks: [...weekHours.values()].sort((a, b) => b.id.localeCompare(a.id)),
      materials: [...amounts.values()]
        .map(({ name, regie, list }) => ({ name, regie, amount: sumAmounts(list) }))
        .sort((a, b) => compareNames(a.name, b.name) || Number(a.regie) - Number(b.regie)),
    }))
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || compareNames(locationLabel(a.location), locationLabel(b.location)));
}

/** The overview of one job as plain text, for pasting into an invoice or a message. */
export function jobText(job: JobOverview): string {
  const lines = [locationLabel(job.location)];
  const address = addressLine(job.location);
  if (address) lines.push(address);
  if (job.firstDate) lines.push(`Periode: ${formatDate(job.firstDate)} t/m ${formatDate(job.lastDate)}`);
  const regie = job.regieHours > 0 ? ` (waarvan regie ${formatHours(job.regieHours)})` : '';
  lines.push(`Uren: ${formatHours(job.hours)}${regie}`, '', 'Per week:');
  for (const w of job.weeks) lines.push(`Week ${w.isoWeek} ${w.isoYear}\t${formatHours(w.hours)} uur`);
  if (job.materials.length > 0) {
    lines.push('', 'Materialen:');
    for (const m of job.materials) lines.push(`${m.name}${m.regie ? ' (regie)' : ''}\t${m.amount}`.trimEnd());
  }
  return lines.join('\n');
}
