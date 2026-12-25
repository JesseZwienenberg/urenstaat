/**
 * What is on the weekly timesheet. The PDF, the preview on screen and the
 * plain-text copy are all made from this, so they always show the same rows.
 */
import type { Settings, Tool, WeekRecord, WorkLocation } from '../types';
import { formatDate, formatDayDate, formatHours } from './format';
import { dayOff, weekOff, weekTotal } from './hours';
import { compareNames } from './search';
import { weekDates } from './week';

export interface TimesheetInput {
  week: WeekRecord;
  settings: Settings;
  locations: WorkLocation[];
  tools: Tool[];
}

export interface Table {
  title: string;
  head: string[];
  rows: string[][];
  /** Bold rows under the others, e.g. the total. The first cell may run over the empty ones after it. */
  foot?: string[][];
  /** Shown in place of the rows when there are none. */
  empty: string;
}

export interface Timesheet {
  title: string;
  /** Name, company (when filled in) and the dates of the week. */
  lines: string[];
  hours: Table;
  /** Hours per job. Null when there is only one: the week total says the same. */
  jobs: Table | null;
  tools: Table;
  /** Heading and text of the remark at the bottom; the text is empty when there is none. */
  note: { title: string; text: string };
}

/** The address column: the address, or the name when the address is empty. */
export function addressOf(location: WorkLocation | undefined): string {
  return location ? location.address.trim() || location.name.trim() : '';
}

export function buildTimesheet({ week, settings, locations, tools }: TimesheetInput): Timesheet {
  const dates = weekDates(week);
  const locationById = new Map(locations.map((l) => [l.id, l]));
  const toolById = new Map(tools.map((t) => [t.id, t]));

  const hourRows: string[][] = [];
  const perJob = new Map<string, { row: string[]; hours: number }>();
  const addToJob = (number: string, address: string, hours: number) => {
    const key = JSON.stringify([number, address]);
    const job = perJob.get(key) ?? { row: [number, address], hours: 0 };
    job.hours += hours;
    perJob.set(key, job);
  };
  for (const date of dates) {
    for (const entry of week.days[date]?.entries ?? []) {
      const location = locationById.get(entry.locationId);
      const number = location?.werknummer.trim() ?? '';
      const address = addressOf(location);
      // Partly regie: the normal hours first, then a row of their own for the regie hours.
      const regie = location?.regie ? 0 : Math.min(entry.regieHours ?? 0, entry.hours);
      const lines: [string, number][] = [
        [address, entry.hours - regie],
        [`${address} (regie)`.trim(), regie],
      ];
      for (const [place, hours] of lines) {
        if (hours <= 0) continue;
        hourRows.push([formatDayDate(date), number, place, formatHours(hours)]);
        addToJob(number, place, hours);
      }
    }
    const off = dayOff(week.days[date]);
    if (off > 0) hourRows.push([formatDayDate(date), '', 'Vrij', formatHours(off)]);
  }

  const totalOff = weekOff(week);
  const foot = [['Totaal gewerkt', '', '', formatHours(weekTotal(week))]];
  if (totalOff > 0) foot.push(['Totaal vrij', '', '', formatHours(totalOff)]);
  const jobRows = [...perJob.values()]
    .sort((a, b) => compareNames(a.row[0], b.row[0]) || compareNames(a.row[1], b.row[1]))
    .map((job) => [...job.row, formatHours(job.hours)]);

  const toolRows = week.tools
    .filter((usage) => toolById.has(usage.toolId))
    .map((usage) => {
      const location = locationById.get(usage.locationId);
      return [
        toolById.get(usage.toolId)!.name,
        usage.amount?.trim() ?? '',
        location?.werknummer.trim() ?? '',
        // Same marking as regie hours. At an always-regie location everything is regie already.
        usage.regie && !location?.regie ? `${addressOf(location)} (regie)`.trim() : addressOf(location),
      ];
    });

  return {
    title: `Urenstaat week ${week.isoWeek} ${week.isoYear}`,
    lines: [
      ...[settings.name, settings.company].filter((s) => s.trim() !== ''),
      `${formatDate(dates[0])} t/m ${formatDate(dates[6])}`,
    ],
    hours: {
      title: 'Uren',
      head: ['Datum', 'Werknummer', 'Adres', 'Uren'],
      rows: hourRows,
      foot: hourRows.length > 0 ? foot : undefined,
      empty: 'Geen uren ingevuld',
    },
    jobs:
      jobRows.length > 1
        ? { title: 'Uren per werknummer', head: ['Werknummer', 'Adres', 'Uren'], rows: jobRows, empty: '' }
        : null,
    tools: {
      title: 'Gebruikte materialen',
      head: ['Materiaal', 'Hoeveelheid', 'Werknummer', 'Adres'],
      rows: toolRows,
      empty: 'Geen materialen ingevuld',
    },
    note: { title: 'Opmerking', text: noteText(week.note) },
  };
}

/** The remark as it is printed: no empty lines around it, no spaces at the end of a line. */
export function noteText(note: string | undefined): string {
  return (note ?? '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

/**
 * The timesheet as plain text, columns separated by tabs: pasted into Excel or
 * Google Sheets the columns land in their own cells; in Word or a note it stays readable.
 */
export function timesheetText(sheet: Timesheet): string {
  const table = (t: Table) => [
    t.title,
    t.head.join('\t'),
    ...[...(t.rows.length > 0 ? t.rows : [[t.empty]]), ...(t.foot ?? [])].map((r) => r.join('\t')),
  ];
  const jobs = sheet.jobs ? [...table(sheet.jobs), ''] : [];
  const note = sheet.note.text ? [sheet.note.title, sheet.note.text, ''] : [];
  return [sheet.title, ...sheet.lines, '', ...table(sheet.hours), '', ...jobs, ...table(sheet.tools), '', ...note].join('\n');
}
