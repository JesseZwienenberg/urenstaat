/** When to remind him of a backup, and making one. */
import type { Settings, WeekRecord } from '../types';
import { makeBackup, type AllData } from './db';
import { canShareFile, downloadFile, shareFile } from './device';
import { todayKey } from './tz';
import { isEmptyWeek } from './week-status';

const DAY = 86_400_000;
const REMIND_AFTER = 30 * DAY;
const SNOOZE = 7 * DAY;

/**
 * Whether to remind him: more than a month since the last backup, or never one while there
 * are at least two weeks to lose. "Later" gives a week of rest.
 */
export function backupDue(settings: Settings, weeks: WeekRecord[], now: number): boolean {
  if (weeks.filter((w) => !isEmptyWeek(w)).length < 2) return false;
  if (settings.backupSnoozedAt && now - settings.backupSnoozedAt < SNOOZE) return false;
  return now - (settings.lastBackupAt ?? 0) > REMIND_AFTER;
}

/**
 * Makes the backup file and offers it to share, so it does not stay on this phone only.
 * Android does not share .json files, but does share the same thing as .txt.
 */
export async function makeAndShareBackup(data: AllData): Promise<'shared' | 'saved' | 'cancelled'> {
  const text = JSON.stringify(makeBackup(data));
  const name = `uurwerk-backup-${todayKey()}`;
  const json = new File([text], `${name}.json`, { type: 'application/json' });
  const plain = new File([text], `${name}.txt`, { type: 'text/plain' });
  const file = [json, plain].find(canShareFile);
  if (file) {
    try {
      return (await shareFile(file)) ? 'shared' : 'cancelled';
    } catch {
      // Refused by the phone: save it instead.
    }
  }
  downloadFile(json);
  return 'saved';
}
