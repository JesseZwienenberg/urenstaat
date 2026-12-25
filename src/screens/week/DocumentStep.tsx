import { useEffect, useMemo, useState } from 'react';
import { TimesheetPreview } from '../../components/TimesheetPreview';
import { Button, Card, ErrorNotice, Fold, Notice, Page, useError } from '../../components/ui';
import { canShareFile, downloadFile, shareFile } from '../../lib/device';
import { dayName, formatDayMonth, formatHours, formatMinutes, joinWords } from '../../lib/format';
import { holidayName } from '../../lib/holidays';
import { dayOff, dayTotal, shortDayMinutes, usedJobs, weekOff, weekTotal } from '../../lib/hours';
import { byWerknummer, hasWerknummer, placeName } from '../../lib/location';
import { buildTimesheet, timesheetText } from '../../lib/timesheet';
import { isWeekend, todayKey } from '../../lib/tz';
import { weekDates } from '../../lib/week';
import { isEmptyWeek, shareStatus, weekSignature } from '../../lib/week-status';
import { useStore } from '../../store';
import type { WeekRecord } from '../../types';

/** A spirit level: the bubble sits between the marks when every day has its hours, and drifts off when not. */
function Waterpas({ tilt }: { tilt: -1 | 0 | 1 }) {
  return (
    <div
      role="img"
      aria-label={tilt === 0 ? 'Waterpas: alle dagen kloppen' : 'Waterpas: niet alle dagen kloppen'}
      className="mx-auto mt-3 flex h-7 w-40 items-center justify-center rounded-md bg-yellow-400"
    >
      <div className="relative h-4 w-20 overflow-hidden rounded-full border border-lime-800/30 bg-lime-200">
        <div className="absolute inset-y-0 left-[calc(50%-11px)] w-px bg-gray-800/50" />
        <div className="absolute inset-y-0 left-[calc(50%+10px)] w-px bg-gray-800/50" />
        <div
          className="absolute top-1/2 h-2.5 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 transition-[left] duration-700"
          style={{ left: `${50 + tilt * 30}%` }}
        />
      </div>
    </div>
  );
}

