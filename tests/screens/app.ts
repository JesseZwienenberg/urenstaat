/** Helpers for the screen tests: opening the app on a given day, with given data. */
import { fileURLToPath } from 'node:url';
import { test as base, expect, type Page } from '@playwright/test';
import type { WeekRecord, WorkLocation } from '../../src/types';

export const SAMPLE = fileURLToPath(new URL('../fixtures/sample-timeline.json', import.meta.url));
/** The Saturday of week 47, the week the sample Timeline is about. */
export const SATURDAY = '2026-11-21T12:00:00+01:00';

export const job = (id: string, werknummer: string, name: string, address: string, lat: number, lng: number): WorkLocation => ({
  id, werknummer, name, address, lat, lng, radius: 150, archived: false,
});
export const JANSEN = job('A', '2026-014', 'Dakkapel Jansen', 'Kerkstraat 12, Amersfoort', 52.1561, 5.3878);
export const DE_VRIES = job('B', '2026-017', 'Kozijnen De Vries', 'Dorpsstraat 3, Nieuwegein', 52.0116, 5.045);

export const backup = (extra: object = {}) => ({
  app: 'urenstaat',
  version: 1,
  exportedAt: '',
  settings: { name: 'Jan Timmer', company: '', normHours: 8, minStayMinutes: 15, workStartHour: 6, workEndHour: 17 },
  locations: [JANSEN, DE_VRIES],
  places: [],
  tools: [],
  weeks: [],
  ...extra,
});

/** A Timeline file with stays: [day, from, to, lat, lng]. */
export function timeline(stays: [string, string, string, number, number][]) {
  const semanticSegments = stays.map(([day, from, to, lat, lng]) => ({
    startTime: `${day}T${from}:00+01:00`,
    endTime: `${day}T${to}:00+01:00`,
    visit: { hierarchyLevel: 0, topCandidate: { placeLocation: { latLng: `${lat}°, ${lng}°` } } },
  }));
  return { name: 'Tijdlijn.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ semanticSegments })) };
}

export class App {
  constructor(readonly page: Page) {}

  tap = (name: string | RegExp, nth = 0) => this.page.getByRole('button', { name }).nth(nth).click();
  title = (name: string) => expect(this.page.getByRole('heading', { level: 1, name })).toBeVisible();
  sees = (text: string | RegExp) => expect(this.page.getByText(text).first()).toBeVisible();
  day = (date: string) => this.page.locator(`#dag-${date}`);

  async open(now: string, data?: object) {
    await this.page.clock.setFixedTime(new Date(now));
    await this.page.goto('/');
    await this.title('Uurwerk');
    if (!data) return;
    await this.tap('Instellingen');
    await this.page.getByText('Back-up terugzetten').click();
    await this.page.locator('input[type=file]').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
    await this.tap('Ja, zet terug');
    await this.sees('Back-up teruggezet.');
    await this.page.goBack();
    await this.title('Uurwerk');
  }

  async importFile(file: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0] = SAMPLE) {
    await this.page.locator('input[type=file]').setInputFiles(file);
  }

  /** From the start screen to the checked hours of this week. */
  async fillWeek(file?: Parameters<App['importFile']>[0]) {
    await this.tap(/^Week \d+ invullen/);
    await this.importFile(file);
    await this.sees('Gelukt!');
    await this.tap('Verder');
    await this.title('Controleer je uren');
  }

  /** From the start screen to the hours of week 47, also when it is complete and opens at sharing. */
  async openHours() {
    await this.tap(/^Week 47 (afmaken|delen)/);
    await expect(this.page.locator('h1')).not.toHaveText('Uurwerk');
    if ((await this.page.locator('h1').innerText()) === 'Deel je urenstaat') await this.tap('Uren aanpassen');
    await this.title('Controleer je uren');
  }

  week = (id: string) =>
    this.page.evaluate(async (key) => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open('urenstaat');
        request.onsuccess = () => resolve(request.result);
      });
      const week = await new Promise<unknown>((resolve) => {
        const request = db.transaction('weeks').objectStore('weeks').get(key);
        request.onsuccess = () => resolve(request.result);
      });
      db.close();
      return week as WeekRecord | undefined;
    }, id);

  /** Fully on the screen, not behind the header or the buttons at the bottom. */
  async inView(text: string | RegExp) {
    const target = this.page.getByText(text).first();
    await expect(target).toBeVisible();
    await expect
      .poll(() =>
        target.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const top = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
          const bottom = document.querySelector('footer')?.getBoundingClientRect().top ?? innerHeight;
          return box.top >= top - 1 && box.bottom <= bottom + 1;
        }),
      )
      .toBe(true);
  }
}

export const test = base.extend<{ app: App }>({
  app: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await use(new App(page));
    expect(errors).toEqual([]);
  },
});
export { expect };
