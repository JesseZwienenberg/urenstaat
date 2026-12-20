import { describe, expect, it } from 'vitest';
import {
  barcodeKey,
  CATALOG,
  cleanBarcode,
  codeToLink,
  ean13CheckDigit,
  findByBarcode,
  isEan13,
  matchBarcode,
} from '../src/lib/barcode';
import type { Tool } from '../src/types';

const tools: Tool[] = [
  { id: 'a', name: 'Houtlijm', description: '', barcode: '8710000000012' },
  { id: 'b', name: 'Kitspuit', description: '' },
  { id: 'c', name: 'Hoekanker', description: '', barcode: 'WP-2001' },
  { id: 'd', name: 'Tape', description: '', barcode: '012345678905' },
];

describe('barcodes', () => {
  it('works out the EAN-13 check digit', () => {
    expect(ean13CheckDigit('871234567890')).toBe(6);
    expect(isEan13('8712345678906')).toBe(true);
    expect(isEan13('8712345678905')).toBe(false);
    expect(isEan13('WP-1001')).toBe(false);
  });

  it('ignores spaces, case and leading zeros when comparing', () => {
    expect(cleanBarcode(' 87 1000 0000012 ')).toBe('8710000000012');
    expect(barcodeKey('wp-2001')).toBe('WP-2001');
    expect(findByBarcode(tools, ' wp-2001')?.id).toBe('c');
    // A 12-digit UPC code is also read as 13 digits with a 0 in front.
    expect(findByBarcode(tools, '0012345678905')?.id).toBe('d');
    expect(findByBarcode(tools, '8710000000013')).toBeUndefined();
    expect(findByBarcode(tools, '')).toBeUndefined();
    expect(barcodeKey('000')).toBe('0');
  });

  it('looks in his own list before the built-in list', () => {
    const first = CATALOG[0];
    expect(matchBarcode(tools, '8710000000012')).toEqual({ kind: 'own', tool: tools[0] });
    expect(matchBarcode(tools, first.barcode)).toEqual({ kind: 'catalog', item: first });
    const linked = [...tools, { id: 'e', name: 'Eigen naam', description: '', barcode: first.barcode }];
    expect(matchBarcode(linked, first.barcode)).toMatchObject({ kind: 'own', tool: { id: 'e' } });
    expect(matchBarcode(tools, '9999999999999')).toEqual({ kind: 'unknown' });
  });

  it('decides what Toevoegen does with a scanned code', () => {
    const appelmoes: Tool = { id: 'f', name: 'Appelmoes', description: '' };
    const list = [...tools, appelmoes];
    // A new material, or one without a code yet, gets the code.
    expect(codeToLink(list, undefined, '8718452123457')).toEqual({ action: 'link', code: '8718452123457' });
    expect(codeToLink(list, appelmoes, '8718452123457')).toEqual({ action: 'link', code: '8718452123457' });
    // Nothing scanned, or the code belongs to a material already (this one or another).
    expect(codeToLink(list, appelmoes, undefined)).toEqual({ action: 'none' });
    expect(codeToLink(list, tools[0], '8710000000012')).toEqual({ action: 'none' });
    expect(codeToLink(list, appelmoes, '8710000000012')).toEqual({ action: 'none' });
    // The material has a different code: that one is kept.
    expect(codeToLink(list, tools[0], '8718452123457')).toEqual({ action: 'has-other', current: '8710000000012' });
  });

  it('has a built-in list without mistakes', () => {
    expect(CATALOG.length).toBeGreaterThan(0);
    const keys = CATALOG.map((item) => barcodeKey(item.barcode));
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(CATALOG.map((item) => item.name)).size).toBe(CATALOG.length);
    for (const item of CATALOG) {
      expect(item.name.trim()).not.toBe('');
      expect(item.barcode).toBe(cleanBarcode(item.barcode));
      // A code of 13 digits must be a correct EAN-13, or a scanner refuses it.
      if (/^\d{13}$/.test(item.barcode)) expect(isEan13(item.barcode), item.barcode).toBe(true);
    }
  });
});
