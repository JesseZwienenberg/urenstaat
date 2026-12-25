/** Using the app every day: a few taps per day, and one timesheet at the end of the week. */
import { backup, expect, test, type App } from './app';

const at = (day: string, time = '16:30') => new Date(`${day}T${time}:00+01:00`);

/** The next day: the app is opened again. */
async function next(app: App, day: string) {
  await app.page.clock.setFixedTime(at(day));
  await app.page.reload();
  await app.title('Uurwerk');
}
const rows = (app: App) => app.page.locator('table').first().getByRole('row').allInnerTexts();

test('a whole week, day by day', async ({ app, page }) => {
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async () => undefined;
  });
  await app.open('2026-11-16T16:30:00+01:00', backup());
  // Monday: choose the job once.
  await app.sees('Waar heb je vandaag gewerkt?');
  await app.tap('Vul vandaag in');
  await app.title('Maandag 16 november');
  await app.tap(/2026-014/);
  await app.sees('8 uur');
  await app.tap('+ Materiaal');
  await expect(page.getByLabel('Voor welke klus?')).toHaveValue('A');
  await page.getByLabel('Materiaal', { exact: true }).fill('Schroeven');
  await page.getByLabel('Hoeveelheid (hoeft niet)').fill('2 doos');
  await app.tap('Toevoegen');
  await app.tap('Klaar');
  await app.sees('2 doos Schroeven');
  await app.tap('Klaar');
  await app.sees('✓ Vandaag is ingevuld');

  // Tuesday: one tap.
  await next(app, '2026-11-17');
  await app.tap(/^Net als gisteren/);
  await app.sees('✓ Vandaag is ingevuld');
  await expect(page.getByRole('button', { name: 'dinsdag, 8 uur' })).toBeVisible();

  // Wednesday: two jobs on one day.
  await next(app, '2026-11-18');
  await app.tap(/^Net als gisteren/);
  await app.tap('Wijzig');
  await app.tap('+ Nog een klus');
  await app.tap(/2026-017/);
  await app.sees('De dag is verdeeld over je klussen.');
  await expect(page.getByRole('combobox', { name: /^Uren 2026-014/ })).toHaveValue('4');
  await expect(page.getByRole('combobox', { name: /^Uren 2026-017/ })).toHaveValue('4');

  // Thursday is forgotten; on Friday the app points that out.
  await next(app, '2026-11-20');
  await app.sees('Donderdag is nog leeg');
  await app.tap('donderdag, nog leeg');
  await app.title('Donderdag 19 november');
  await app.tap('Ik was vrij');
  await app.tap('Klaar');
  await expect(page.getByText(/nog leeg\. Tik/)).toHaveCount(0);
  await app.tap('Iets anders');
  await app.tap(/2026-017/);
  await app.tap('Klaar');
  await app.sees('32 uur + 8 vrij');

  // The week is complete: straight to sharing.
  await app.tap(/^Week 47 delen/);
  await app.title('Deel je urenstaat');
  await expect(page.getByText('Klopt dit?')).toHaveCount(0);
  expect(await rows(app)).toHaveLength(1 + 6 + 2);
  await app.tap(/Deel urenstaat/);
  await app.sees('Gedeeld. Klaar is Kees.');
  await app.tap('Klaar');
  await app.sees('Je bent bij.');
});

test('on Monday "Net als vrijdag", and last week can still be shared', async ({ app }) => {
  const day = { date: '2026-11-20', manual: true, entries: [{ locationId: 'A', hours: 8, measuredMinutes: 0 }] };
  const week = {
    id: '2026-W47', isoYear: 2026, isoWeek: 47, visits: [], travels: [], importedAt: null, tools: [], tracked: true, updatedAt: 1,
    days: Object.fromEntries(['16', '17', '18', '19', '20'].map((d) => [`2026-11-${d}`, { ...day, date: `2026-11-${d}` }])),
  };
  await app.open('2026-11-23T16:30:00+01:00', backup({ weeks: [week] }));
  await app.sees(/Week 47 delen/);
  await app.tap(/^Net als vrijdag/);
  await app.sees('✓ Vandaag is ingevuld');
  await app.tap('Zet terug');
  await app.sees('Waar heb je vandaag gewerkt?');
});

test('last week does not get in the way once this week was started day by day', async ({ app, page }) => {
  await app.open('2026-11-16T16:30:00+01:00', backup());
  await expect(page.getByRole('button', { name: /^Week 46 invullen/ })).toBeVisible();
  await app.tap('Vul vandaag in');
  await app.tap(/2026-014/);
  await app.tap('Klaar');
  await app.sees('✓ Vandaag is ingevuld');
  await expect(page.getByRole('button', { name: /^Week 46/ })).toHaveCount(0);
});

test('the start screen moves on to the new day when the app stayed open', async ({ app, page }) => {
  await app.open('2026-11-16T16:30:00+01:00', backup());
  await app.sees('maandag 16 november');
  await page.clock.setFixedTime(at('2026-11-17'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await app.sees('dinsdag 17 november');
});

test('the Timeline afterwards: own days stay, differences are pointed out once', async ({ app, page }) => {
  await app.open('2026-11-16T16:30:00+01:00', backup());
  await app.tap('Vul vandaag in');
  await app.tap(/2026-017/); // The Timeline has 2026-014 on Monday.
  await next(app, '2026-11-21');
  await app.tap(/^Week 47 afmaken/);
  await app.tap('Haal mijn uren op');
  await app.importFile();
  await app.sees(/zegt je Tijdlijn iets anders/);
  await app.tap('Verder');
  const monday = app.day('2026-11-16');
  await expect(monday.getByText('2026-017 · Kozijnen De Vries', { exact: true })).toBeVisible();
  await app.sees('Totaal: 40 uur');
  await monday.getByRole('button', { name: 'Nee, laat het zo' }).click();
  await expect(monday.getByText('Je Tijdlijn zegt iets anders')).toHaveCount(0);
  // The same file again does not ask again.
  await page.getByText('Meer', { exact: true }).click();
  await app.tap('Haal mijn uren opnieuw op');
  await app.importFile();
  await app.sees('Gelukt!');
  await expect(page.getByText(/zegt je Tijdlijn iets anders/)).toHaveCount(0);
  await app.tap('Verder');
  await monday.getByRole('button', { name: 'Zet de uren uit je Tijdlijn terug' }).click();
  await expect(monday.getByText('2026-014 · Dakkapel Jansen', { exact: true })).toBeVisible();
});

test('the same material on another day is added up', async ({ app, page }) => {
  await app.open('2026-11-16T16:30:00+01:00', backup());
  await app.tap('Vul vandaag in');
  await app.tap(/2026-014/);
  for (const amount of ['2 doos', '1 doos']) {
    await app.tap(/Materiaal/);
    await page.getByLabel('Materiaal', { exact: true }).fill('Schroeven');
    await page.getByLabel('Hoeveelheid (hoeft niet)').fill(amount);
    await app.tap('Toevoegen');
    await app.sees(/^✓/);
    await app.tap('Klaar');
  }
  await app.sees('3 doos Schroeven');
});

test('a public holiday is not asked for', async ({ app, page }) => {
  await app.open('2026-12-25T12:00:00+01:00', backup());
  await app.sees('1e Kerstdag');
  await expect(page.getByText('Waar heb je vandaag gewerkt?')).toHaveCount(0);
  await app.tap('Toch gewerkt? Vul in');
  await app.title('Vrijdag 25 december');
});