export function DocumentStep({ week }: { week: WeekRecord }) {
  const { settings, locations, tools, updateWeek, go, back, previous, home } = useStore();
  const [error, setError] = useError();
  const [done, setDone] = useState('');
  const [manualCopy, setManualCopy] = useState(false);
  // Typed text is kept here, so the cursor never jumps while the week is being saved.
  const [note, setNote] = useState(week.note ?? '');
  const sheet = useMemo(() => buildTimesheet({ week, settings, locations, tools }), [week, settings, locations, tools]);

  const status = shareStatus(week);
  const total = weekTotal(week);
  const off = weekOff(week);
  const today = todayKey();
  const regie = new Set(locations.filter((l) => l.regie).map((l) => l.id));

  // What he may have overlooked. Days still to come and public holidays are not missing.
  const workdays = weekDates(week).filter((d) => !isWeekend(d));
  const sum = (d: string) => dayTotal(week.days[d]) + dayOff(week.days[d]);
  const empty = workdays.filter((d) => sum(d) === 0 && d <= today && !holidayName(d));
  const short = workdays.flatMap((d) => {
    const minutes = shortDayMinutes(week.days[d], settings.normHours, regie);
    return minutes === null ? [] : [{ date: d, minutes }];
  });
  const other = workdays.filter(
    (d) =>
      sum(d) > 0 &&
      sum(d) !== settings.normHours &&
      !week.days[d].entries.some((e) => regie.has(e.locationId)) &&
      !short.some((s) => s.date === d),
  );
  // Filled in by hand, while the Timeline has other jobs for that day.
  const differs = workdays.filter((d) => week.days[d]?.differs);
  // Too few hours tilts the level one way, too many the other.
  const surplus = other.reduce((all, d) => all + sum(d) - settings.normHours, 0);
  const tilt = empty.length > 0 || short.length > 0 || differs.length > 0 || total + off === 0 ? -1 : other.length === 0 ? 0 : surplus > 0 ? 1 : -1;

  // Jobs on this week's timesheet whose werknummer is not known yet: that cell stays empty.
  const onSheet = new Set([...usedJobs(week), ...week.tools.map((u) => u.locationId)]);
  const withoutNumber = locations.filter((l) => onSheet.has(l.id) && !hasWerknummer(l)).sort(byWerknummer);

  // The PDF is built as soon as this screen opens. Android only opens the share
  // sheet if navigator.share is called directly from the tap, with no waiting in between.
  const [file, setFile] = useState<File | null>(null);
  const content = JSON.stringify([sheet, week.isoYear, week.isoWeek]);
  useEffect(() => {
    let cancelled = false;
    setFile(null);
    // Loaded on demand: the PDF library is the largest part of the app.
    import('../../lib/pdf')
      .then(({ buildPdf, pdfFileName }) => {
        const doc = buildPdf({ week, settings, locations, tools });
        const built = new File([doc.output('blob')], pdfFileName(week), { type: 'application/pdf' });
        if (!cancelled) setFile(built);
      })
      .catch(() => {
        if (!cancelled) setError('Het maken van de urenstaat is mislukt. Ga terug en probeer het opnieuw.');
      });
    return () => {
      cancelled = true;
    };
    // Only when something on the sheet changed; not when the week is marked as shared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  const remember = (how: 'shared' | 'saved') =>
    updateWeek(week.id, (w) => ({ ...w, sharedAt: Date.now(), sharedHow: how, sharedAs: weekSignature(w) }));

  function save() {
    if (!file) return;
    downloadFile(file);
    setDone(`De urenstaat staat in de map Downloads, als “${file.name}”.`);
    void remember('saved');
  }

  async function share() {
    if (!file) return;
    setError('');
    setDone('');
    if (!canShareFile(file)) return save();
    try {
      if (!(await shareFile(file))) return;
      setDone('Gedeeld. Klaar is Kees.');
      void remember('shared');
    } catch {
      // Sharing refused by the phone: save the file instead, so he still has it.
      downloadFile(file);
      setDone(`Delen lukte niet. De urenstaat staat nu in de map Downloads, als “${file.name}”. Deel hem vanuit daar.`);
      void remember('saved');
    }
  }

  /** For changes the app cannot make: the same content as plain text, to paste and edit elsewhere. */
  async function copyText() {
    setError('');
    setDone('');
    setManualCopy(false);
    try {
      await navigator.clipboard.writeText(timesheetText(sheet));
      setDone('Tekst gekopieerd. Je kunt hem nu ergens plakken, bijvoorbeeld in Word of Excel.');
    } catch {
      setManualCopy(true);
    }
  }

  const goTo = (step: 3 | 4) =>
    previous?.name === 'week' && previous.weekId === week.id && previous.step === step
      ? back()
      : go({ name: 'week', weekId: week.id, step });
  const finished = status.kind === 'shared';
  const dayNames = (dates: string[]) => joinWords(dates.map(dayName));

  return (
    <Page
      title="Deel je urenstaat"
      subtitle={`Stap 4 van 4 · Week ${week.isoWeek}`}
      footer={
        isEmptyWeek(week) ? (
          <Button onClick={() => goTo(3)}>Vul je uren in</Button>
        ) : finished ? (
          <>
            <Button onClick={home}>Klaar</Button>
            <Button variant="secondary" onClick={share} disabled={!file}>
              Nog een keer delen
            </Button>
          </>
        ) : (
          <Button size="xl" onClick={share} disabled={!file}>
            {file ? 'Deel urenstaat' : 'Even wachten…'}
            {file && <span className="block text-base font-normal">Bijvoorbeeld met WhatsApp of mail</span>}
          </Button>
        )
      }
    >
      <ErrorNotice error={error} />
      {done && (
        <Notice key={done} kind="ok" reveal>
          {done}
        </Notice>
      )}
      {!done && status.kind === 'shared' && (
        <Notice kind="ok">
          ✓ {status.how === 'saved' ? 'Bewaard op je telefoon' : 'Gedeeld'} op {formatDayMonth(status.date)}.
        </Notice>
      )}
      {!done && status.kind === 'changed' && (
        <Notice kind="warning">
          <b>Je hebt iets veranderd</b> sinds je hem deelde op {formatDayMonth(status.date)}. Deel hem opnieuw.
        </Notice>
      )}

      <Card className="space-y-1 text-center">
        <p className="text-base text-gray-600">Totaal deze week</p>
        <p className="text-4xl font-bold">{formatHours(total)} uur</p>
        <p className="text-base text-gray-600">
          {off > 0 && `${formatHours(off)} uur vrij · `}
          {sheet.tools.rows.length === 0
            ? 'geen materialen'
            : `${sheet.tools.rows.length} ${sheet.tools.rows.length === 1 ? 'materiaal' : 'materialen'}`}
        </p>
        <Waterpas tilt={tilt} />
      </Card>

      {!isEmptyWeek(week) && !finished && (empty.length > 0 || short.length > 0 || other.length > 0 || differs.length > 0) && (
        <Notice kind="warning">
          <b>Klopt dit?</b>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {empty.length > 0 && (
              <li>
                Op {dayNames(empty)} {empty.length === 1 ? 'staat' : 'staan'} nog geen uren.
              </li>
            )}
            {differs.length > 0 && <li>Op {dayNames(differs)} zegt je Tijdlijn iets anders dan je hebt ingevuld.</li>}
            {short.map(({ date, minutes }) => (
              <li key={date}>
                Op {dayName(date)} staat {formatHours(dayTotal(week.days[date]))} uur, maar je was er{' '}
                {formatMinutes(minutes)}.
              </li>
            ))}
            {other.map((date) => (
              <li key={date}>
                Op {dayName(date)} staat {formatHours(sum(date))} uur. Normaal is {formatHours(settings.normHours)}.
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="md" className="mt-3" onClick={() => goTo(3)}>
            Uren aanpassen
          </Button>
        </Notice>
      )}
      {settings.name.trim() === '' && settings.company.trim() === '' && (
        <Notice kind="info">
          Je naam staat nog niet op de urenstaat.
          <Button variant="secondary" size="md" className="mt-3" onClick={() => go({ name: 'name' })}>
            Vul je naam in
          </Button>
        </Notice>
      )}
      {withoutNumber.length > 0 && (
        <Notice kind="warning">
          Nog geen werknummer bij {joinWords(withoutNumber.map(placeName))}. Dat vak blijft leeg.
          {withoutNumber.map((l) => (
            <Button key={l.id} variant="secondary" size="md" className="mt-3" onClick={() => go({ name: 'location', id: l.id, weekId: week.id })}>
              {withoutNumber.length === 1 ? 'Vul werknummer in' : `Vul werknummer in: ${placeName(l)}`}
            </Button>
          ))}
        </Notice>
      )}

      <label className="block">
        <span className="mb-1 block text-base font-semibold text-gray-800">Opmerking (hoeft niet)</span>
        <textarea
          rows={3}
          value={note}
          onChange={(e) => {
            const value = e.target.value;
            setNote(value);
            void updateWeek(week.id, ({ note: _old, ...rest }) => (value.trim() === '' ? rest : { ...rest, note: value }));
          }}
          placeholder="Bijvoorbeeld: woensdag eerder weg, tandarts"
          className="w-full rounded-xl border-2 border-gray-300 bg-white p-3 text-lg focus:border-emerald-700 focus:outline-none"
        />
        <span className="mt-1 block text-sm text-gray-600">Komt onderaan de urenstaat te staan.</span>
      </label>

      <h2 className="pt-2 text-xl font-bold">Zo ziet hij eruit</h2>
      <TimesheetPreview sheet={sheet} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Button variant="secondary" size="md" onClick={() => goTo(3)}>
          Uren aanpassen
        </Button>
        <Button variant="secondary" size="md" onClick={() => goTo(4)}>
          Materialen aanpassen
        </Button>
      </div>

      <Fold title="Op een andere manier">
        <Button variant="secondary" size="md" onClick={save} disabled={!file}>
          Bewaar op mijn telefoon
        </Button>
        <Button variant="secondary" size="md" onClick={copyText}>
          Kopieer als tekst
        </Button>
        {manualCopy && (
          <>
            <p className="text-base">
              Kopiëren lukte niet vanzelf. Houd je vinger op de tekst hieronder, kies Alles selecteren en dan Kopiëren.
            </p>
            <textarea
              readOnly
              rows={10}
              value={timesheetText(sheet)}
              onFocus={(e) => e.target.select()}
              className="w-full rounded-xl border-2 border-gray-300 p-2 font-mono text-sm"
            />
          </>
        )}
      </Fold>
    </Page>
  );
}
