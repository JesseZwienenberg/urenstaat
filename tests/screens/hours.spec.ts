/** Hours must stay right: nothing may change or get lost without him noticing. */
import { backup, DE_VRIES, expect, JANSEN, SATURDAY, test, timeline } from './app';

const hoursOf = (week: Awaited<ReturnType<import('./app').App['week']>>) =>
  Object.fromEntries(
    Object.values(week!.days).map((d) => [d.date.slice(8), d.entries.map((e) => `${e.locationId}${e.hours}`).join('+')]),
  );
const WEEK_47 = { '16': 'A8', '17': 'B4+A4', '18': 'B8', '19': 'A8', '20': 'A7+B1' };

test('finishing a job keeps its hours in saved weeks', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  expect(hoursOf(await app.week('2026-W47'))).toEqual(WEEK_47);
  await page.goBack();
  await page.goBack();
  await app.tap('Klussen');
  await app.tap('Klus is klaar');
  await app.sees(/De uren blijven bewaard/);
  await page.goBack();
  await app.tap(/^Week 47 16 t\/m 22 november/);
  await app.title('Controleer je uren');
  await app.sees('Totaal: 40 uur');
  expect(hoursOf(await app.week('2026-W47'))).toEqual(WEEK_47);
});

test('a job finished on Friday still gets its hours when the file comes on Saturday', async ({ app }) => {
  await app.open(SATURDAY, backup({ locations: [{ ...JANSEN, archived: true, archivedOn: '2026-11-20' }, DE_VRIES] }));
  await app.fillWeek();
  expect(hoursOf(await app.week('2026-W47'))).toEqual(WEEK_47);
});

test('changing the hours per workday leaves the week alone, and offers to work it out again', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await page.goBack();
  await page.goBack();
  await app.tap('Instellingen');
  await page.getByLabel('Uren per werkdag').fill('7,5');
  await page.getByLabel('Van').fill('06:30');
  await app.tap('Opslaan');
  await app.sees(/Instellingen opgeslagen/);
  await expect(page.getByLabel('Van')).toHaveValue('06:30');
  await page.goBack();
  await app.tap(/^Week 47 16 t\/m 22 november/);
  await app.sees('Totaal: 40 uur');
  await app.sees(/De uren hieronder zijn gelijk gebleven/);
  await app.tap('Reken de uren opnieuw uit');
  await app.sees('Totaal: 37,5 uur');
  await app.tap('Zet terug');
  await app.sees('Totaal: 40 uur');
});

test('a material taken off the list stays on the timesheet', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await app.tap('Verder');
  await page.getByLabel('Materiaal', { exact: true }).fill('Houtlijm');
  await page.getByLabel('Voor welke klus?').selectOption('A');
  await app.tap('Toevoegen');
  await app.sees(/Houtlijm toegevoegd/);
  for (let i = 0; i < 3; i++) await page.goBack();
  await app.tap('Materialen');
  await app.tap('Verwijder');
  await expect(page.getByText('Houtlijm', { exact: true })).toHaveCount(0);
  await page.goBack();
  await app.tap(/^Week 47 16 t\/m 22 november/);
  await app.tap('Verder');
  await app.tap('Verder');
  await expect(page.getByRole('cell', { name: 'Houtlijm' })).toBeVisible();
});

test('asks about a full day after a short visit', async ({ app }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek(timeline([['2026-11-16', '09:00', '09:25', JANSEN.lat, JANSEN.lng]]));
  await app.sees('Klopt 8 uur?');
  await app.tap('Nee, maak er 0,5 uur van');
  await app.sees('Totaal: 0,5 uur');
  await app.sees('Dit is 0,5 uur. Normaal is 8.');
});

test('reports empty workdays on the last step', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek(timeline([['2026-11-20', '08:00', '16:00', JANSEN.lat, JANSEN.lng]]));
  await app.tap('Verder');
  await app.tap('Verder zonder materialen');
  await app.sees('Op maandag, dinsdag, woensdag en donderdag staan nog geen uren.');
  await expect(page.getByRole('img', { name: 'Waterpas: niet alle dagen kloppen' })).toBeVisible();
});

