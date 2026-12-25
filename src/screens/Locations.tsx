import { useEffect, useState } from 'react';
import { Button, Card, Checkbox, ErrorNotice, Field, Fold, Notice, Page, useError } from '../components/ui';
import { currentPosition, mapUrl, searchAddress, type AddressResult } from '../lib/device';
import { addJob, usedJobs } from '../lib/hours';
import { byWerknummer, locationLabel } from '../lib/location';
import { todayKey } from '../lib/tz';
import { useGuard, useStore } from '../store';
import { DEFAULT_RADIUS, type WorkLocation } from '../types';

/** A job just added from the list: highlighted and scrolled to when the list shows again. */
let justAdded: string | null = null;

export function Locations() {
  const { locations, places, go, saveLocation, savePlace, deletePlace, showToast } = useStore();
  const [highlight] = useState(() => {
    const id = justAdded;
    justAdded = null;
    return id;
  });
  useEffect(() => {
    if (!highlight) return;
    // After the browser has restored the list's scroll position.
    const timer = setTimeout(() => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document
        .getElementById(`klus-${highlight}`)
        ?.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }, 50);
    return () => clearTimeout(timer);
  }, [highlight]);
  const active = locations.filter((l) => !l.archived).sort(byWerknummer);
  const finished = locations.filter((l) => l.archived).sort(byWerknummer);

  function finish(location: WorkLocation) {
    void saveLocation({ ...location, archived: true, archivedOn: todayKey() });
    showToast(`${locationLabel(location)} is klaar. De uren blijven bewaard.`, () => void saveLocation(location));
  }

  function reopen(location: WorkLocation) {
    const { archivedOn: _day, ...rest } = location;
    void saveLocation({ ...rest, archived: false });
    showToast(`${locationLabel(location)} staat weer bij je klussen.`);
  }

  const row = (location: WorkLocation) => (
    <Card key={location.id} id={`klus-${location.id}`} highlighted={location.id === highlight} className="space-y-3">
      <div>
        <p className="text-lg font-bold break-words">{locationLabel(location)}</p>
        <p className="text-base break-words text-gray-700">{location.address}</p>
        {location.regie && <p className="text-base font-semibold text-emerald-800">Altijd regie</p>}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
        <Button variant="secondary" size="md" onClick={() => go({ name: 'location', id: location.id })}>
          Wijzig
        </Button>
        <Button variant="secondary" size="md" onClick={() => (location.archived ? reopen(location) : finish(location))}>
          {location.archived ? 'Weer openen' : 'Klus is klaar'}
        </Button>
      </div>
    </Card>
  );

  return (
    <Page title="Klussen" footer={<Button onClick={() => go({ name: 'location' })}>+ Nieuwe klus</Button>}>
      {active.length === 0 && <p className="text-lg text-gray-600">Nog geen klussen.</p>}
      {active.map(row)}
      {finished.length > 0 && <Fold title={`Klaar (${finished.length})`}>{finished.map(row)}</Fold>}

      {places.length > 0 && (
        <Fold title={`Andere plekken (${places.length})`}>
          <p className="text-base text-gray-700">Plekken waarvan je hebt gezegd dat het geen klus is.</p>
          {[...places]
            .sort((a, b) => a.name.localeCompare(b.name, 'nl'))
            .map((place) => (
              <div key={place.id} className="flex items-center justify-between gap-3 border-t border-gray-200 pt-3">
                <div className="min-w-0">
                  <p className="text-lg font-bold break-words">{place.name}</p>
                  <p className="text-base text-gray-700">
                    {place.kind === 'work' ? 'Telt mee bij de klus erna' : 'Privé, telt niet mee'}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  className="w-auto!"
                  onClick={() => {
                    void deletePlace(place.id);
                    showToast(`${place.name} is van de lijst.`, () => void savePlace(place));
                  }}
                >
                  Haal weg
                </Button>
              </div>
            ))}
        </Fold>
      )}
    </Page>
  );
}

/** Where the app looks for him, and in words what that is. */
interface Spot {
  lat: number;
  lng: number;
  label: string;
}

