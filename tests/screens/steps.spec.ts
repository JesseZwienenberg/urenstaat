/** Someone who is not used to apps must be able to finish a week without getting stuck. */
import { readFileSync } from 'node:fs';
import { backup, expect, JANSEN, SAMPLE, SATURDAY, test, timeline } from './app';

test('the first time: name, job, week, share', async ({ app, page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: JANSEN.lat, longitude: JANSEN.lng });
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async () => undefined;
  });
  await app.open(SATURDAY);
  await app.sees('Welkom!');
  await app.tap('1. Vul je naam in');
  await page.getByLabel('Naam').fill('Jan Timmer');
  await app.tap('Opslaan');
  await app.tap('2. Zet je eerste klus erin');
  await page.getByLabel('Naam').fill('Dakkapel Jansen');
  await app.tap('Ik ben hier nu');
  await app.sees('de plek waar je nu staat');
  await page.getByLabel('Adres').first().fill('Kerkstraat 12, Amersfoort');
  await app.tap('Opslaan');
  await app.tap(/Week 47 invullen/);
  await app.importFile();
  await app.sees('Gelukt!');
  await app.tap('Verder');
  await app.tap('Verder');
  await app.tap('Verder zonder materialen');
  await app.title('Deel je urenstaat');
  // The share button is the one that is always in view.
  await expect(page.locator('footer').getByRole('button', { name: /Deel urenstaat/ })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Klaar', exact: true })).toHaveCount(0);
  await app.tap(/Deel urenstaat/);
  await app.sees('Gedeeld. Klaar is Kees.');
  await app.tap('Klaar');
  await app.sees('Je bent bij. Week 47 is gedeeld op 21 november.');
  // A shared week opens at the timesheet, and says so when something changes afterwards.
  await app.tap('Bekijk week 47');
  await app.title('Deel je urenstaat');
  await page.getByLabel(/Opmerking/).fill('Vrijdag eerder weg');
  await app.sees('Je hebt iets veranderd');
});

const weekWithNote = {
  id: '2026-W47', isoYear: 2026, isoWeek: 47, visits: [], travels: [], importedAt: null, days: {}, tools: [], note: 'x', updatedAt: 1,
};

test('hours can be filled in by hand without any job yet', async ({ app, page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 52, longitude: 5 });
  await app.open(SATURDAY, backup({ locations: [], weeks: [weekWithNote] }));
  await app.tap(/^Week 47 afmaken/);
  await app.day('2026-11-16').getByRole('button', { name: '+ Uren' }).click();
  await app.tap('+ Nieuwe klus');
  await page.getByLabel('Naam').fill('Schuur Bakker');
  await app.tap('Ik ben hier nu');
  await app.sees('de plek waar je nu staat');
  await app.tap('Opslaan');
  await app.title('Controleer je uren');
  await expect(app.day('2026-11-16').getByText('Schuur Bakker (geen werknummer)')).toBeVisible();
  await app.sees('Totaal: 8 uur');
});

test('on Monday the app starts with last week', async ({ app }) => {
  await app.open('2026-11-23T08:00:00+01:00', backup());
  await app.sees(/Week 47 invullen/);
  await app.sees(/Week 48 invullen/);
});

test('a new phone: put the backup back from the welcome screen', async ({ app, page }) => {
  await app.open(SATURDAY);
  await app.tap('Ik heb een back-up');
  await expect(page.getByText('Kies back-up')).toBeInViewport();
  await page.locator('input[type=file]').setInputFiles({
    name: 'uurwerk-backup.txt', mimeType: 'text/plain', buffer: Buffer.from(JSON.stringify(backup())),
  });
  await app.tap('Ja, zet terug');
  await app.sees('Back-up teruggezet.');
  await page.goBack();
  await app.sees(/Week 47 invullen/);
});