test('suggests work on Saturday, and lets him say no', async ({ app, page }) => {
  const file = timeline([
    ['2026-11-20', '08:00', '16:00', JANSEN.lat, JANSEN.lng],
    ['2026-11-21', '08:00', '11:10', JANSEN.lat, JANSEN.lng],
  ]);
  await app.open(SATURDAY, backup());
  await app.fillWeek(file);
  await app.sees('Heb je zaterdag gewerkt?');
  await app.tap('Ja, zet 3,5 uur erbij');
  await app.sees('Totaal: 11,5 uur');
  await expect(app.day('2026-11-21').getByText('Normaal is')).toHaveCount(0);
  await app.day('2026-11-21').getByRole('button', { name: /Haal .* weg/ }).click();
  await app.tap('Toch niet gewerkt');
  await expect(app.day('2026-11-21')).toHaveCount(0);
  await expect(page.getByText('Heb je zaterdag gewerkt?')).toHaveCount(0);
});

test('a day off is kept apart from worked hours', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek(timeline([['2026-11-20', '08:00', '16:00', JANSEN.lat, JANSEN.lng]]));
  await app.day('2026-11-16').getByRole('button', { name: '+ Vrij' }).click();
  await app.sees('Totaal: 8 uur + 8 vrij');
  await app.tap('Verder');
  await app.tap('Verder zonder materialen');
  await expect(page.getByRole('row', { name: 'ma 16-11 Vrij 8' })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Totaal gewerkt 8' })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Totaal vrij 8' })).toBeVisible();
});

test.describe('address of a job', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/nominatim.openstreetmap.org/**', (route) => {
      const q = new URL(route.request().url()).searchParams.get('q')!;
      const hit = (road: string, city: string, lat: string, house_number?: string) => ({
        display_name: 'x', lat, lon: '6.2', address: { road, house_number, city },
      });
      if (q.startsWith('Nieuwbouwlaan 9')) return route.fulfill({ json: [] });
      if (q.startsWith('Nieuwbouwlaan')) return route.fulfill({ json: [hit('Nieuwbouwlaan', 'Almere', '52.4')] });
      return route.fulfill({ json: [hit('Molenweg', 'Zutphen', '52.14', '99')] });
    });
  });

  test('a changed address asks what to do with the place', async ({ app, page }) => {
    await app.open(SATURDAY, backup());
    await app.tap('Klussen');
    await app.tap('Wijzig');
    await page.getByLabel('Adres').first().fill('Molenweg 99, Zutphen');
    await app.tap('Opslaan');
    await app.inView('Je hebt het adres veranderd.');
    await app.tap('Het is een andere plek: zoek op');
    await app.tap('Molenweg 99, Zutphen');
    await app.title('Klussen');
    await app.tap('Wijzig');
    await app.sees('Molenweg 99, Zutphen');
    await expect(page.getByRole('link', { name: 'Bekijk op de kaart' })).toHaveAttribute('href', /52\.140000,6\.200000/);
  });

  test('saving a new job looks the address up, and shows what was found', async ({ app, page }) => {
    await app.open(SATURDAY, backup());
    await app.tap('Klussen');
    await app.tap('+ Nieuwe klus');
    await page.getByLabel('Adres').first().fill('molenweg 99');
    await app.tap('Opslaan');
    await app.sees('Is dit het goede adres?');
    await app.tap('Molenweg 99, Zutphen');
    await app.title('Klussen');
    await app.sees('Molenweg 99, Zutphen');
  });

  test('a new house that is not on the map yet falls back to the street', async ({ app, page }) => {
    await app.open(SATURDAY, backup());
    await app.tap('Klussen');
    await app.tap('+ Nieuwe klus');
    await page.getByLabel('Adres').first().fill('Nieuwbouwlaan 9, Almere');
    await app.tap('Zoek adres');
    await app.sees(/de straat wel/);
    await app.tap('Nieuwbouwlaan, Almere');
    await expect(page.getByLabel('Adres').first()).toHaveValue('Nieuwbouwlaan 9, Almere');
  });
});

test('says so when a change cannot be stored', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await app.fillWeek();
  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    (window as unknown as { repair(): void }).repair = () => (IDBObjectStore.prototype.put = real);
  });
  await app.tap(/half uur minder/);
  await app.sees('Je laatste wijziging is niet bewaard.');
  await page.evaluate(() => (window as unknown as { repair(): void }).repair());
  await app.tap('Probeer opnieuw');
  await expect(page.getByText('Je laatste wijziging is niet bewaard.')).toHaveCount(0);
  expect(hoursOf(await app.week('2026-W47'))['16']).toBe('A7.5');
});

test('never shows an empty app when the data cannot be read', async ({ app, page }) => {
  await app.open(SATURDAY, backup());
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('x', 'UnknownError');
    };
  });
  await page.reload();
  await app.sees('Uurwerk kan je gegevens nu niet openen');
  await expect(page.getByText('Welkom!')).toHaveCount(0);
});
