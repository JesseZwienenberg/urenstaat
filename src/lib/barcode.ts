/** Barcodes on materials: comparing scanned codes, and the built-in list of known codes. */
import catalogData from '../data/catalog.json';
import type { Tool } from '../types';

export interface CatalogItem {
  barcode: string;
  name: string;
}

/**
 * Codes that are known before he has scanned anything himself.
 * The list in src/data/catalog.json is MADE UP for testing; replace it with the workshop's real list.
 */
export const CATALOG: readonly CatalogItem[] = catalogData;

/** What is stored and shown: the code as printed, without spaces around or inside it. */
export function cleanBarcode(code: string): string {
  return code.replace(/\s+/g, '');
}

/**
 * The form used for comparing two codes. Upper case, and for codes of digits only without
 * leading zeros: one scanner reads a 12-digit UPC code as it is, another as 13 digits with a 0 in front.
 */
export function barcodeKey(code: string): string {
  const cleaned = cleanBarcode(code).toUpperCase();
  return /^\d+$/.test(cleaned) ? cleaned.replace(/^0+(?=\d)/, '') : cleaned;
}

export function findByBarcode<T extends { barcode?: string }>(items: readonly T[], code: string): T | undefined {
  const key = barcodeKey(code);
  return key === '' ? undefined : items.find((item) => item.barcode && barcodeKey(item.barcode) === key);
}

/** The last digit of an EAN-13 code, worked out from the first twelve. */
export function ean13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function isEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code) === Number(code[12]);
}

export type ScanMatch =
  /** A material in his own list has this code. */
  | { kind: 'own'; tool: Tool }
  /** The built-in list knows the code; the material is not linked to it in his own list yet. */
  | { kind: 'catalog'; item: CatalogItem }
  | { kind: 'unknown' };

/**
 * What "Toevoegen" does with a scanned code for the material he adds (`material` is undefined
 * for a new one): store it with the material, nothing (no code, or a material in his list has it
 * already), or nothing because the material already has a different code.
 */
export function codeToLink(
  tools: readonly Tool[],
  material: Tool | undefined,
  code: string | undefined,
): { action: 'link'; code: string } | { action: 'none' } | { action: 'has-other'; current: string } {
  if (!code || findByBarcode(tools, code)) return { action: 'none' };
  if (material?.barcode) return { action: 'has-other', current: material.barcode };
  return { action: 'link', code };
}

/** Looks a scanned code up: his own list first, then the built-in list. */
export function matchBarcode(tools: readonly Tool[], code: string, catalog = CATALOG): ScanMatch {
  const tool = findByBarcode(tools, code);
  if (tool) return { kind: 'own', tool };
  const item = findByBarcode(catalog, code);
  return item ? { kind: 'catalog', item } : { kind: 'unknown' };
}
