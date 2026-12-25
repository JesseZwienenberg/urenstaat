import { useEffect, useRef, useState } from 'react';
import { Button, ErrorNotice, Notice, Page, useError } from '../../components/ui';
import { dayName, formatHours, joinWords } from '../../lib/format';
import { importWeek, otherWeeks, type ImportResult } from '../../lib/importing';
import { weekTotal } from '../../lib/hours';
import { parseTimelineText, TimelineParseError } from '../../lib/timeline/parser';
import { todayKey } from '../../lib/tz';
import { useStore } from '../../store';
import type { WeekRecord } from '../../types';

const weekNames = (results: ImportResult[]) => `week ${joinWords(results.map((r) => String(r.week.isoWeek)))}`;

export function ImportStep({ week }: { week: WeekRecord }) {
  const { locations, places, settings, weeks, saveWeek, go, replace, back, previous, sharedFile, setSharedFile } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useError();
  const [result, setResult] = useState<ImportResult | null>(null);
  /** Nothing about this week in the file; `others` are the weeks it does have. */
  const [nothing, setNothing] = useState(false);
  const [others, setOthers] = useState<ImportResult[]>([]);
  const [othersDone, setOthersDone] = useState('');
  const hasJobs = locations.some((l) => !l.archived);

  async function importFile(file: File) {
    setBusy(true);
    setError('');
    setResult(null);
    setNothing(false);
    setOthers([]);
    setOthersDone('');
    try {
      const timeline = parseTimelineText(await file.text());
      const data = { locations, places };
      const imported = importWeek(week, timeline, data, settings);
      setOthers(otherWeeks(timeline, week, weeks, data, settings, todayKey()));
      if (imported.useful) {
        await saveWeek(imported.week);
        setResult(imported);
      } else setNothing(true);
    } catch (err) {
      setError(
        err instanceof TimelineParseError
          ? err.message
          : 'Dit bestand kan niet worden gelezen. Haal het opnieuw uit je telefoon en probeer het nog eens.',
      );
    } finally {
      setBusy(false);
    }
  }

  // A file shared into the app from Android is used straight away.
  const consumed = useRef(false);
  useEffect(() => {
    if (sharedFile && !consumed.current) {
      consumed.current = true;
      setSharedFile(null);
      void importFile(sharedFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedFile]);

  async function fillOthers() {
    for (const other of others) await saveWeek(other.week);
    setOthersDone(`${weekNames(others)[0].toUpperCase()}${weekNames(others).slice(1)} ${others.length === 1 ? 'is' : 'zijn'} ook ingevuld. Je vindt ${others.length === 1 ? 'hem' : 'ze'} op het beginscherm.`);
    setOthers([]);
  }

  async function goToOther(other: ImportResult) {
    await saveWeek(other.week);
    replace({ name: 'week', weekId: other.week.id, step: 3 });
  }

  // Opened from "Controleer je uren": return there instead of stacking a second hours screen.
  const fromHours = previous?.name === 'week' && previous.weekId === week.id && previous.step === 3;
  const next = () => (fromHours ? back() : go({ name: 'week', weekId: week.id, step: 3 }));
  const hasOwnDays = Object.values(week.days).some((d) => d.manual && (d.entries.length > 0 || d.offHours));
  const done = result !== null || week.importedAt !== null;
  const last = others[others.length - 1];

  return (
    <Page
      title="Haal je uren op"
      subtitle={`Stap 1 van 4 · Week ${week.isoWeek}`}
      footer={
        <Button variant={done ? 'primary' : 'secondary'} onClick={next}>
          {done ? 'Verder' : 'Zelf invullen'}
        </Button>
      }
    >
      <ErrorNotice error={error} />

      {result && result.jobDays.length > 0 && (
        <Notice kind="ok" reveal>
          <b>Gelukt!</b> Je was op {result.jobDays.length} {result.jobDays.length === 1 ? 'dag' : 'dagen'} bij een klus. Er
          staat nu {formatHours(weekTotal(result.week))} uur klaar.
          Tik op Verder om het na te kijken.
        </Notice>
      )}
      {result && Object.values(result.week.days).some((d) => d.differs) && (
        <Notice kind="warning">
          Bij{' '}
          <b>
            {joinWords(
              Object.values(result.week.days)
                .filter((d) => d.differs)
                .map((d) => dayName(d.date)),
            )}
          </b>{' '}
          zegt je Tijdlijn iets anders dan je zelf hebt ingevuld. Jouw uren zijn blijven staan. Kijk het straks even na.
        </Notice>
      )}
      {result && result.jobDays.length === 0 && (
        <Notice kind="warning" reveal>
          <b>{hasJobs ? 'Geen van je klussen gevonden.' : 'Je hebt nog geen klussen.'}</b>{' '}
          {hasJobs
            ? 'Volgens je Tijdlijn was je deze week wel op andere plekken.'
            : 'Het bestand is goed, maar Uurwerk weet nog niet waar je werkt.'}{' '}
          Tik op Verder. Daar zie je waar je was en maak je er een klus van.
        </Notice>
      )}
      {nothing && (
        <Notice kind="warning" reveal>
          <b>In dit bestand staat geen werk voor week {week.isoWeek}.</b>{' '}
          {last ? (
            <>
              Wel voor {weekNames(others)}.
              <Button variant="secondary" size="md" className="mt-3" onClick={() => goToOther(last)}>
                Vul week {last.week.isoWeek} in
              </Button>
            </>
          ) : (
            'Is het een oud bestand? Haal dan een nieuw bestand uit je telefoon. Je kunt je uren ook zelf invullen.'
          )}
        </Notice>
      )}
      {result && others.length > 0 && (
        <Notice kind="info">
          In dit bestand staat ook werk voor <b>{weekNames(others)}</b>.
          <Button variant="secondary" size="md" className="mt-3" onClick={fillOthers}>
            Vul {others.length === 1 ? 'die week' : 'die weken'} ook in
          </Button>
        </Notice>
      )}
      {othersDone && <Notice kind="ok">{othersDone}</Notice>}

      {!result && !nothing && (week.importedAt !== null || hasOwnDays) && (
        <Notice kind="info">Dagen die je zelf hebt ingevuld of veranderd, blijven zoals ze zijn.</Notice>
      )}
      {!result && !nothing && !hasJobs && (
        <Notice kind="info">
          Je hebt nog geen klussen. Zet die er eerst in, dan kan Uurwerk je uren uitrekenen.
          <Button variant="secondary" size="md" className="mt-3" onClick={() => go({ name: 'location', weekId: week.id })}>
            + Nieuwe klus
          </Button>
        </Notice>
      )}
      {!result && !nothing && (
        <p className="text-lg text-gray-700">
          Google Maps houdt bij waar je bent geweest: je <b>Tijdlijn</b>. Kies dat bestand, dan rekent Uurwerk je uren uit.
        </p>
      )}

      <label
        className={`flex min-h-16 w-full cursor-pointer items-center justify-center rounded-xl px-4 text-center text-xl font-semibold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-emerald-700 ${
          busy
            ? 'bg-gray-500 text-white'
            : done
              ? 'border-2 border-emerald-700 bg-white text-emerald-800'
              : 'bg-emerald-700 text-white active:bg-emerald-800'
        }`}
      >
        {busy ? 'Even wachten…' : done || nothing ? 'Kies een ander bestand' : 'Kies Tijdlijn-bestand'}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void importFile(file);
          }}
        />
      </label>
      <Button variant="secondary" onClick={() => go({ name: 'help' })}>
        Hoe kom ik aan dit bestand?
      </Button>
    </Page>
  );
}
