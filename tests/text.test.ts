import { describe, expect, it } from 'vitest';
import { shortAddress, withoutHouseNumber } from '../src/lib/device';
import { formatRange, hourToTime, joinWords, timeToHour } from '../src/lib/format';
import { pdfText } from '../src/lib/pdf-text';

describe('text for the PDF', () => {
  it('leaves ordinary Dutch text alone', () => {
    const text = 'Één bus kit à € 4,50 – “wit”, 5 m² ½ ü';
    expect(pdfText(text)).toBe(text);
  });
  it('replaces what the font does not have', () => {
    expect(pdfText('Klaar 👍 ≥ 2 uur')).toBe('Klaar >= 2 uur');
    expect(pdfText('Łukasz Kowalczyk, Dvořák')).toBe('Lukasz Kowalczyk, Dvorák');
    expect(pdfText('cafe\u0301')).toBe('café');
    expect(pdfText('regel 1 🎉\nregel 2')).toBe('regel 1\nregel 2');
  });
});

describe('addresses', () => {
  it('writes them the way he would', () => {
    expect(shortAddress({ address: { road: 'Kerkstraat', house_number: '12', postcode: '3811 CW', city: 'Amersfoort' } })).toBe(
      'Kerkstraat 12, 3811 CW Amersfoort',
    );
    expect(shortAddress({ address: { road: 'Dorpsweg', village: 'Terwolde' } })).toBe('Dorpsweg, Terwolde');
    expect(shortAddress({ display_name: 'Ergens, Nederland', address: {} })).toBe('Ergens, Nederland');
  });
  it('takes the house number off, and nothing else', () => {
    expect(withoutHouseNumber('Kerkstraat 12a, Zutphen')).toBe('Kerkstraat, Zutphen');
    expect(withoutHouseNumber('Laan 1940-1945 8, Zwolle')).toBe('Laan 1940-1945, Zwolle');
    expect(withoutHouseNumber('Kerkstraat 12-14, Zutphen')).toBe('Kerkstraat, Zutphen');
    expect(withoutHouseNumber('Kerkstraat, Zutphen')).toBe('Kerkstraat, Zutphen');
  });
});

describe('dates and times', () => {
  it('writes a week in words', () => {
    expect(formatRange(['2026-11-16', '2026-11-22'])).toBe('16 t/m 22 november');
    expect(formatRange(['2026-12-28', '2027-01-03'])).toBe('28 december t/m 3 januari');
    expect(joinWords(['ma', 'di', 'wo'])).toBe('ma, di en wo');
    expect(joinWords(['ma'])).toBe('ma');
  });
  it('converts working hours to a time field and back', () => {
    for (const hour of [0, 6, 6.5, 16.75, 24]) expect(timeToHour(hourToTime(hour))).toBe(hour);
    expect(hourToTime(6.5)).toBe('06:30');
    expect(timeToHour('')).toBeNull();
  });
});
