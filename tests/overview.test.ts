import { describe, expect, it } from 'vitest';
import { emptyWeek } from '../src/lib/hours';
import { buildOverview, jobText, sumAmounts } from '../src/lib/overview';
import type { Tool, WeekRecord, WorkLocation } from '../src/types';

const location = (id: string, werknummer: string, name: string, regie = false): WorkLocation => ({
  id,
  werknummer,
  name,
  address: `${name}straat 1, Zwolle`,
  lat: 52.5,
  lng: 6.1,
  radius: 150,
  archived: false,
  regie,
});

const locations = [location('a', '2026-014', 'Dakkapel'), location('b', '2026-020', 'Schuur', true)];
const tools: Tool[] = [
  { id: 't1', name: 'Schroeven 5x50', description: '' },
  { id: 't2', name: 'Underlayment', description: '' },
];

function week(isoYear: number, isoWeek: number, fill: (w: WeekRecord) => void): WeekRecord {
  const w = emptyWeek(isoYear, isoWeek, `${isoYear}-W${String(isoWeek).padStart(2, '0')}`);
  fill(w);
  return w;
}

const w52 = week(2026, 52, (w) => {
  w.days['2026-12-21'] = { date: '2026-12-21', manual: false, entries: [{ locationId: 'a', hours: 8, measuredMinutes: 480 }] };
  w.days['2026-12-22'] = {
    date: '2026-12-22',
    manual: true,
    entries: [
      { locationId: 'a', hours: 5, measuredMinutes: 300, regieHours: 2 },
      { locationId: 'b', hours: 3, measuredMinutes: 170 },
    ],
  };
  w.tools = [
    { id: 'u1', toolId: 't1', locationId: 'a', amount: '2 doos', dates: [] },
    { id: 'u2', toolId: 't2', locationId: 'a', amount: '12,5 m', dates: ['2026-12-22'] },
    { id: 'u3', toolId: 't2', locationId: 'b', amount: 'rest', regie: true, dates: [] },
  ];
});

const w53 = week(2026, 53, (w) => {
  w.days['2026-12-29'] = { date: '2026-12-29', manual: false, entries: [{ locationId: 'a', hours: 7.5, measuredMinutes: 450 }] };
  w.tools = [
    { id: 'u4', toolId: 't1', locationId: 'a', amount: '1 Doos', dates: [] },
    { id: 'u5', toolId: 't2', locationId: 'a', amount: '2,5 m', dates: [] },
    { id: 'u6', toolId: 't2', locationId: 'a', amount: '', dates: [] },
  ];
});

describe('sumAmounts', () => {
  it('adds amounts with the same unit and keeps other text', () => {
    expect(sumAmounts(['3', '4', '12 m', '0,5 M', 'een rol', ''])).toBe('7 + 12,5 m + een rol');
    expect(sumAmounts(['', ' '])).toBe('');
  });
});

describe('buildOverview', () => {
  const jobs = buildOverview([w52, w53], locations, tools);

  it('totals hours, days and weeks per job, newest job first', () => {
    expect(jobs.map((j) => j.locationId)).toEqual(['a', 'b']);
    const [a, b] = jobs;
    expect(a.hours).toBe(20.5);
    expect(a.days).toBe(3);
    expect(a.firstDate).toBe('2026-12-21');
    expect(a.lastDate).toBe('2026-12-29');
    expect(a.weeks).toEqual([
      { id: '2026-W53', isoYear: 2026, isoWeek: 53, hours: 7.5 },
      { id: '2026-W52', isoYear: 2026, isoWeek: 52, hours: 13 },
    ]);
    expect(b.hours).toBe(3);
  });

  it('counts the regie part: partial regie hours, and all hours of an "Altijd regie" location', () => {
    expect(jobs[0].regieHours).toBe(2);
    expect(jobs[1].regieHours).toBe(3);
  });

  it('adds up materials over the weeks, regie lines apart', () => {
    expect(jobs[0].materials).toEqual([
      { name: 'Schroeven 5x50', amount: '3 doos', regie: false },
      { name: 'Underlayment', amount: '15 m', regie: false },
    ]);
    expect(jobs[1].materials).toEqual([{ name: 'Underlayment', amount: 'rest', regie: true }]);
  });

  it('includes a job with only materials, and a deleted location', () => {
    const extra = week(2027, 1, (w) => {
      w.tools = [{ id: 'u7', toolId: 'gone', locationId: 'x', amount: '1', dates: [] }];
    });
    const result = buildOverview([w52, w53, extra], locations, tools);
    const x = result.find((j) => j.locationId === 'x')!;
    expect(x.hours).toBe(0);
    expect(x.firstDate).toBe('2027-01-04');
    expect(x.location).toBeUndefined();
    expect(x.materials).toEqual([{ name: 'Onbekend materiaal', amount: '1', regie: false }]);
    expect(result[0].locationId).toBe('x');
  });
});

describe('jobText', () => {
  it('writes one job as text to paste', () => {
    expect(jobText(buildOverview([w52, w53], locations, tools)[0])).toBe(
      [
        '2026-014 · Dakkapel',
        'Dakkapelstraat 1, Zwolle',
        'Periode: 21-12-2026 t/m 29-12-2026',
        'Uren: 20,5 (waarvan regie 2)',
        '',
        'Per week:',
        'Week 53 2026\t7,5 uur',
        'Week 52 2026\t13 uur',
        '',
        'Materialen:',
        'Schroeven 5x50\t3 doos',
        'Underlayment\t15 m',
      ].join('\n'),
    );
  });
});
