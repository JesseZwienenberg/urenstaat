/** IndexedDB storage. Everything stays on the phone. */
import { openDB, type IDBPDatabase } from 'idb';
import {
  DEFAULT_SETTINGS,
  type BackupFile,
  type MarkedPlace,
  type Settings,
  type Tool,
  type WeekRecord,
  type WorkLocation,
} from '../types';

const DB_NAME = 'urenstaat';
const STORES = ['settings', 'locations', 'places', 'tools', 'weeks'] as const;

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(DB_NAME, 2, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore('settings');
        database.createObjectStore('locations', { keyPath: 'id' });
        database.createObjectStore('tools', { keyPath: 'id' });
        database.createObjectStore('weeks', { keyPath: 'id' });
      }
      if (oldVersion < 2) database.createObjectStore('places', { keyPath: 'id' });
    },
    // Android can close the database behind the app's back: open it again next time.
    terminated() {
      dbPromise = null;
    },
  });
  // A failed attempt is not kept, so "Probeer opnieuw" really tries again.
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

export interface AllData {
  settings: Settings;
  locations: WorkLocation[];
  places: MarkedPlace[];
  tools: Tool[];
  weeks: WeekRecord[];
}

export async function loadAll(): Promise<AllData> {
  const database = await db();
  const [settings, locations, places, tools, weeks] = await Promise.all([
    database.get('settings', 'main'),
    database.getAll('locations'),
    database.getAll('places'),
    database.getAll('tools'),
    database.getAll('weeks'),
  ]);
  return { settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}) }, locations, places, tools, weeks };
}

export async function putSettings(settings: Settings) {
  await (await db()).put('settings', settings, 'main');
}
export async function putLocation(location: WorkLocation) {
  await (await db()).put('locations', location);
}
export async function removeLocation(id: string) {
  await (await db()).delete('locations', id);
}
export async function putPlace(place: MarkedPlace) {
  await (await db()).put('places', place);
}
export async function removePlace(id: string) {
  await (await db()).delete('places', id);
}
export async function putTool(tool: Tool) {
  await (await db()).put('tools', tool);
}
export async function removeTool(id: string) {
  await (await db()).delete('tools', id);
}
export async function putWeek(week: WeekRecord) {
  await (await db()).put('weeks', week);
}
export async function removeWeek(id: string) {
  await (await db()).delete('weeks', id);
}

/** Replaces everything in the database with the contents of a backup. */
export async function restoreAll(data: AllData) {
  const database = await db();
  const tx = database.transaction([...STORES], 'readwrite');
  await Promise.all(STORES.map((name) => tx.objectStore(name).clear()));
  await tx.objectStore('settings').put(data.settings, 'main');
  for (const item of data.locations) await tx.objectStore('locations').put(item);
  for (const item of data.places) await tx.objectStore('places').put(item);
  for (const item of data.tools) await tx.objectStore('tools').put(item);
  for (const item of data.weeks) await tx.objectStore('weeks').put(item);
  await tx.done;
}

export function makeBackup(data: AllData): BackupFile {
  return { app: 'urenstaat', version: 1, exportedAt: new Date().toISOString(), ...data };
}

/** Reads a backup file. Throws an Error with a Dutch message if it is not one. */
export function parseBackup(text: string): AllData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Dit bestand kan niet worden gelezen. Kies een back-up van Uurwerk.');
  }
  const backup = parsed as Partial<BackupFile> | null;
  if (
    !backup ||
    backup.app !== 'urenstaat' ||
    !Array.isArray(backup.locations) ||
    !Array.isArray(backup.tools) ||
    !Array.isArray(backup.weeks)
  ) {
    throw new Error('Dit is geen back-up van Uurwerk.');
  }
  return {
    settings: { ...DEFAULT_SETTINGS, ...(backup.settings ?? {}) },
    locations: backup.locations,
    places: Array.isArray(backup.places) ? backup.places : [],
    tools: backup.tools,
    weeks: backup.weeks,
  };
}