test('a file without work for the chosen week says so, and offers the right week', async ({ app, page }) => {
  const file = JSON.parse(readFileSync(SAMPLE, 'utf8'));
  file.semanticSegments.push({
    startTime: '2026-11-22T23:30:00+01:00',
    endTime: '2026-11-23T07:05:00+01:00',
    visit: { topCandidate: { semanticType: 'HOME', placeLocation: { latLng: '52.0907°, 5.1214°' } } },
  });
  await app.open('2026-11-23T08:00:00+01:00', backup());
  await app.tap('Andere week kiezen');
  await app.tap('Later');
  await app.tap('Verder');
  await app.importFile({ name: 't.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await app.sees('In dit bestand staat geen werk voor week 48.');
  await expect(page.getByText('Gelukt!')).toHaveCount(0);
  await app.tap('Vul week 47 in');
  await app.title('Controleer je uren');
  await app.sees('Totaal: 40 uur');
});

test('one file can fill the other weeks in it too', async ({ app }) => {
  await app.open(SATURDAY, backup());
  await app.tap(/Week 47 invullen/);
  await app.importFile();
  await app.sees(/ook werk voor/);
  await app.tap('Vul die week ook in');
  await app.sees(/Week 46 is ook ingevuld/);
  expect(Object.values((await app.week('2026-W46'))!.days).flatMap((d) => d.entries)).toHaveLength(1);
});

test('looking at a week leaves nothing behind, and a week can be deleted and put back', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.tap('Andere week kiezen');
  await app.tap('Later');
  await app.tap('Verder');
  await app.tap('Zelf invullen');
  for (let i = 0; i < 3; i++) await page.goBack();
  await expect(page.getByRole('button', { name: 'maandag, 8 uur' })).toHaveCount(0);
  await app.fillWeek();
  await page.getByText('Meer', { exact: true }).click();
  await app.tap('Verwijder deze week');
  await app.tap('Ja, verwijder deze week');
  await app.title('Uurwerk');
  await expect(page.getByRole('button', { name: 'maandag, 8 uur' })).toHaveCount(0);
  await app.tap('Zet terug');
  await expect(page.getByRole('button', { name: 'maandag, 8 uur' })).toBeVisible();
});

test('an hour line that was removed by accident can be put back', async ({ app }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await app.tap(/Haal 2026-014 .* weg/);
  await app.sees('Totaal: 32 uur');
  await app.tap('Zet terug');
  await app.sees('Totaal: 40 uur');
});

test('hours can be picked from a list in one go', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await page.getByRole('combobox', { name: /^Uren 2026-014/ }).first().selectOption('3');
  await app.sees('Totaal: 35 uur');
});

test('materials: clear messages, nothing dropped silently', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await app.tap('Verder');
  const name = page.getByLabel('Materiaal', { exact: true });
  await app.tap('Toevoegen');
  await app.inView('Vul eerst in welk materiaal het is.');
  await name.fill('Houtlijm');
  await app.tap('Toevoegen');
  await app.inView('Kies eerst voor welke klus het is.');
  await page.getByLabel('Hoeveelheid (hoeft niet)').fill('2 flessen');
  await page.getByLabel('Voor welke klus?').selectOption('A');
  await app.tap('Toevoegen');
  await app.inView('✓ 2 flessen Houtlijm toegevoegd bij 2026-014 · Dakkapel Jansen.');
  await name.fill('houtlijm');
  await app.tap('Toevoegen');
  await app.inView(/Houtlijm staat al bij/);
  await name.fill('Gips');
  await app.tap('Verder');
  await app.sees('“Gips” staat er nog niet bij');
  await app.tap('Terug om het toe te voegen');
  await app.title('Materialen');
  await expect(name).toHaveValue('Gips');
  await app.tap('Toevoegen');
  // Moving a line to another job.
  await app.tap('Wijzig', 1);
  await page.getByLabel('Voor welke klus?').nth(1).selectOption('B');
  await expect(page.locator('li', { hasText: 'Gips' }).getByText('2026-017 · Kozijnen De Vries', { exact: true }).first()).toBeVisible();
});

test('the back button of the phone closes the scanner, not the screen', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await app.tap('Verder');
  await page.getByLabel('Materiaal', { exact: true }).fill('Half ingevuld');
  await app.tap('Scan barcode');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await app.title('Materialen');
  await expect(page.getByLabel('Materiaal', { exact: true })).toHaveValue('Half ingevuld');
  // Typing a code instead of scanning it.
  await app.tap('Scan barcode');
  await page.getByLabel('Lukt scannen niet? Typ de code').fill('2000000010496');
  await app.tap('OK');
  await app.sees('Houtlijm D3, 750 ml');
  await app.title('Materialen');
});

test('leaving a half-filled job asks first', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.tap('Klussen');
  await app.tap('+ Nieuwe klus');
  await page.getByLabel('Naam').fill('Belangrijk');
  await page.goBack();
  await app.sees('Klus nog niet opgeslagen');
  await app.tap('Hier blijven');
  await expect(page.getByLabel('Naam')).toHaveValue('Belangrijk');
  await app.tap('Terug');
  await app.tap('Weggaan zonder opslaan');
  await app.title('Klussen');
  await page.goBack();
  await app.title('Uurwerk');
});

