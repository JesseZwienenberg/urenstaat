/** One day: which jobs, how many hours. Used in the week, and on its own for filling in day by day. */
import { useState } from 'react';
import { Button, Card, Notice, selectClass } from '../../components/ui';
import { dayName, formatDayMonth, formatHours, formatMinutes, joinWords } from '../../lib/format';
import { holidayName } from '../../lib/holidays';
import { addJob, dayOff, dayTotal, HOUR_STEP, measuredHours, shortDayMinutes, withHours } from '../../lib/hours';
import { addressLine, locationLabel } from '../../lib/location';
import { normalizeName } from '../../lib/search';
import { isWeekend, timeOf } from '../../lib/tz';
import { useStore } from '../../store';
import type { DayRecord, HourEntry, WorkLocation } from '../../types';

/** An unknown place he was at for this long on a day without hours was probably work. */
const LONG_STAY_MS = 60 * 60_000;

/** The day's hours on a small folding ruler: one mark per hour, yellow up to the total. */
function DayRuler({ hours, norm }: { hours: number; norm: number }) {
  const scale = Math.max(norm, Math.ceil(hours), 1);
  return (
    <div aria-hidden="true" className="relative h-2.5 overflow-hidden rounded-sm bg-gray-200">
      <div className="h-full bg-yellow-400" style={{ width: `${(Math.min(hours, scale) / scale) * 100}%` }} />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'linear-gradient(to right, transparent calc(100% - 1px), rgb(31 41 55 / 0.35) 0)',
          backgroundSize: `${100 / scale}% 100%`,
        }}
      />
    </div>
  );
}

/** Sets the regie part of a line; 0 removes it. */
function withRegie(entry: HourEntry, regieHours: number): HourEntry {
  const { regieHours: _old, ...rest } = entry;
  return regieHours > 0 ? { ...rest, regieHours: Math.min(regieHours, entry.hours) } : rest;
}

const steps = (from: number, to: number) =>
  Array.from({ length: Math.round((to - from) / HOUR_STEP) + 1 }, (_, i) => from + i * HOUR_STEP);

/** Hours with − and + for a small change, and a list to pick from (tap the number) for a big one. */
function HoursPicker({ value, label, max = 24, onChange }: { value: number; label: string; max?: number; onChange(hours: number): void }) {
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <Button
        variant="secondary"
        className="w-16! shrink-0 text-2xl!"
        aria-label={`${label}: half uur minder`}
        disabled={value <= HOUR_STEP}
        onClick={() => onChange(value - HOUR_STEP)}
      >
        −
      </Button>
      <span className="relative min-w-0">
        <select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="min-h-14 w-full cursor-pointer appearance-none rounded-xl bg-transparent px-2 text-center text-2xl font-bold underline decoration-gray-400 decoration-dotted underline-offset-8 focus:outline-2 focus:outline-emerald-700"
        >
          {steps(HOUR_STEP, max).map((h) => (
            <option key={h} value={h}>
              {formatHours(h)} uur
            </option>
          ))}
        </select>
      </span>
      <Button
        variant="secondary"
        className="w-16! shrink-0 text-2xl!"
        aria-label={`${label}: half uur meer`}
        disabled={value >= max}
        onClick={() => onChange(value + HOUR_STEP)}
      >
        +
      </Button>
    </div>
  );
}

