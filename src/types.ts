/** App-wide data types. Everything here is stored in IndexedDB on the phone. */

export interface Settings {
  name: string;
  company: string;
  /** Hours in a normal workday (steps of half an hour). */
  normHours: number;
  /** Stays shorter than this are ignored. */
  minStayMinutes: number;
  /** Only time between these hours (Amsterdam clock) counts as work. 6.5 is 06:30. */
  workStartHour: number;
  workEndHour: number;
  /** When the last backup was made, and when he tapped "Later" on the reminder (epoch ms). */
  lastBackupAt?: number;
  backupSnoozedAt?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  company: '',
  normHours: 8,
  minStayMinutes: 15,
  workStartHour: 6,
  workEndHour: 17,
};

export interface WorkLocation {
  id: string;
  /** Job number. Empty while it is not known yet; unique when filled in. */
  werknummer: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radius: number;
  /** Finished ("Klus is klaar"): no longer offered, but saved weeks keep its hours. */
  archived: boolean;
  /** The day it was finished (yyyy-MM-dd). Stays up to and including that day still count for it. */
  archivedOn?: string;
  /**
   * Always "regie": the client pays per hour. Hours are the measured time rounded up to a
   * half hour, also outside working hours. Missing in data saved before regie existed.
   */
  regie?: boolean;
}

export const DEFAULT_RADIUS = 150;

/**
 * A regularly visited place that is not a job.
 * - "private" (home, sports club): never counts, and is hidden from "Onbekende plekken".
 * - "work" (builders' merchant, workshop): counts as work for the next job visited that day.
 */
export interface MarkedPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius: number;
  kind: 'private' | 'work';
}

export const PLACE_RADIUS = 100;

export interface Tool {
  id: string;
  name: string;
  description: string;
  /** The code on the sticker, for scanning. Missing when the material has none (yet). */
  barcode?: string;
  /** Taken off his list, but still used in a saved week. Never offered, only shown in those weeks. */
  removed?: boolean;
}

/** A stay at one place, taken from the Timeline export. Times are epoch milliseconds. */
export interface Visit {
  startMs: number;
  endMs: number;
  lat: number;
  lng: number;
  /** Name of the place, when the export has one (or says it is home or work). */
  name?: string;
  /** Address of the place, when the export has one. */
  address?: string;
}

/** A stretch of travel between two places, taken from the Timeline export. */
export interface Travel {
  startMs: number;
  endMs: number;
}

export interface HourEntry {
  locationId: string;
  /** Hours written on the timesheet, in steps of half an hour. */
  hours: number;
  /** Time at the location plus travel towards it, from the Timeline. 0 for manual entries. */
  measuredMinutes: number;
  /**
   * The part of `hours` that is regie, for a location that is only partly regie.
   * On the timesheet it gets its own row with "(regie)" after the address.
   */
  regieHours?: number;
}

export interface DayRecord {
  /** yyyy-MM-dd in Europe/Amsterdam. */
  date: string;
  entries: HourEntry[];
  /** True once he changed or confirmed the day by hand; a new import then leaves it alone. */
  manual: boolean;
  /** Hours off (vrij). Not work: counted apart from the hours in `entries`. */
  offHours?: number;
  /** Filled in by hand, while a Timeline that came later has other jobs for it. Goes away once he answers. */
  differs?: boolean;
  /** The jobs the Timeline had when he last changed or confirmed the day, so it is not asked twice. */
  settledFor?: string;
  /** A weekend day he said he did not work on: not shown, and not suggested again. */
  skipped?: boolean;
}

export interface ToolUsage {
  id: string;
  toolId: string;
  locationId: string;
  /** Free text, e.g. "3" or "12 m". Missing in data saved before amounts existed. */
  amount?: string;
  /** Booked on regie: on the timesheet the row gets "(regie)" after the address. */
  regie?: boolean;
  /** Optional: yyyy-MM-dd dates within the week. */
  dates: string[];
}

export interface WeekRecord {
  /** e.g. "2026-W47". */
  id: string;
  isoYear: number;
  isoWeek: number;
  /** Timeline data for this week only (plus the day before, for travel on Monday morning). */
  visits: Visit[];
  travels: Travel[];
  importedAt: number | null;
  days: Record<string, DayRecord>;
  tools: ToolUsage[];
  /** Free text printed at the bottom of the timesheet. Missing in data saved before notes existed. */
  note?: string;
  /** When the timesheet was last shared or saved to the phone. */
  sharedAt?: number;
  sharedHow?: 'shared' | 'saved';
  /** What was on it then (see weekSignature), to notice changes made afterwards. */
  sharedAs?: string;
  /** True for weeks saved since the app remembers what was shared. Without it the status is not known. */
  tracked?: boolean;
  updatedAt: number;
}

export interface BackupFile {
  app: 'urenstaat';
  version: 1;
  exportedAt: string;
  settings: Settings;
  locations: WorkLocation[];
  /** Missing in backups made before marked places existed. */
  places?: MarkedPlace[];
  tools: Tool[];
  weeks: WeekRecord[];
}
