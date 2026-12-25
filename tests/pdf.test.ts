import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatDayDate, formatHours, formatMinutes } from '../src/lib/format';
import { emptyWeek } from '../src/lib/hours';
import { buildPdf, pdfFileName } from '../src/lib/pdf';
import { buildTimesheet, timesheetText } from '../src/lib/timesheet';
import { DEFAULT_SETTINGS, type WeekRecord, type WorkLocation } from '../src/types';

const locations: WorkLocation[] = [
  { id: 'A', werknummer: '2026-014', name: 'Verbouwing', address: 'Dorpsstraat 12, 3811 AB Amersfoort', lat: 0, lng: 0, radius: 150, archived: false },
  { id: 'B', werknummer: '2026-017', name: 'Dakkapel', address: 'Kerkweg 3, 3401 CD IJsselstein', lat: 0, lng: 0, radius: 150, archived: false },
];

const week: WeekRecord = {
  ...emptyWeek(2026, 47, '2026-W47'),
  days: {
    '2026-11-16': { date: '2026-11-16', manual: false, entries: [{ locationId: 'A', hours: 8, measuredMinutes: 545 }] },
    '2026-11-17': {
      date: '2026-11-17',
      manual: false,
      entries: [
        { locationId: 'A', hours: 4, measuredMinutes: 260 },
        { locationId: 'B', hours: 4, measuredMinutes: 270 },
      ],
    },
    '2026-11-20': { date: '2026-11-20', manual: true, entries: [{ locationId: 'B', hours: 4, measuredMinutes: 0 }] },
  },
  tools: [
    { id: 'u1', toolId: 't1', locationId: 'A', dates: ['2026-11-17', '2026-11-16'] },
    { id: 'u2', toolId: 't2', locationId: 'B', dates: [] },
    { id: 'u3', toolId: 'deleted', locationId: 'B', dates: [] },
  ],
};

describe('formats', () => {
  it('uses Dutch dates and decimal commas', () => {
    expect(formatDayDate('2026-11-16')).toBe('ma 16-11-2026');
    expect(formatDayDate('2026-11-22')).toBe('zo 22-11-2026');
    expect(formatHours(7.5)).toBe('7,5');
    expect(formatHours(8)).toBe('8');
    expect(formatMinutes(320)).toBe('5 u 20 min');
  });
});

describe('PDF', () => {
  it('has the required file name', () => {
    expect(pdfFileName(week)).toBe('Urenstaat week 47 2026.pdf');
  });
  it('builds a one-page A4 document', () => {
    const doc = buildPdf({
      week,
      settings: { ...DEFAULT_SETTINGS, name: 'Jan de Vries', company: 'De Vries Timmerwerken' },
      locations,
      tools: [
        { id: 't1', name: 'Afkortzaag', description: '' },
        { id: 't2', name: 'Steiger (rolsteiger 6 m)', description: '' },
      ],
    });
    expect(doc.getNumberOfPages()).toBe(1);
    const bytes = Buffer.from(doc.output('arraybuffer'));
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    if (process.env.PDF_OUT) {
      mkdirSync(process.env.PDF_OUT, { recursive: true });
      writeFileSync(`${process.env.PDF_OUT}/${pdfFileName(week)}`, bytes);
    }
  });
});

