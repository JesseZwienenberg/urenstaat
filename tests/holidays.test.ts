import { describe, expect, it } from 'vitest';
import { easterSunday, holidayName, holidaysOf } from '../src/lib/holidays';

describe('Dutch public holidays', () => {
  it('finds Easter Sunday', () => {
    expect(easterSunday(2024)).toBe('2024-03-31');
    expect(easterSunday(2025)).toBe('2025-04-20');
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(easterSunday(2028)).toBe('2028-04-16');
  });

  it('lists the holidays of 2027', () => {
    expect(holidaysOf(2027)).toEqual({
      '2027-01-01': 'Nieuwjaarsdag',
      '2027-03-26': 'Goede Vrijdag',
      '2027-03-28': '1e Paasdag',
      '2027-03-29': '2e Paasdag',
      '2027-04-27': 'Koningsdag',
      '2027-05-05': 'Bevrijdingsdag',
      '2027-05-06': 'Hemelvaartsdag',
      '2027-05-16': '1e Pinksterdag',
      '2027-05-17': '2e Pinksterdag',
      '2027-12-25': '1e Kerstdag',
      '2027-12-26': '2e Kerstdag',
    });
  });

  it('moves Koningsdag to Saturday when 27 April is a Sunday', () => {
    expect(holidayName('2025-04-26')).toBe('Koningsdag');
    expect(holidayName('2025-04-27')).toBeUndefined();
    expect(holidayName('2026-04-27')).toBe('Koningsdag');
  });

  it('labels Christmas and New Year around week 53', () => {
    expect(holidayName('2026-12-25')).toBe('1e Kerstdag');
    expect(holidayName('2026-12-26')).toBe('2e Kerstdag');
    expect(holidayName('2027-01-01')).toBe('Nieuwjaarsdag');
    expect(holidayName('2026-12-28')).toBeUndefined();
    expect(holidayName('2026-12-24')).toBeUndefined();
  });

  it('knows Ascension Day and Pentecost Monday of 2026', () => {
    expect(holidayName('2026-05-14')).toBe('Hemelvaartsdag');
    expect(holidayName('2026-05-25')).toBe('2e Pinksterdag');
  });
});
