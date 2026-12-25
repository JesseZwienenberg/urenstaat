import { useMemo, useState } from 'react';
import { Button, Field, Fold, Notice, Page } from '../../components/ui';
import { mapUrl } from '../../lib/device';
import { dayName, formatDayShort, formatHours, formatMinutes, joinWords } from '../../lib/format';
import { holidayName } from '../../lib/holidays';
import { applyProposals, groupUnknown, isOutdated, weekendWork, weekOff, weekTotal, type UnknownPlace } from '../../lib/hours';
import { locationLabel } from '../../lib/location';
import { isWeekend, timeOf, todayKey } from '../../lib/tz';
import { weekDates } from '../../lib/week';
import { isOpenWeek } from '../../lib/week-status';
import { useStore } from '../../store';
import { PLACE_RADIUS, type DayRecord, type MarkedPlace, type WeekRecord } from '../../types';
import { DayCard } from './DayCard';
import { useDays } from './useDays';

export function HoursStep({ week }: { week: WeekRecord }) {
  const { locations, places, settings, updateWeek, deleteWeek, saveWeek, savePlace, go, home, ask, showToast } = useStore();
  const days = useDays(week);
  const { data, unknown, setDay, locationById } = days;
  const weekend = useMemo(() => weekendWork(week, data, settings), [week, data, settings]);
  const outdated = useMemo(
    () => isOpenWeek(week, todayKey()) && isOutdated(week, data, settings),
    [week, data, settings],
  );

  const dates = weekDates(week);
  const hasContent = (day: DayRecord | undefined) => Boolean(day && (day.entries.length > 0 || day.offHours));
  const shown = dates.filter(
    (d) => !isWeekend(d) || hasContent(week.days[d]) || (week.days[d]?.manual && !week.days[d]?.skipped),
  );
  const hidden = dates.filter((d) => !shown.includes(d));
  const suggested = hidden.filter((d) => weekend[d].length > 0 && !week.days[d]?.skipped);

  function recalculate() {
    const before = week;
    void updateWeek(week.id, (w) => applyProposals(w, locations, settings, places).week);
    showToast('De uren zijn opnieuw uitgerekend.', () => void saveWeek(before));
  }

  async function remove() {
    const ok = await ask({
      title: `Week ${week.isoWeek} verwijderen?`,
      text: 'Alle uren en materialen van deze week gaan weg.',
      yes: 'Ja, verwijder deze week',
      no: 'Nee, bewaar hem',
      danger: true,
    });
    if (!ok) return;
    await deleteWeek(week.id);
    showToast(`Week ${week.isoWeek} is verwijderd.`, () => void saveWeek(week));
    home();
  }

  const off = weekOff(week);

  return (
    <Page
      title="Controleer je uren"
      subtitle={`Stap 2 van 4 · Week ${week.isoWeek}`}
      footer={
        <>
          <p className="text-center text-lg font-semibold">
            Totaal: {formatHours(weekTotal(week))} uur{off > 0 && ` + ${formatHours(off)} vrij`}
          </p>
          <Button onClick={() => go({ name: 'week', weekId: week.id, step: 4 })}>Verder</Button>
        </>
      }
    >
      {week.importedAt === null && (
        <Notice kind="info">
          Je kunt je uren zelf invullen, of ze ophalen uit Google Maps.
          <Button variant="secondary" size="md" className="mt-3" onClick={() => go({ name: 'week', weekId: week.id, step: 2 })}>
            Haal mijn uren op
          </Button>
        </Notice>
      )}
      {outdated && (
        <Notice kind="info">
          Je klussen of instellingen zijn veranderd. De uren hieronder zijn gelijk gebleven.
          <Button variant="secondary" size="md" className="mt-3" onClick={recalculate}>
            Reken de uren opnieuw uit
          </Button>
        </Notice>
      )}

      {shown.map((date) => (
        <DayCard key={date} {...days.cardProps(date)} />
      ))}

      {suggested.map((date) => (
        <Notice key={date} kind="info">
          <b>Heb je {dayName(date)} gewerkt?</b> Volgens je Tijdlijn was je bij{' '}
          {joinWords(
            weekend[date].map((e) => `${locationLabel(locationById.get(e.locationId))} (${formatMinutes(e.measuredMinutes)})`),
          )}
          .
          <div className="mt-3 space-y-2">
            <Button variant="secondary" size="md" onClick={() => setDay({ date, manual: true, entries: weekend[date] })}>
              Ja, zet {formatHours(weekend[date].reduce((sum, e) => sum + e.hours, 0))} uur erbij
            </Button>
            <Button variant="ghost" size="md" onClick={() => setDay({ date, manual: true, skipped: true, entries: [] })}>
              Nee
            </Button>
          </div>
        </Notice>
      ))}

      {hidden.length > suggested.length && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
          {hidden
            .filter((d) => !suggested.includes(d))
            .map((date) => (
              <Button key={date} variant="secondary" size="md" onClick={() => setDay({ date, entries: [], manual: true })}>
                + {dayName(date)}
                {holidayName(date) && <span className="block text-sm font-normal">{holidayName(date)}</span>}
              </Button>
            ))}
        </div>
      )}

      <UnknownPlaces
        places={groupUnknown(unknown)}
        onJob={(place) =>
          go({
            name: 'location',
            weekId: week.id,
            preset: { lat: place.lat, lng: place.lng, name: place.name, address: place.address },
          })
        }
        onMark={(place) => {
          void savePlace(place, week.id);
          showToast(place.kind === 'work' ? 'Telt nu mee bij de klus erna.' : 'Deze plek telt niet mee.');
        }}
      />

      <Fold title="Meer">
        {week.importedAt !== null && (
          <>
            <Button variant="secondary" size="md" onClick={() => go({ name: 'week', weekId: week.id, step: 2 })}>
              Haal mijn uren opnieuw op
            </Button>
            <Button variant="secondary" size="md" onClick={recalculate}>
              Reken de uren opnieuw uit
            </Button>
          </>
        )}
        <Button variant="danger" size="md" onClick={remove}>
          Verwijder deze week
        </Button>
      </Fold>
    </Page>
  );
}

