# Uurwerk

A small installable web app (PWA), called **Uurwerk** on the phone, that turns a Google Maps Timeline export into a weekly timesheet PDF: hours per job number (werknummer) and the materials used. Built for one self-employed carpenter on an Android phone. The interface is in Dutch.

Everything is stored on the phone (IndexedDB). There is no server and no account. The only network request the app makes is the address search (OpenStreetMap Nominatim), which sends the typed address and nothing else. "Bekijk op de kaart" opens Google Maps with the spot, only when tapped.

## How it works

The start screen has a card for today and one for this week, and last week when that still has to be shared (on Monday and Tuesday also when it is not filled in, unless this week was started already). A week has four steps:

1. **Haal je uren op** – pick the exported Timeline file, or share it into the app from Android. Importing the same file again changes nothing. When the file also has work in other recent weeks, those can be filled in with one tap. A file without work for the chosen week is not saved; the app offers the week it does belong to.
2. **Controleer je uren** – each workday gets a proposal of 8 hours in half-hour steps, split over the jobs visited. Tap the number to pick the hours from a list. "+ Vrij" adds hours off, which are kept apart from worked hours.
3. **Materialen** – materials per job, each with an amount in free text ("3", "12 m"). Type to search the list; a name that is not in it yet is added. "Op regie" puts "(regie)" after the address on the timesheet. "Neem materialen over" copies the lines, without amounts, from the last week that had any. "Scan barcode" reads the sticker on a material.
4. **Deel je urenstaat** – what may have been overlooked, an optional remark, a preview, then `Urenstaat week [nr] [jaar].pdf` through the Android share sheet. Saving to the phone and copying as text are under "Op een andere manier".

### Every day, or once a week

The app is used in two ways, and both end with one timesheet per week.

- **Every day.** The start screen asks "Waar heb je vandaag gewerkt?". "Net als gisteren" fills in the same jobs and hours with one tap (after a weekend: "Net als vrijdag"). Otherwise he picks a job, the ones he worked on last on top. The card of this week shows each day; a tap opens that day on its own, with its materials. Days he forgot get a question mark. When all workdays are filled in, the button becomes "Week … delen" and goes straight to the last step.
- **Once a week.** The button on the card of this week starts the four steps above. Days filled in before the Timeline was imported keep their hours; where the Timeline has other jobs, the app says so and lets him choose.

A second job on a full day gets half the hours of the longest one, so the day stays 8 hours. The same material again on the same job is added up on one line.

### Made for people who are not good with technology

Rules the screens follow; keep them when changing something:

- One big green button per screen, always in view, for what most people do next.
- No greyed-out button without a reason: tapping it says what is missing.
- Every action answers where he is looking ("✓ 2 doos Schroeven toegevoegd").
- Removing something can be undone ("Zet terug"); only deleting a week and restoring a backup ask first.
- Nothing half filled in disappears without a question, also with the phone's back button.
- Everyday words: *klus*, *ophalen*, *klaar*. No coordinates, no "import", no "archive".
- Text and buttons must fit at 320 px wide and with large letters (tested).

### Saved weeks stay as they are

A saved week is never worked out again just by opening it. Hours only change after an import, when he taps "Reken de uren opnieuw uit", or when a job or place is added or changed: then only in the week he does it from and in weeks that are not shared and at most two weeks old, and only on the days it makes a difference for.

- A finished job ("Klus is klaar") keeps its hours, and still counts for days up to the day it was finished.
- A material taken off the list keeps its name in the weeks it was used in.
- A week remembers when it was shared, and shows "Veranderd na het delen" after a later change.
- Looking at a week saves nothing.
- When the phone cannot store a change, a red message with "Probeer opnieuw" stays on every screen. When the saved data cannot be read, the app says so instead of starting empty.

### Overzicht per klus

Per job, over all saved weeks, the total hours (and the regie part), the days and weeks worked, the hours per week and the materials. Amounts with the same unit are added up ("2 doos" + "1 doos" → "3 doos"); other text is listed as written. "Kopieer als tekst" copies one job, e.g. for an invoice. Newest job first; a search field appears with more than five jobs.

### Public holidays

Dutch public holidays (Nieuwjaarsdag, Goede Vrijdag, Pasen, Koningsdag, Bevrijdingsdag, Hemelvaart, Pinksteren, Kerst) are shown on the week picker and as a label on the day cards. They only label the day: the hour rules are the same as on other days.

### Hour rules

