import { useState, type ReactNode } from 'react';
import { Notice, Page } from '../components/ui';

const PROFILE = (
  <>
    Open <b>Google Maps</b> en tik rechtsboven op je <b>profiel</b> (het rondje).
  </>
);

/** The Android route was corrected in November 2026: keep the order and the names unless someone tried another on a phone. */
const ANDROID: ReactNode[] = [
  PROFILE,
  <>Scroll naar beneden en tik op <b>Instellingen</b>.</>,
  <>Tik op <b>Locatie en privacy</b>.</>,
  <>Tik helemaal bovenaan op <b>Apparaatlocatie</b>.</>,
  <>Tik op <b>Locatieservices</b>.</>,
  <>Tik op <b>Tijdlijn</b>.</>,
  <>Tik op <b>Tijdlijn-gegevens exporteren</b> en sla het bestand op in <b>Downloads</b>.</>,
  <>Ga terug naar Uurwerk en tik op <b>Kies Tijdlijn-bestand</b>. Kies het bestand uit Downloads.</>,
];

const IPHONE: ReactNode[] = [
  PROFILE,
  <>Tik op <b>Instellingen</b>.</>,
  <>Tik op <b>Locatie en privacy</b>.</>,
  <>Tik op <b>Tijdlijn-gegevens exporteren</b>.</>,
  <>Kies <b>Bewaar in Bestanden</b>. Het bestand heet <b>location-history.json</b>.</>,
  <>Ga terug naar Uurwerk en tik op <b>Kies Tijdlijn-bestand</b>. Kies het bestand uit Bestanden.</>,
];

/** How to get the Timeline file out of the phone. */
export function Help() {
  const [phone, setPhone] = useState<'android' | 'iphone'>(() => (/iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : 'android'));
  const steps = phone === 'android' ? ANDROID : IPHONE;
  return (
    <Page title="Zo krijg je het bestand" subtitle="Google Maps houdt bij waar je bent geweest">
      <div role="group" aria-label="Welke telefoon heb je?" className="grid grid-cols-2 gap-2">
        {(['android', 'iphone'] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={phone === p}
            onClick={() => setPhone(p)}
            className={`min-h-14 rounded-xl border-2 text-lg font-semibold ${phone === p ? 'border-gray-800 bg-gray-800 text-white' : 'border-gray-400 bg-white text-gray-800'}`}
          >
            {p === 'android' ? 'Android' : 'iPhone'}
          </button>
        ))}
      </div>
      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-3 rounded-xl bg-white p-4 text-lg shadow-sm">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-800 font-bold text-white">
              {i + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
      <Notice kind="info">
        <b>Zie je geen Tijdlijn, of is hij leeg?</b> Dan staat hij uit. Zet hem aan bij stap {phone === 'android' ? 6 : 3}. Google
        Maps houdt pas vanaf dat moment bij waar je bent. Vul je uren tot die tijd zelf in.
      </Notice>
    </Page>
  );
}
