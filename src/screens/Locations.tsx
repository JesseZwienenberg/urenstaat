import { useEffect, useMemo, useState } from 'react';
import { BarcodeScanner } from '../components/BarcodeScanner';
import { Button, Card, Checkbox, ErrorNotice, Field, Notice, Page, useError } from '../components/ui';
import { barcodeKey, cleanBarcode, findByBarcode, matchBarcode } from '../lib/barcode';
import { currentPosition, searchAddress, type AddressResult } from '../lib/device';
import { byWerknummer, locationLabel } from '../lib/location';
import { findByName, searchByName } from '../lib/search';
import { useStore } from '../store';
import { DEFAULT_RADIUS, type WorkLocation } from '../types';

/** A location just added from the list: highlighted and scrolled to when the list shows again. */
let justAdded: string | null = null;

export function Locations() {
  const { locations, places, go, saveLocation, deletePlace } = useStore();
  const [showArchived, setShowArchived] = useState(false);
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
        .getElementById(`locatie-${highlight}`)
        ?.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }, 50);
    return () => clearTimeout(timer);
  }, [highlight]);
  const active = locations.filter((l) => !l.archived).sort(byWerknummer);
  const archived = locations.filter((l) => l.archived).sort(byWerknummer);

  const row = (location: WorkLocation) => (
    <Card key={location.id} id={`locatie-${location.id}`} highlighted={location.id === highlight} className="space-y-3">
      <div>
        <p className="text-lg font-bold">{locationLabel(location)}</p>
        <p className="text-base text-gray-700">{location.address}</p>
        {location.regie && <p className="text-base font-semibold text-emerald-800">Altijd regie</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => go({ name: 'location', id: location.id })}>
          Wijzig
        </Button>
        <Button variant="secondary" onClick={() => saveLocation({ ...location, archived: !location.archived })}>
          {location.archived ? 'Terugzetten' : 'Archiveer'}
        </Button>
      </div>
    </Card>
  );

  return (
    <Page title="Werklocaties" footer={<Button onClick={() => go({ name: 'location' })}>+ Nieuwe locatie</Button>}>
      {active.length === 0 && <p className="text-gray-600">Nog geen werklocaties.</p>}
      {active.map(row)}
      {archived.length > 0 && (
        <>
          <Button variant="ghost" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? 'Verberg' : 'Toon'} gearchiveerde locaties ({archived.length})
          </Button>
          {showArchived && archived.map(row)}
        </>
      )}

      {places.length > 0 && (
        <>
          <h2 className="pt-2 text-xl font-bold">Vaste plekken</h2>
          <p className="text-base text-gray-700">
            Plekken zonder werknummer die je hebt gemarkeerd bij “Onbekende plekken”.
          </p>
          {[...places]
            .sort((a, b) => a.name.localeCompare(b.name, 'nl'))
            .map((place) => (
              <Card key={place.id} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-lg font-bold">{place.name}</p>
                  <p className="text-base text-gray-700">
                    {place.kind === 'work' ? 'Werk: telt mee bij de volgende klus' : 'Privé: telt niet mee'}
                  </p>
                </div>
                <Button
                  variant="danger"
                  className="w-auto! text-base"
                  onClick={() => {
                    if (window.confirm(`“${place.name}” niet meer als vaste plek gebruiken?`)) void deletePlace(place.id);
                  }}
                >
                  Verwijder
                </Button>
              </Card>
            ))}
        </>
      )}
    </Page>
  );
}