- Time at a work location counts for that location, and so does the travel **towards** it (everything driven since the previous stay, same day). Travel home does not count.
- Only time between 06:00 and 17:00 counts (setting), except at regie locations.
- A visit is matched to the nearest active location within its radius (default 150 m). Other places are ignored; those visited during working hours are listed under "Je was ook op … andere plekken", each place once. What the Timeline itself calls home is not listed.
- A place from that list can be marked as **private** (never counts, no longer listed) or as **work without a job number** (builders' merchant, workshop: the time there and the drive to it count for the next job that day).
- Stays shorter than 15 minutes are ignored (setting).
- A workday is 8 hours (setting), in steps of half an hour. With several locations the hours are split in proportion to the measured time. A location with at least 20 measured minutes gets at least 1 hour; shorter ones are dropped.
- A location marked **Altijd regie** (paid per hour) gets its measured time rounded up to a half hour, including time outside working hours. Just over the workday (by less than 30 minutes) stays the workday: 8 h 20 min → 8, 8 h 40 min → 9. Other locations that day share what is left of the 8 hours.
- When he was there less than 6 of the 8 hours, the app still proposes 8, but asks whether that is right.
- Breaks are not taken off, also not at a regie job.
- Part of a day at a location can be marked as regie ("Een deel was regie"). On the timesheet that part gets its own row, with "(regie)" after the address.
- When a location has no address, the timesheet shows its name in the address column.
- Saturday and Sunday are never filled in automatically. Work the Timeline shows there is suggested; otherwise they can be added by hand.
- Days edited by hand are kept when a file is imported again.
- All day boundaries use Europe/Amsterdam time, including daylight saving time.
- Weeks are ISO weeks. Some years have a week 53 (2026: 28 December to 3 January 2027); it is tested in `tests/week.test.ts`.

### Barcodes

- A material can have a barcode (Materialen → Wijzig, or scanned). EAN/UPC, Code 128, Code 39 and QR codes are read.
- A scanned code is looked up in his own list first, then in the built-in list `src/data/catalog.json`.
- A code that is not known yet can be linked on the spot: he scans, picks or types the material, and "Toevoegen" stores the code with it, also when that material is on the werknummer already. The next scan finds it. A material keeps one code: if it has a different one already, the app says so and the code can be replaced under Materialen.
- **The built-in list is made up**, for testing. Replace it with the workshop's real list (`barcode` and `name` per line); a test checks it for double codes and wrong EAN-13 check digits.
- Chrome on Android reads barcodes itself. Other browsers use a reader that is part of the app (`barcode-detector`, loaded only when scanning), so nothing is sent anywhere and scanning works offline.
- The camera needs https (or localhost) and his permission. Without a camera the code can be typed.

## Development

```
npm install
npm run dev      # local development
npm test         # unit tests (parser, matching, hour rules, PDF, barcodes)
npm run build    # type check + production build in dist/
npm run test:screens  # taps through the built app in a phone-sized Chrome (Chrome must be installed)
```

Code layout:

- `src/lib/timeline/parser.ts` – Timeline export parser
- `src/lib/hours.ts` – measuring and the 8-hour proposal
- `src/lib/geo.ts`, `tz.ts`, `week.ts`, `format.ts` – distance, time zone, ISO weeks, Dutch formats
- `src/lib/pdf.ts` – the PDF
- `src/lib/holidays.ts` – Dutch public holidays
- `src/lib/overview.ts` – totals per job
- `src/lib/week-status.ts` – shared or not, and which week is next
- `src/lib/importing.ts` – putting a Timeline file into weeks
- `src/lib/backup.ts` – the backup file and when to remind him
- `src/lib/pdf-text.ts` – replaces characters the PDF font does not have
- `src/store.tsx` – all data and actions, navigation, questions, undo
- `src/lib/db.ts` – IndexedDB, backup and restore
- `src/lib/barcode.ts`, `scanner.ts`, `src/components/BarcodeScanner.tsx` – matching scanned codes, the camera, the scan screen
- `src/screens/` – the screens (`week/` has the four steps, the screen of one day and the card of a day that both use)
- `tests/screens/` – the screen tests
- `public/sw.js` – offline cache and Android share target
- `design/` – the app icon (a clock with a folding ruler as hands) as SVG, the source of the PNGs in `public/icons/`. A new icon needs new PNG file names, or Chrome keeps showing the old one.

### About the sample export

`tests/fixtures/sample-timeline.json` is **made up** (see `scripts/make-sample.mjs`). It follows the layout the Android export is known to use, but it has not been compared with a real file from this phone. Import a real export once and check the result before relying on the app.

### Updates and the offline copy

`public/sw.js` keeps an offline copy of the app. A new version is stored in full, past the browser's HTTP cache, and only used once its start page matches its own files. If the app still fails to load its files, a small script in `index.html` drops the offline copy and loads the app again; saved data stays.

If the app ever shows a blank screen after an update: close it and open it again (twice if needed). **Do not clear the site data in Chrome**: that also deletes all saved locations, weeks and materials. Make a backup now and then (Instellingen → Maak back-up).

## Deploying for free

### GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and publishes on every push to `main`.

1. On a free GitHub plan, Pages only works for **public** repositories: Settings → General → Change repository visibility → Public. (The code contains no personal data.)
2. Settings → Pages → Source: **GitHub Actions**.
3. Actions → "Deploy to GitHub Pages" → Run workflow.
4. The app is then at `https://<username>.github.io/<repository>/`.

### Netlify (works with a private repository)

1. Sign in at netlify.com with GitHub → Add new site → Import an existing project → pick this repository.
2. Build command `npm run build`, publish directory `dist`.

## Installing on the Android phone

1. Open the app's address in **Chrome**.
2. Menu (⋮) → **Toevoegen aan startscherm** / **App installeren** → Installeren.
3. Open the app from the home screen and follow the three steps on the welcome screen.
4. Moving from another phone? Tap "Ik heb een back-up" there instead.

After installing through Chrome, "Uurwerk" also appears in the Android share sheet, so the Timeline file can be shared straight into the app from the Files app.

The data lives only on the phone. The app reminds him of a backup once a month. A backup also contains where he has been, so it should not go to the office.