export function LocationForm({
  id,
  preset,
  weekId,
  date,
}: {
  id?: string;
  preset?: { lat: number; lng: number; name?: string; address?: string };
  weekId?: string;
  date?: string;
}) {
  const { locations, weeks, settings, saveLocation, deleteLocation, updateWeek, back, previous, setGuard, ask, showToast } = useStore();
  const existing = locations.find((l) => l.id === id);
  const [werknummer, setWerknummer] = useState(existing?.werknummer ?? '');
  const [name, setName] = useState(existing?.name ?? preset?.name ?? '');
  const [address, setAddress] = useState(existing?.address ?? preset?.address ?? '');
  const [radius, setRadius] = useState(String(existing?.radius ?? DEFAULT_RADIUS));
  const [regie, setRegie] = useState(existing?.regie ?? false);
  const [spot, setSpot] = useState<Spot | null>(
    existing
      ? { lat: existing.lat, lng: existing.lng, label: existing.address || 'de plek die je eerder hebt gekozen' }
      : preset
        ? { lat: preset.lat, lng: preset.lng, label: preset.address ?? 'de plek uit je Tijdlijn' }
        : null,
  );
  // The address the spot belongs to; null when it was chosen without one (standing on the job).
  // Typing another address leaves the spot behind: then he has to choose.
  const [spotAddress, setSpotAddress] = useState(spot && address.trim() ? address : null);
  const moved = spot !== null && spotAddress !== null && address.trim() !== '' && address.trim() !== spotAddress.trim();
  const [askMoved, setAskMoved] = useState(false);
  const [found, setFound] = useState<{ results: AddressResult[]; streetOnly: boolean; thenSave: boolean } | null>(null);
  const [busy, setBusy] = useState<'search' | 'gps' | null>(null);
  const [error, setError] = useError();

  const now = JSON.stringify([werknummer, name, address, radius, regie, spot?.lat, spot?.lng]);
  const [start] = useState(now);
  useGuard(
    now === start
      ? null
      : {
          title: 'Klus nog niet opgeslagen',
          text: 'Als je nu weggaat, ben je kwijt wat je hebt ingevuld.',
          yes: 'Weggaan zonder opslaan',
          no: 'Hier blijven',
          danger: true,
        },
  );

  async function search(thenSave = false) {
    if (address.trim() === '') return setError('Vul eerst een adres in.');
    setBusy('search');
    setError('');
    setFound(null);
    setAskMoved(false);
    try {
      const { results, streetOnly } = await searchAddress(address.trim());
      if (results.length === 0) {
        setError(
          'Dit adres is niet gevonden. Vul een straat en een plaats in. Nieuwbouw? Tik op “Ik ben hier nu” als je op de klus staat.',
        );
      } else setFound({ results, streetOnly, thenSave });
    } catch {
      setError('Adres zoeken lukt nu niet. Heb je internet?');
    } finally {
      setBusy(null);
    }
  }

  function pick(result: AddressResult) {
    const thenSave = found?.thenSave;
    const next = { lat: result.lat, lng: result.lng, label: result.label };
    // Without a house number on the map, what he typed is the better address for the timesheet.
    const text = found?.streetOnly ? address : result.label;
    setSpot(next);
    setAddress(text);
    setSpotAddress(text);
    setFound(null);
    if (thenSave) void store(next, text);
  }

  async function useGps() {
    setBusy('gps');
    setError('');
    setFound(null);
    try {
      const position = await currentPosition();
      setSpot({ lat: position.lat, lng: position.lng, label: 'de plek waar je nu staat' });
      setSpotAddress(address.trim() ? address : null);
      setAskMoved(false);
    } catch {
      setError('Je plek is niet gevonden. Zet Locatie aan op je telefoon en geef Uurwerk toestemming.');
    } finally {
      setBusy(null);
    }
  }

  function save() {
    // The werknummer may stay empty until it is known; only a filled-in number has to be unique.
    const number = werknummer.trim();
    const taken =
      number !== '' && locations.find((l) => l.id !== existing?.id && l.werknummer.trim().toLowerCase() === number.toLowerCase());
    if (taken) return setError(`Werknummer ${number} is al van ${taken.name.trim() || taken.address.trim() || 'een andere klus'}.`);
    if (!spot) {
      if (address.trim() !== '') return void search(true);
      return setError('Vul het adres in, of tik op “Ik ben hier nu” als je op de klus staat.');
    }
    if (moved) return setAskMoved(true);
    void store(spot, address);
  }

  async function store(at: Spot, text: string) {
    const jobId = existing?.id ?? crypto.randomUUID();
    if (!existing && previous?.name === 'locations') justAdded = jobId;
    setGuard(null);
    await saveLocation(
      {
        ...existing,
        id: jobId,
        werknummer: werknummer.trim(),
        name: name.trim(),
        address: text.trim(),
        lat: at.lat,
        lng: at.lng,
        radius: Math.min(5000, Math.max(25, Math.round(Number(radius) || DEFAULT_RADIUS))),
        archived: existing?.archived ?? false,
        regie,
      },
      weekId,
    );
    if (weekId && date) {
      // Added from a day: that is where he worked, so the day gets it too.
      await updateWeek(weekId, (week) => {
        const day = week.days[date] ?? { date, entries: [], manual: true };
        if (day.entries.some((e) => e.locationId === jobId)) return week;
        const regieJobs = new Set(locations.filter((l) => l.regie).map((l) => l.id));
        if (regie) regieJobs.add(jobId);
        const { entries } = addJob(day, jobId, settings.normHours, regieJobs);
        return { ...week, days: { ...week.days, [date]: { ...day, manual: true, entries } } };
      });
    }
    back();
  }

  const unused =
    existing && !Object.values(weeks).some((w) => usedJobs(w).has(existing.id) || w.tools.some((u) => u.locationId === existing.id));

  async function remove() {
    if (!existing) return;
    const ok = await ask({
      title: 'Deze klus verwijderen?',
      text: 'Er staan nergens uren of materialen op deze klus.',
      yes: 'Ja, verwijder',
      no: 'Nee, bewaar hem',
      danger: true,
    });
    if (!ok) return;
    setGuard(null);
    await deleteLocation(existing.id);
    showToast('Klus verwijderd.', () => void saveLocation(existing));
    back();
  }

  return (
    <Page
      title={existing ? 'Klus wijzigen' : 'Nieuwe klus'}
      footer={
        <Button onClick={save} disabled={busy !== null}>
          Opslaan
        </Button>
      }
    >
      <ErrorNotice error={error} />
      <Card className="space-y-4">
        <Field
          label="Werknummer"
          value={werknummer}
          onChange={(e) => setWerknummer(e.target.value)}
          autoComplete="off"
          hint="Nog niet bekend? Laat het leeg en vul het later in."
        />
        <Field
          label="Naam"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          hint="Bijvoorbeeld: Verbouwing fam. Jansen"
        />
        <Field
          label="Adres"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setAskMoved(false);
            setFound(null);
          }}
          placeholder="Straat, huisnummer en plaats"
          hint="Dit adres komt op de urenstaat."
          autoComplete="off"
        />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
          <Button variant="secondary" size="md" onClick={() => search()} disabled={busy !== null}>
            {busy === 'search' ? 'Zoeken…' : 'Zoek adres'}
          </Button>
          <Button variant="secondary" size="md" onClick={useGps} disabled={busy !== null}>
            {busy === 'gps' ? 'Even wachten…' : 'Ik ben hier nu'}
          </Button>
        </div>

        {found && (
          <Notice kind="info" reveal>
            <p className="font-semibold">
              {found.streetOnly
                ? 'Dit huisnummer staat niet op de kaart, de straat wel. Is het deze straat?'
                : found.results.length === 1
                  ? 'Is dit het goede adres?'
                  : 'Welk adres bedoel je?'}
            </p>
            <div className="mt-2 space-y-2">
              {found.results.map((result) => (
                <Button key={`${result.lat},${result.lng}`} variant="secondary" size="md" className="text-left" onClick={() => pick(result)}>
                  {result.label}
                </Button>
              ))}
              <Button variant="ghost" size="md" onClick={() => setFound(null)}>
                Nee, ik pas het adres aan
              </Button>
            </div>
          </Notice>
        )}

        {askMoved && moved ? (
          <Notice kind="warning" reveal>
            <p>
              <b>Je hebt het adres veranderd.</b> Uurwerk zoekt je nu nog bij: {spot?.label}.
            </p>
            <div className="mt-3 space-y-2">
              <Button variant="secondary" size="md" onClick={() => search(true)}>
                Het is een andere plek: zoek op
              </Button>
              <Button variant="secondary" size="md" onClick={() => spot && store(spot, address)}>
                Het is dezelfde plek: opslaan
              </Button>
            </div>
          </Notice>
        ) : (
          spot &&
          !moved &&
          !found && (
            <Notice kind="ok">
              ✓ Uurwerk zoekt je bij: <b>{spot.label}</b>.{' '}
              <a
                href={mapUrl(spot.lat, spot.lng)}
                target="_blank"
                rel="noreferrer"
                className="inline-block min-h-8 py-1 font-semibold underline underline-offset-4"
              >
                Bekijk op de kaart
              </a>
            </Notice>
          )
        )}
        <Checkbox
          label="Altijd regie"
          hint="Alle tijd op deze klus telt, ook buiten je werktijd."
          checked={regie}
          onChange={setRegie}
        />
      </Card>

      <Fold title="Meer instellingen">
        <Field
          label="Hoe dichtbij telt mee? (meter)"
          type="number"
          inputMode="numeric"
          min={25}
          step={25}
          value={radius}
          onChange={(e) => setRadius(e.target.value)}
          hint="Groot terrein, of parkeer je verderop? Maak dit dan groter. Normaal is 150."
        />
        {existing &&
          (unused ? (
            <Button variant="danger" onClick={remove}>
              Verwijder deze klus
            </Button>
          ) : (
            <p className="text-base text-gray-700">
              Deze klus staat in je weken en kan daarom niet weg. Is hij af? Tik dan in de lijst op “Klus is klaar”.
            </p>
          ))}
      </Fold>
    </Page>
  );
}