export function DayCard({
  weekId,
  day,
  norm,
  active,
  locationById,
  regie,
  visits,
  proposed = [],
  alone = false,
  canReset,
  onChange,
  onReset,
}: {
  weekId: string;
  day: DayRecord;
  norm: number;
  active: WorkLocation[];
  locationById: Map<string, WorkLocation>;
  regie: ReadonlySet<string>;
  /** Stays at unknown places that day. */
  visits: { startMs: number; endMs: number; lat: number; lng: number; name?: string; address?: string }[];
  /** What the Timeline says about this day, for a day he filled in himself (see `differs`). */
  proposed?: HourEntry[];
  /** On its own screen: the name of the day is in the title, and an empty day starts with choosing a job. */
  alone?: boolean;
  canReset: boolean;
  onChange(day: DayRecord): void;
  onReset(): void;
}) {
  const { go, showToast } = useStore();
  const { date } = day;
  const total = dayTotal(day);
  const off = dayOff(day);
  const left = Math.max(0, norm - total - off);
  const empty = day.entries.length === 0 && off === 0;
  const holiday = holidayName(date);
  const edit = (patch: Partial<DayRecord>) => {
    const { differs: _settled, ...rest } = day;
    onChange({ ...rest, ...patch, manual: true });
  };
  const change = (index: number, update: (entry: HourEntry) => HourEntry) =>
    edit({ entries: day.entries.map((e, i) => (i === index ? update(e) : e)) });
  const removed = (text: string, patch: Partial<DayRecord>) => {
    edit(patch);
    showToast(text, () => onChange(day));
  };

  const available = active.filter((l) => !day.entries.some((e) => e.locationId === l.id));
  const [picking, setPicking] = useState(alone && day.entries.length === 0 && !day.offHours);
  const [filter, setFilter] = useState('');
  const words = normalizeName(filter).split(' ').filter(Boolean);
  const matching = available.filter((l) => {
    const text = normalizeName(`${l.werknummer} ${l.name} ${l.address}`);
    return words.every((w) => text.includes(w));
  });
  function stopPicking() {
    setPicking(false);
    setFilter('');
  }

  const short = shortDayMinutes(day, norm, regie);
  const isRegieDay = day.entries.some((e) => regie.has(e.locationId));
  const longVisit = empty
    ? [...visits].sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs)).find((v) => v.endMs - v.startMs >= LONG_STAY_MS)
    : undefined;

  return (
    <Card className="space-y-3" id={`dag-${date}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-xl font-bold">
          {alone ? (
            'Totaal'
          ) : (
            <>
              <span className="capitalize">{dayName(date)}</span>{' '}
              <span className="text-base font-normal text-gray-600">{formatDayMonth(date)}</span>
            </>
          )}
        </h2>
        <span className="text-xl font-bold whitespace-nowrap">{formatHours(total)} uur</span>
      </div>
      {holiday && (
        <p className="-mt-2">
          <span className="inline-block rounded-full bg-amber-100 px-3 py-0.5 text-sm font-semibold text-amber-900">
            Feestdag: {holiday}
          </span>
        </p>
      )}
      <DayRuler hours={total + off} norm={norm} />

      {empty && !longVisit && !picking && <p className="text-base text-gray-600">Nog niets ingevuld.</p>}
      {longVisit && (
        <Notice kind="warning">
          Je was van {timeOf(longVisit.startMs)} tot {timeOf(longVisit.endMs)}{' '}
          {longVisit.name || longVisit.address ? (
            <>
              bij <b>{longVisit.name || longVisit.address}</b>
            </>
          ) : (
            'op een plek die Uurwerk niet kent'
          )}
          . Was dat een klus?
          <Button
            variant="secondary"
            size="md"
            className="mt-3"
            onClick={() =>
              go({
                name: 'location',
                weekId,
                date,
                preset: { lat: longVisit.lat, lng: longVisit.lng, name: longVisit.name, address: longVisit.address },
              })
            }
          >
            Ja, maak er een klus van
          </Button>
        </Notice>
      )}

      {day.entries.map((entry, index) => {
        const location = locationById.get(entry.locationId);
        const address = addressLine(location);
        const label = locationLabel(location);
        return (
          <div key={entry.locationId} className="rounded-xl border border-gray-200 bg-gray-50 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-lg font-semibold break-words">{label}</p>
                {address && <p className="text-sm break-words text-gray-600">{address}</p>}
                <p className={`text-sm text-gray-600 ${address ? 'mt-1.5' : ''}`}>
                  {location?.regie && <b className="text-emerald-800">Regie · </b>}
                  {entry.measuredMinutes > 0 ? `Tijdlijn: ${formatMinutes(entry.measuredMinutes)}` : 'Zelf ingevuld'}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Haal ${label} weg`}
                className="-mt-1 -mr-1 min-h-12 min-w-12 text-2xl text-gray-600"
                onClick={() => removed(`${label} is weg van ${dayName(date)}.`, { entries: day.entries.filter((_, i) => i !== index) })}
              >
                ✕
              </button>
            </div>
            <HoursPicker value={entry.hours} label={`Uren ${label}`} onChange={(h) => change(index, (e) => withHours(e, h))} />
            {!location?.regie &&
              (entry.regieHours ? (
                <div className="mt-3 flex items-end gap-2">
                  <label className="block min-w-0 flex-1">
                    <span className="mb-1 block text-base font-semibold text-gray-800">Waarvan regie</span>
                    <select
                      className={selectClass}
                      value={entry.regieHours}
                      onChange={(e) => change(index, (x) => withRegie(x, Number(e.target.value)))}
                    >
                      {steps(HOUR_STEP, entry.hours).map((value) => (
                        <option key={value} value={value}>
                          {formatHours(value)} uur
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    aria-label="Geen regie"
                    className="min-h-14 min-w-12 text-2xl text-gray-600"
                    onClick={() => change(index, (x) => withRegie(x, 0))}
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="md"
                  className="mt-1"
                  onClick={() => change(index, (x) => withRegie(x, Math.min(1, x.hours)))}
                >
                  Een deel was regie
                </Button>
              ))}
          </div>
        );
      })}

      {off > 0 && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-lg font-semibold">Vrij</p>
            <button
              type="button"
              aria-label="Haal vrij weg"
              className="-mr-1 min-h-12 min-w-12 text-2xl text-gray-600"
              onClick={() => removed(`Vrij is weg van ${dayName(date)}.`, { offHours: undefined })}
            >
              ✕
            </button>
          </div>
          <HoursPicker value={off} label="Uren vrij" onChange={(h) => edit({ offHours: h })} />
        </div>
      )}

      {day.differs && proposed.length > 0 && (
        <Notice kind="warning">
          <b>Je Tijdlijn zegt iets anders:</b>{' '}
          {joinWords(proposed.map((e) => `${locationLabel(locationById.get(e.locationId))} (${formatHours(e.hours)} uur)`))}.
          <div className="mt-3 space-y-2">
            <Button variant="secondary" size="md" onClick={() => edit({ entries: proposed, offHours: undefined })}>
              Neem dat over
            </Button>
            <Button variant="secondary" size="md" onClick={() => edit({})}>
              Nee, laat het zo
            </Button>
          </div>
        </Notice>
      )}
      {short !== null && (
        <Notice kind="warning">
          <b>Klopt {formatHours(total)} uur?</b> Volgens je Tijdlijn was je er maar {formatMinutes(short)}.
          <div className="mt-3 space-y-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => edit({ entries: day.entries.map((e) => withHours(e, measuredHours(e.measuredMinutes))) })}
            >
              Nee, maak er {formatHours(day.entries.reduce((sum, e) => sum + measuredHours(e.measuredMinutes), 0))} uur van
            </Button>
            <Button variant="secondary" size="md" onClick={() => edit({})}>
              Ja, {formatHours(total)} uur klopt
            </Button>
          </div>
        </Notice>
      )}
      {!empty && short === null && !isRegieDay && !isWeekend(date) && total + off !== norm && (
        <Notice kind="warning">
          Dit is {formatHours(total + off)} uur. Normaal is {formatHours(norm)}.
        </Notice>
      )}

      {picking ? (
        <div className="space-y-2">
          <p className="text-lg font-semibold">Waar heb je gewerkt?</p>
          {available.length > 8 && (
            <input
              type="search"
              aria-label="Zoek klus"
              placeholder="Zoek op nummer, naam of adres"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              autoComplete="off"
              className="min-h-14 w-full rounded-xl border-2 border-gray-300 bg-white px-3 text-lg focus:border-emerald-700 focus:outline-none"
            />
          )}
          <ul
            className="divide-y divide-emerald-200 overflow-hidden rounded-xl border-2 border-emerald-300 bg-emerald-50"
            aria-label="Klussen"
          >
            {matching.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  className="min-h-14 w-full px-3 py-2 text-left active:bg-emerald-100"
                  onClick={() => {
                    const { entries, split } = addJob(day, l.id, norm, regie);
                    edit({ entries });
                    stopPicking();
                    if (split) showToast('De dag is verdeeld over je klussen. Klopt het niet? Pas de uren aan.', () => onChange(day));
                  }}
                >
                  <span className="block text-lg font-semibold break-words">{locationLabel(l)}</span>
                  {addressLine(l) && <span className="block text-sm break-words text-gray-600">{addressLine(l)}</span>}
                </button>
              </li>
            ))}
            {matching.length === 0 && words.length > 0 && <li className="p-3 text-base text-gray-600">Geen klus gevonden.</li>}
            <li>
              <button
                type="button"
                className="min-h-14 w-full px-3 py-2 text-left text-lg font-semibold text-emerald-800 active:bg-emerald-100"
                onClick={() => go({ name: 'location', weekId, date })}
              >
                + Nieuwe klus
              </button>
            </li>
          </ul>
          {alone && empty && !isWeekend(date) ? (
            <Button variant="secondary" onClick={() => { edit({ offHours: norm }); stopPicking(); }}>
              Ik was vrij
            </Button>
          ) : (
            <Button variant="ghost" size="md" onClick={stopPicking}>
              Annuleer
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
          <Button variant="secondary" size="md" onClick={() => setPicking(true)}>
            {day.entries.length > 0 ? '+ Nog een klus' : '+ Uren'}
          </Button>
          {left > 0 && !isWeekend(date) && off === 0 && (
            <Button variant="secondary" size="md" onClick={() => edit({ offHours: left })}>
              + Vrij
            </Button>
          )}
          {isWeekend(date) && empty && (
            <Button variant="secondary" size="md" onClick={() => edit({ skipped: true })}>
              Toch niet gewerkt
            </Button>
          )}
        </div>
      )}

      {day.manual && canReset && !day.differs && (
        <Button
          variant="ghost"
          size="md"
          onClick={() => {
            onReset();
            showToast('De uren uit je Tijdlijn staan er weer.', () => onChange(day));
          }}
        >
          Zet de uren uit je Tijdlijn terug
        </Button>
      )}
    </Card>
  );
}