function UnknownPlaces({
  places,
  onJob,
  onMark,
}: {
  places: UnknownPlace[];
  onJob(place: UnknownPlace): void;
  onMark(place: MarkedPlace): void;
}) {
  if (places.length === 0) return null;
  return (
    <Fold title={places.length === 1 ? 'Je was ook op 1 andere plek' : `Je was ook op ${places.length} andere plekken`}>
      <p className="text-base text-gray-700">
        Hier was je onder werktijd, maar het is geen klus. Zeg één keer wat het is, dan vraagt Uurwerk het niet meer.
      </p>
      <ul className="space-y-3">
        {places.map((place) => (
          <UnknownItem key={`${place.lat},${place.lng}`} place={place} onJob={() => onJob(place)} onMark={onMark} />
        ))}
      </ul>
    </Fold>
  );
}

function UnknownItem({ place, onJob, onMark }: { place: UnknownPlace; onJob(): void; onMark(place: MarkedPlace): void }) {
  const [open, setOpen] = useState(false);
  // What the export says about this place, if anything, is offered as a suggestion.
  const [name, setName] = useState(place.name ?? '');
  const mark = (kind: MarkedPlace['kind']) =>
    onMark({
      id: crypto.randomUUID(),
      name: name.trim() || (kind === 'work' ? 'Winkel of werkplaats' : 'Privéplek'),
      lat: place.lat,
      lng: place.lng,
      radius: PLACE_RADIUS,
      kind,
    });

  return (
    <li className="space-y-2 rounded-xl border-2 border-gray-200 p-3">
      {place.visits.map((visit) => (
        <p key={visit.startMs} className="text-base font-semibold">
          {formatDayShort(visit.date)}, {timeOf(visit.startMs)} tot {timeOf(visit.endMs)}
        </p>
      ))}
      {(place.name || place.address) && (
        <p className="text-base text-gray-700">{[place.name, place.address].filter(Boolean).join(', ')}</p>
      )}
      <a
        href={mapUrl(place.lat, place.lng)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center text-base font-semibold text-emerald-800 underline underline-offset-4"
      >
        Bekijk op de kaart
      </a>
      {!open ? (
        <Button variant="secondary" size="md" onClick={() => setOpen(true)}>
          Wat is dit voor plek?
        </Button>
      ) : (
        <>
          <Button variant="secondary" size="md" onClick={onJob}>
            Een klus
          </Button>
          <Field
            label="Geen klus? Geef hem een naam (hoeft niet)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Bijvoorbeeld Bouwmarkt"
          />
          <Button variant="secondary" size="md" onClick={() => mark('work')}>
            Winkel of werkplaats
            <span className="block text-sm font-normal">Telt mee bij de klus erna</span>
          </Button>
          <Button variant="secondary" size="md" onClick={() => mark('private')}>
            Privé
            <span className="block text-sm font-normal">Telt niet mee</span>
          </Button>
        </>
      )}
    </li>
  );
}