export function LocationForm({
  id,
  preset,
}: {
  id?: string;
  preset?: { lat: number; lng: number; name?: string; address?: string };
}) {
  const { locations, saveLocation, back, previous } = useStore();
  const existing = locations.find((l) => l.id === id);
  const [werknummer, setWerknummer] = useState(existing?.werknummer ?? '');
  const [name, setName] = useState(existing?.name ?? preset?.name ?? '');
  const [address, setAddress] = useState(existing?.address ?? preset?.address ?? '');
  const [radius, setRadius] = useState(existing?.radius ?? DEFAULT_RADIUS);
  const [regie, setRegie] = useState(existing?.regie ?? false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    existing ? { lat: existing.lat, lng: existing.lng } : (preset ?? null),
  );
  const [results, setResults] = useState<AddressResult[] | null>(null);
  const [busy, setBusy] = useState<'search' | 'gps' | null>(null);
  const [error, setError] = useError();

  async function search() {
    if (address.trim() === '') {
      setError('Vul eerst een adres in.');
      return;
    }
    setBusy('search');
    setError('');
    setResults(null);
    try {
      const found = await searchAddress(address.trim());
      if (found.length === 0) setError('Adres niet gevonden. Probeer straat, huisnummer en plaats.');
      else if (found.length === 1) pick(found[0]);
      else setResults(found);
    } catch {
      setError('Adres zoeken lukt nu niet. Controleer je internetverbinding.');
    } finally {
      setBusy(null);
    }
  }

  function pick(result: AddressResult) {
    setCoords({ lat: result.lat, lng: result.lng });
    setResults(null);
  }

  async function useGps() {
    setBusy('gps');
    setError('');
    try {
      const position = await currentPosition();
      setCoords({ lat: position.lat, lng: position.lng });
    } catch {
      setError('Je plek kon niet worden bepaald. Zet locatie aan en geef de app toestemming.');
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    // The werknummer may stay empty until it is known; only a filled-in number has to be unique.
    const number = werknummer.trim();
    const taken =
      number !== '' &&
      locations.some((l) => l.id !== existing?.id && l.werknummer.trim().toLowerCase() === number.toLowerCase());
    if (taken) return setError(`Werknummer ${number} bestaat al.`);
    if (!coords) return setError('Zoek het adres op of tik op “Ik ben hier nu”, zodat de app de plek kent.');
    const locationId = existing?.id ?? crypto.randomUUID();
    if (!existing && previous?.name === 'locations') justAdded = locationId;
    await saveLocation({
      id: locationId,
      werknummer: number,
      name: name.trim(),
      address: address.trim(),
      lat: coords.lat,
      lng: coords.lng,
      radius: Math.min(5000, Math.max(25, Math.round(Number(radius) || DEFAULT_RADIUS))),
      archived: existing?.archived ?? false,
      regie,
    });
    back();
  }

  return (
    <Page
      title={existing ? 'Locatie wijzigen' : 'Nieuwe locatie'}
      footer={<Button onClick={save}>Opslaan</Button>}
    >
      <ErrorNotice error={error} />
      <Card className="space-y-4">
        <Field
          label="Werknummer"
          value={werknummer}
          onChange={(e) => setWerknummer(e.target.value)}
          hint="Nog niet bekend? Laat het leeg en vul het later in."
        />
        <Field label="Naam" value={name} onChange={(e) => setName(e.target.value)} hint="Bijvoorbeeld: Verbouwing fam. Jansen" />
        <Checkbox label="Altijd regie" checked={regie} onChange={setRegie} />
        <Field
          label="Adres"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          hint="Dit adres komt op de urenstaat."
          autoComplete="off"
        />
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={search} disabled={busy !== null}>
            {busy === 'search' ? 'Zoeken…' : 'Zoek adres'}
          </Button>
          <Button variant="secondary" onClick={useGps} disabled={busy !== null}>
            {busy === 'gps' ? 'Bezig…' : 'Ik ben hier nu'}
          </Button>
        </div>
        {results && (
          <div className="space-y-2">
            <p className="font-semibold">Welk adres bedoel je?</p>
            {results.map((result) => (
              <button
                key={`${result.lat},${result.lng}`}
                type="button"
                onClick={() => pick(result)}
                className="min-h-14 w-full rounded-xl border-2 border-gray-300 p-3 text-left text-base active:bg-gray-100"
              >
                {result.label}
              </button>
            ))}
          </div>
        )}
        {coords ? (
          <Notice kind="ok">
            Plek ingesteld ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)})
          </Notice>
        ) : (
          <Notice kind="warning">Nog geen plek ingesteld.</Notice>
        )}
        <Field
          label="Straal (meter)"
          type="number"
          inputMode="numeric"
          min={25}
          step={25}
          value={radius}
          onChange={(e) => setRadius(e.target.valueAsNumber)}
          hint="Hoe dicht je bij het adres moet zijn om mee te tellen."
        />
      </Card>
    </Page>
  );
}

/** How many materials the list shows at once. With more, the search box narrows it down. */
const LIST_LIMIT = 50;