test('a day at an unknown place becomes a job in a few taps', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.tap(/Week 47 invullen/);
  await app.importFile(timeline([
    ['2026-11-16', '08:00', '16:00', 52.5, 5.5],
    ['2026-11-17', '08:00', '16:00', 52.5, 5.5],
  ]));
  await app.sees('Geen van je klussen gevonden.');
  await app.tap('Verder');
  await app.sees('Je was ook op 1 andere plek');
  await app.tap('Ja, maak er een klus van');
  await page.getByLabel('Naam').fill('Nieuwe klant');
  await app.tap('Opslaan');
  await app.title('Controleer je uren');
  await app.sees('Totaal: 16 uur');
});

test('materials are taken over from the last week that had any', async ({ app }) => {
  const usage = { id: 'u', toolId: 't', locationId: 'A', amount: '3', dates: [] };
  await app.open(SATURDAY, backup({
    tools: [{ id: 't', name: 'Houtlijm', description: '' }],
    weeks: [{ ...weekWithNote, id: '2026-W44', isoWeek: 44, note: undefined, tools: [usage] }],
  }));
  await app.fillWeek();
  await app.tap('Verder');
  await app.tap('Neem materialen over van week 44');
  await app.sees('Dit staat erbij (1)');
});

test('a shared Timeline file goes into the week he picks', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await page.evaluate(async (text) => {
    const cache = await caches.open('urenstaat-share');
    await cache.put(new URL('./shared-timeline', document.baseURI).href, new Response(text));
  }, readFileSync(SAMPLE, 'utf8'));
  await page.goto('/?shared=1');
  await app.sees('Je Tijdlijn-bestand is binnen.');
  await app.tap(/Week 47 invullen/);
  await app.sees('Gelukt!');
});

test('backup: reminds, confirms, and stays quiet afterwards', async ({ app, page }) => {
  const weeks = [46, 47].map((n) => ({ ...weekWithNote, id: `2026-W${n}`, isoWeek: n }));
  await app.open(SATURDAY, backup({ weeks }));
  await app.sees('Tijd voor een back-up');
  const download = page.waitForEvent('download');
  await app.tap('Maak back-up');
  expect((await download).suggestedFilename()).toBe('uurwerk-backup-2026-11-21.json');
  await app.sees(/Back-up gemaakt/);
  await page.reload();
  await app.title('Uurwerk');
  await expect(page.getByText('Tijd voor een back-up')).toHaveCount(0);
});

/** Small and ordinary phones, ordinary and large letters, and Chrome zoomed to 130% (that makes the page smaller). */
const SIZES = [
  { width: 360, height: 740, letters: 18 },
  { width: 320, height: 740, letters: 18 },
  { width: 360, height: 740, letters: 24 },
  { width: 277, height: 569, letters: 18 },
];
for (const { width, height, letters } of SIZES) {
  // The second font is much wider than the one on most phones.
  for (const font of ['Roboto', 'DejaVu Sans']) {
    test(`nothing runs out of its box (${width} x ${height}, ${letters} px ${font})`, async ({ app, page }) => {
      await page.setViewportSize({ width, height });
      await app.open(SATURDAY, backup());
      await page.addStyleTag({ content: `html { font-size: ${letters}px !important; } body { font-family: '${font}', sans-serif !important; }` });
      const check = async (where: string) =>
        expect(
          await page.evaluate(() => [
            ...(document.documentElement.scrollWidth > innerWidth ? ['page'] : []),
            ...[...document.querySelectorAll('button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText),
          ]),
          where,
        ).toEqual([]);
      await check('home');
      await app.fillWeek();
      await check('hours');
      await app.tap('Verder');
      await check('materials');
      await page.getByLabel('Materiaal', { exact: true }).fill('Spaanplaatschroeven');
      await page.getByLabel('Hoeveelheid (hoeft niet)').fill('2 doos');
      await page.getByLabel('Voor welke klus?').selectOption('A');
      await app.tap('Toevoegen');
      await app.sees(/toegevoegd/);
      await check('materials, one added');
      await app.tap('Verder');
      await app.title('Deel je urenstaat');
      await check('document');
      if (letters === 18 && width >= 320) {
        for (const table of await page.locator('table').all()) {
          expect(await table.evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
        }
      }
    });
  }
}
