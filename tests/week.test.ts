import { describe, expect, it } from 'vitest';
import { pdfFileName } from '../src/lib/pdf';
import { emptyWeek, workdaysOf } from '../src/lib/hours';
import { startOfDayMs } from '../src/lib/tz';
import { isoWeekOf, previousWeekOf, shiftWeek, weekDates, weekId, weekRangeMs } from '../src/lib/week';

// 2026 has 53 ISO weeks: week 53 runs from Monday 28 December 2026 to Sunday 3 January 2027.
describe('week 53 and the turn of the year', () => {
  const w53 = { isoYear: 2026, isoWeek: 53 };
  const w1 = { isoYear: 2027, isoWeek: 1 };

  it('knows that 28 December 2026 to 3 January 2027 is week 53 of 2026', () => {
    for (const date of ['2026-12-28', '2026-12-31', '2027-01-01', '2027-01-03']) {
      expect(isoWeekOf(date)).toEqual(w53);
    }
    expect(isoWeekOf('2027-01-04')).toEqual(w1);
    expect(isoWeekOf('2026-12-27')).toEqual({ isoYear: 2026, isoWeek: 52 });
  });

  it('lists the seven days of week 53 across the new year', () => {
    expect(weekDates(w53)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(weekDates(w1)[0]).toBe('2027-01-04');
  });

  it('steps from week 52 to 53 to week 1 of 2027, and back', () => {
    const w52 = { isoYear: 2026, isoWeek: 52 };
    expect(shiftWeek(w52, 1)).toEqual(w53);
    expect(shiftWeek(w53, 1)).toEqual(w1);
    expect(shiftWeek(w1, -1)).toEqual(w53);
    expect(shiftWeek(w53, -1)).toEqual(w52);
    // "Kopieer van vorige week" in week 1 of 2027 looks up week 53 of 2026.
    expect(weekId(shiftWeek(w1, -1))).toBe('2026-W53');
    expect(previousWeekOf('2027-01-06')).toEqual(w53);
  });

  it('has no week 53 in 2027', () => {
    expect(isoWeekOf('2027-12-31')).toEqual({ isoYear: 2027, isoWeek: 52 });
    expect(shiftWeek({ isoYear: 2027, isoWeek: 52 }, 1)).toEqual({ isoYear: 2028, isoWeek: 1 });
  });

  it('names the PDF after week 53 of 2026', () => {
    expect(pdfFileName(emptyWeek(2026, 53, weekId(w53)))).toBe('Urenstaat week 53 2026.pdf');
    expect(weekId(w53)).toBe('2026-W53');
  });

  it('covers the whole week in time, Monday 00:00 to the next Monday 00:00', () => {
    const { startMs, endMs } = weekRangeMs(w53);
    expect(startMs).toBe(startOfDayMs('2026-12-28'));
    expect(endMs).toBe(startOfDayMs('2027-01-04'));
    expect(endMs - startMs).toBe(7 * 24 * 3600 * 1000);
  });

  it('fills Monday to Friday of week 53, including New Year’s Day', () => {
    expect(workdaysOf(emptyWeek(2026, 53, '2026-W53'))).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
    ]);
  });

  it('sorts week 1 of 2027 after week 53 of 2026 in the saved weeks', () => {
    const ids = ['2026-W52', '2027-W01', '2026-W53'].sort((a, b) => b.localeCompare(a));
    expect(ids).toEqual(['2027-W01', '2026-W53', '2026-W52']);
  });
});