export function ToolsScreen() {
  const { tools, saveTool, deleteTool } = useStore();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [barcode, setBarcode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useError();
  // A code typed in the search box finds its material too.
  const found = useMemo(() => {
    const byName = searchByName(tools, query);
    const key = barcodeKey(query);
    if (key.length < 3) return byName;
    const byCode = tools.filter((t) => t.barcode && barcodeKey(t.barcode).includes(key) && !byName.includes(t));
    return [...byName, ...byCode];
  }, [tools, query]);
  const shown = found.slice(0, LIST_LIMIT);

  function start(id: string | null) {
    const tool = tools.find((t) => t.id === id);
    setEditing(id ?? 'new');
    // A new material starts with what was typed in the search box, unless that is already in the list.
    setName(tool?.name ?? (findByName(tools, query) ? '' : query.trim()));
    setDescription(tool?.description ?? '');
    setBarcode(tool?.barcode ?? '');
    setError('');
  }

  function onScan(code: string) {
    setScanning(false);
    setError('');
    if (editing) return setBarcode(code);
    // Scanned from the list: open the material with this code, or start a new one for it.
    const match = matchBarcode(tools, code);
    if (match.kind === 'own') return start(match.tool.id);
    setEditing('new');
    setName(match.kind === 'catalog' && !findByName(tools, match.item.name) ? match.item.name : '');
    setDescription('');
    setBarcode(code);
  }

  async function save() {
    const trimmed = name.trim();
    if (trimmed === '') return;
    const id = editing && editing !== 'new' ? editing : crypto.randomUUID();
    const same = findByName(tools, trimmed);
    if (same && same.id !== id) return setError(`“${same.name}” staat al in je lijst.`);
    const code = cleanBarcode(barcode);
    const sameCode = findByBarcode(tools, code);
    if (sameCode && sameCode.id !== id) return setError(`Deze barcode hoort al bij “${sameCode.name}”.`);
    await saveTool({ id, name: trimmed, description: description.trim(), ...(code ? { barcode: code } : {}) });
    setEditing(null);
  }

  return (
    <Page
      title="Materialen"
      footer={
        editing ? undefined : (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setScanning(true)}>
              Scan barcode
            </Button>
            <Button onClick={() => start(null)}>+ Nieuw</Button>
          </div>
        )
      }
    >
      {editing && (
        // Keyed, so switching to another material focuses (and scrolls to) the name field again.
        <Card key={editing} className="space-y-4">
          <ErrorNotice error={error} />
          <Field label="Naam" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <Field label="Omschrijving (hoeft niet)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Field
            label="Barcode (hoeft niet)"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            autoComplete="off"
          />
          <Button variant="secondary" onClick={() => setScanning(true)}>
            Scan barcode
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Annuleer
            </Button>
            <Button onClick={save} disabled={name.trim() === ''}>
              Opslaan
            </Button>
          </div>
        </Card>
      )}
      {(tools.length > 10 || query !== '') && (
        <Field
          label="Zoek materiaal"
          placeholder="Typ een deel van de naam of barcode…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          type="search"
        />
      )}
      {tools.length > 0 && found.length === 0 && (
        <p className="text-gray-600">Geen materiaal gevonden met “{query.trim()}”.</p>
      )}
      {tools.length === 0 && !editing && <p className="text-gray-600">Nog geen materialen in je lijst.</p>}
      {shown.map((tool) => (
        <Card key={tool.id} className="space-y-3">
          <div>
            <p className="text-lg font-bold">{tool.name}</p>
            {tool.description && <p className="text-base text-gray-700">{tool.description}</p>}
            {tool.barcode && <p className="text-sm text-gray-600">Barcode {tool.barcode}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => start(tool.id)}>
              Wijzig
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (window.confirm(`“${tool.name}” uit je lijst halen?`)) void deleteTool(tool.id);
              }}
            >
              Verwijder
            </Button>
          </div>
        </Card>
      ))}
      {found.length > shown.length && (
        <p className="text-center text-base text-gray-600">
          Nog {found.length - shown.length} meer. Typ in het zoekvak om ze te vinden.
        </p>
      )}
      {scanning && <BarcodeScanner onScan={onScan} onClose={() => setScanning(false)} />}
    </Page>
  );
}