describe('timesheet content', () => {
  const settings = { ...DEFAULT_SETTINGS, name: 'Jan de Vries' };
  const places: WorkLocation[] = [
    ...locations,
    { id: 'C', werknummer: '2026-020', name: 'Schuur Bakker', address: ' ', lat: 0, lng: 0, radius: 150, archived: false },
    { id: 'R', werknummer: '2026-021', name: 'Regie', address: 'Laan 1', lat: 0, lng: 0, radius: 150, archived: false, regie: true },
  ];
  const sheet = buildTimesheet({
    week: {
      ...emptyWeek(2026, 47, '2026-W47'),
      days: {
        '2026-11-16': {
          date: '2026-11-16',
          manual: true,
          entries: [
            { locationId: 'A', hours: 8, measuredMinutes: 0, regieHours: 3 },
            { locationId: 'C', hours: 2, measuredMinutes: 0, regieHours: 2 },
          ],
        },
        '2026-11-17': {
          date: '2026-11-17',
          manual: false,
          entries: [{ locationId: 'R', hours: 9.5, measuredMinutes: 560, regieHours: 1 }],
        },
      },
      tools: [
        { id: 'u1', toolId: 't1', locationId: 'C', amount: ' 12 m ', dates: [] },
        { id: 'u2', toolId: 't1', locationId: 'C', amount: '4 m', regie: true, dates: [] },
        { id: 'u3', toolId: 't1', locationId: 'R', regie: true, dates: [] },
      ],
      note: '\n Woensdag eerder weg.  \nTandarts.\n',
    },
    settings,
    locations: places,
    tools: [{ id: 't1', name: 'Plint', description: '' }],
  });

  it('puts the regie part of a day on its own row', () => {
    expect(sheet.hours.rows).toEqual([
      ['ma 16-11-2026', '2026-014', 'Dorpsstraat 12, 3811 AB Amersfoort', '5'],
      ['ma 16-11-2026', '2026-014', 'Dorpsstraat 12, 3811 AB Amersfoort (regie)', '3'],
      ['ma 16-11-2026', '2026-020', 'Schuur Bakker (regie)', '2'], // all of it regie: no normal row
      ['di 17-11-2026', '2026-021', 'Laan 1', '9,5'], // always regie: one row, as it is
    ]);
  });
  it('adds up the week, and the hours per job', () => {
    expect(sheet.hours.foot).toEqual([['Totaal gewerkt', '', '', '19,5']]);
    expect(sheet.jobs?.rows).toEqual([
      ['2026-014', 'Dorpsstraat 12, 3811 AB Amersfoort', '5'],
      ['2026-014', 'Dorpsstraat 12, 3811 AB Amersfoort (regie)', '3'],
      ['2026-020', 'Schuur Bakker (regie)', '2'],
      ['2026-021', 'Laan 1', '9,5'],
    ]);
  });
  it('keeps days off apart, and leaves the table per job out when there is one job', () => {
    const one = buildTimesheet({
      week: {
        ...emptyWeek(2026, 47, '2026-W47'),
        days: {
          '2026-11-16': { date: '2026-11-16', manual: true, entries: [{ locationId: 'A', hours: 4, measuredMinutes: 0 }], offHours: 4 },
        },
      },
      settings,
      locations: places,
      tools: [],
    });
    expect(one.hours.rows[1]).toEqual(['ma 16-11-2026', '', 'Vrij', '4']);
    expect(one.hours.foot).toEqual([
      ['Totaal gewerkt', '', '', '4'],
      ['Totaal vrij', '', '', '4'],
    ]);
    expect(one.jobs).toBeNull();
  });
  it('uses the name when there is no address, and shows the amount', () => {
    expect(sheet.tools.head).toEqual(['Materiaal', 'Hoeveelheid', 'Werknummer', 'Adres']);
    expect(sheet.tools.rows[0]).toEqual(['Plint', '12 m', '2026-020', 'Schuur Bakker']);
  });
  it('marks materials booked on regie, except at an always-regie location', () => {
    expect(sheet.tools.rows.slice(1)).toEqual([
      ['Plint', '4 m', '2026-020', 'Schuur Bakker (regie)'],
      ['Plint', '', '2026-021', 'Laan 1'],
    ]);
  });
  it('puts the remark at the bottom, and leaves it out when empty', () => {
    expect(sheet.note).toEqual({ title: 'Opmerking', text: 'Woensdag eerder weg.\nTandarts.' });
    expect(timesheetText(sheet).endsWith('\nOpmerking\nWoensdag eerder weg.\nTandarts.\n')).toBe(true);
    const empty = buildTimesheet({ week: { ...emptyWeek(2026, 47, '2026-W47'), note: '  \n ' }, settings, locations: places, tools: [] });
    expect(empty.note.text).toBe('');
    expect(timesheetText(empty)).not.toContain('Opmerking');
  });
  it('continues a long remark on the next page', () => {
    const week = { ...emptyWeek(2026, 47, '2026-W47'), note: Array(80).fill('Een regel van de opmerking.').join('\n') };
    expect(buildPdf({ week, settings, locations: places, tools: [] }).getNumberOfPages()).toBe(2);
  });
  it('copies as tab-separated text', () => {
    const text = timesheetText(sheet);
    expect(text.startsWith('Urenstaat week 47 2026\nJan de Vries\n16-11-2026 t/m 22-11-2026\n')).toBe(true);
    expect(text).toContain('Datum\tWerknummer\tAdres\tUren\n');
    expect(text).toContain('Plint\t12 m\t2026-020\tSchuur Bakker\n');
  });
  it('builds a PDF with these rows', () => {
    const doc = buildPdf({ week: emptyWeek(2026, 47, '2026-W47'), settings, locations: places, tools: [] });
    expect(doc.getNumberOfPages()).toBe(1);
  });
});
