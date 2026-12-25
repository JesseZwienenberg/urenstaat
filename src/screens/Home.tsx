import { useState } from 'react';
import { BackupButton } from '../components/BackupButton';
import { Button, Card, Fold, Notice, Page } from '../components/ui';
import { backupDue } from '../lib/backup';
import { dayName, formatDayMonth, formatDayShort, formatHours, formatRange, joinWords } from '../lib/format';
import { holidayName } from '../lib/holidays';
import { dayOff, dayTotal, weekOff, weekTotal } from '../lib/hours';
import { locationLabel } from '../lib/location';
import { addDays, isWeekend, todayKey, weekdayOf } from '../lib/tz';
import { useToday } from '../lib/useToday';
import { isoWeekOf, shiftWeek, weekDates, weekId, type IsoWeek } from '../lib/week';
import {
  emptyWeekFor,
  isEmptyWeek,
  isFilled,
  lastWorkday,
  missingDays,
  shareStatus,
  weekOfDay,
  weekToDo,
} from '../lib/week-status';
import { useStore, type Screen } from '../store';
import type { WeekRecord } from '../types';

/** How many saved weeks the start screen shows before "Oudere weken". */
const RECENT_WEEKS = 6;

/** Where a week opens: a new file goes in first, a finished week shows its timesheet. */
function weekScreen(id: string, week: WeekRecord | undefined, hasFile: boolean): Screen {
  const status = week && shareStatus(week).kind;
  const step = hasFile || isEmptyWeek(week) ? 2 : status === 'shared' ? 5 : 3;
  return { name: 'week', weekId: id, step };
}

/** Every workday has hours: only sharing is left to do. */
const isReady = (week: WeekRecord | undefined) => !isEmptyWeek(week) && missingDays(week!).length === 0;

const verb = (week: WeekRecord | undefined) => (isEmptyWeek(week) ? 'invullen' : isReady(week) ? 'delen' : 'afmaken');

/** Where the button of a week leads: straight to sharing when all days are filled in. */
function finishScreen(id: string, week: WeekRecord | undefined, hasFile: boolean): Screen {
  if (!hasFile && isReady(week)) return { name: 'week', weekId: id, step: 5 };
  return weekScreen(id, week, hasFile);
}

export function Home() {
  const { weeks, locations, settings, go, sharedFile, saveSettings } = useStore();
  const [backupMade, setBackupMade] = useState(false);
  const today = useToday();
  const saved = Object.values(weeks)
    .filter((w) => !isEmptyWeek(w))
    .sort((a, b) => b.id.localeCompare(a.id));
  const hasJobs = locations.some((l) => !l.archived);
  const hasName = settings.name.trim() !== '' || settings.company.trim() !== '';
  // Only for someone who has nothing yet, not for who has been using the app without a name.
  const starting = saved.length === 0 && (!hasName || !hasJobs);

  const next = weekToDo(weeks, today);
  const nextId = next && weekId(next);
  const current = isoWeekOf(today);
  const currentId = weekId(current);
  // Last week, as long as it still has to be shared. When there is nothing in it yet it only comes first for
  // who fills in whole weeks; once this week has been started day by day, it was simply not used.
  const lastWeek =
    !nextId || nextId === currentId
      ? null
      : !isEmptyWeek(weeks[nextId])
        ? 'first'
        : !isEmptyWeek(weeks[currentId])
          ? null
          : saved.length > 0
            ? 'first'
            : 'after';
  const lastWeekButton = next && nextId && (
    <Button
      variant={lastWeek === 'first' ? 'primary' : 'secondary'}
      size={lastWeek === 'first' ? 'xl' : 'lg'}
      onClick={() => go(finishScreen(nextId, weeks[nextId], Boolean(sharedFile)))}
    >
      Week {next.isoWeek} {verb(weeks[nextId])}
      <span className="block text-base font-normal">{formatRange(weekDates(next))}</span>
    </Button>
  );
  // This week has its own card above the list.
  const earlier = saved.filter((w) => w.id !== currentId);

  // Decided once: the card stays after making the backup, to show that it worked.
  const [remind, setRemind] = useState(() => backupDue(settings, saved, Date.now()));

  return (
    <Page title="Uurwerk" showBack={false}>
      {sharedFile && (
        <Notice kind="ok">
          <b>Je Tijdlijn-bestand is binnen.</b> Kies hieronder voor welke week het is.
        </Notice>
      )}

      {starting ? (
        <FirstSteps hasName={hasName} hasJobs={hasJobs} />
      ) : (
        <>
          {lastWeek === 'first' && lastWeekButton}
          {!sharedFile && <TodayCard date={today} />}
          <ThisWeek today={today} />
          {lastWeek === 'after' && lastWeekButton}
          <Button variant="secondary" onClick={() => go({ name: 'pick-week' })}>
            Andere week kiezen
          </Button>
        </>
      )}

      {remind && (
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Tijd voor een back-up</h2>
          <p className="text-base text-gray-700">
            Alles staat alleen op deze telefoon. Met een back-up raak je niets kwijt als hij stukgaat.
          </p>
          <BackupButton onDone={() => setBackupMade(true)} />
          {!backupMade && (
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                setRemind(false);
                void saveSettings({ backupSnoozedAt: Date.now() });
              }}
            >
              Later
            </Button>
          )}
        </Card>
      )}

      {/* Sized in rem: with large text the buttons go below each other instead of running out of their box. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
        {starting ? (
          <Button variant="secondary" size="md" className="min-h-14!" onClick={() => go({ name: 'settings', restore: true })}>
            Ik heb een back-up
          </Button>
        ) : (
          <>
            <Button variant="secondary" size="md" className="min-h-14!" onClick={() => go({ name: 'locations' })}>
              Klussen
            </Button>
            <Button variant="secondary" size="md" className="min-h-14!" onClick={() => go({ name: 'tools' })}>
              Materialen
            </Button>
          </>
        )}
        {saved.length > 0 && (
          <Button variant="secondary" size="md" className="min-h-14!" onClick={() => go({ name: 'overview' })}>
            Overzicht per klus
          </Button>
        )}
        <Button variant="secondary" size="md" className="min-h-14!" onClick={() => go({ name: 'settings' })}>
          Instellingen
        </Button>
      </div>

      {earlier.length > 0 && (
        <>
          <h2 className="pt-2 text-xl font-bold">Andere weken</h2>
          {earlier.slice(0, RECENT_WEEKS).map((week) => (
            <WeekRow key={week.id} week={week} />
          ))}
          {earlier.length > RECENT_WEEKS && (
            <Fold title={`Oudere weken (${earlier.length - RECENT_WEEKS})`}>
              {[...new Set(earlier.slice(RECENT_WEEKS).map((w) => w.isoYear))].map((year) => (
                <div key={year} className="space-y-3">
                  <h3 className="text-lg font-bold">{year}</h3>
                  {earlier
                    .slice(RECENT_WEEKS)
                    .filter((w) => w.isoYear === year)
                    .map((week) => (
                      <WeekRow key={week.id} week={week} />
                    ))}
                </div>
              ))}
            </Fold>
          )}
        </>
      )}
    </Page>
  );
}

/** The question of the day: where did he work today? One tap when it was the same as last time. */
function TodayCard({ date }: { date: string }) {
  const { weeks, locations, go, updateWeek, showToast } = useStore();
  const id = weekOfDay(date);
  const week = weeks[id];
  const day = week?.days[date];
  const locationById = new Map(locations.map((l) => [l.id, l]));
  const holiday = holidayName(date);
  const last = lastWorkday(date, weeks, locations);
  const open = () => go({ name: 'day', date });
  const title = `${dayName(date)} ${formatDayMonth(date)}`;

  if (isFilled(day)) {
    return (
      <Card className="space-y-3">
        <div>
          <p className="text-base font-semibold text-emerald-800">✓ Vandaag is ingevuld</p>
          <ul className="mt-1 space-y-1">
            {day!.entries.map((e) => (
              <li key={e.locationId} className="flex items-baseline justify-between gap-3 text-lg">
                <span className="min-w-0 font-semibold wrap-anywhere">{locationLabel(locationById.get(e.locationId))}</span>
                <span className="shrink-0 whitespace-nowrap">{formatHours(e.hours)} uur</span>
              </li>
            ))}
            {day!.offHours && (
              <li className="flex items-baseline justify-between gap-3 text-lg">
                <span className="font-semibold">Vrij</span>
                <span className="whitespace-nowrap">{formatHours(day!.offHours)} uur</span>
              </li>
            )}
          </ul>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
          <Button variant="secondary" size="md" onClick={open}>
            Wijzig
          </Button>
          {day!.entries.length > 0 && (
            <Button variant="secondary" size="md" onClick={() => go({ name: 'week', weekId: id, step: 4, date })}>
              + Materiaal
            </Button>
          )}
        </div>
      </Card>
    );
  }

  // Not a workday, or the week is done: nothing to ask. The week below still has the day.
  if (isWeekend(date) || (week && shareStatus(week).kind === 'shared')) return null;
  if (holiday) {
    return (
      <Card className="space-y-3">
        <p className="text-lg">
          Vandaag is het <b>{holiday}</b>.
        </p>
        <Button variant="secondary" size="md" onClick={open}>
          Toch gewerkt? Vul in
        </Button>
      </Card>
    );
  }

  function sameAsLast() {
    if (!last) return;
    // Only jobs and hours: how much of it was regie differs from day to day.
    const entries = last.entries.map((e) => ({ locationId: e.locationId, hours: e.hours, measuredMinutes: 0 }));
    void updateWeek(id, (w) => ({ ...w, days: { ...w.days, [date]: { date, manual: true, entries } } }));
    showToast('Vandaag is ingevuld.', () =>
      void updateWeek(id, (w) => {
        const { [date]: _today, ...days } = w.days;
        return { ...w, days };
      }),
    );
  }

  // Someone who fills in the whole week at once has an empty week on Friday: then the week comes first.
  const weekFirst = isEmptyWeek(week) && weekdayOf(date) === 5;
  return (
    <Card className="space-y-3">
      <div>
        <p className="text-base text-gray-600 first-letter:uppercase">{title}</p>
        <h2 className="text-xl font-bold">Waar heb je vandaag gewerkt?</h2>
      </div>
      {last && (
        <Button size="xl" onClick={sameAsLast}>
          Net als {last.date === addDays(date, -1) ? 'gisteren' : dayName(last.date)}
          {last.entries.map((e) => (
            <span key={e.locationId} className="block text-base font-normal">
              {locationLabel(locationById.get(e.locationId))}, <span className="whitespace-nowrap">{formatHours(e.hours)} uur</span>
            </span>
          ))}
        </Button>
      )}
      <Button variant={last || weekFirst ? 'secondary' : 'primary'} onClick={open}>
        {last ? 'Iets anders' : 'Vul vandaag in'}
      </Button>
    </Card>
  );
}

/** This week at a glance: a tap on a day opens it. */
function ThisWeek({ today }: { today: string }) {
  const { weeks, go, sharedFile } = useStore();
  const current = isoWeekOf(today);
  const id = weekId(current);
  const week = weeks[id] ?? emptyWeekFor(id);
  const status = shareStatus(week);
  const dates = weekDates(week).filter((d) => !isWeekend(d) || isFilled(week.days[d]) || d === today);
  const byDay = Object.values(week.days).some((d) => d.manual && isFilled(d));
  // Only for who fills in day by day; otherwise every day before the import would be "forgotten".
  const forgotten = byDay && status.kind !== 'shared' ? missingDays(week, addDays(today, -1)) : [];
  const ready = isReady(week);
  const primary = Boolean(sharedFile) || status.kind === 'changed' || ready || isWeekend(today) || (weekdayOf(today) === 5 && isEmptyWeek(week));
  const off = weekOff(week);

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-xl font-bold">
          Week {current.isoWeek}
        </h2>
        <span className="text-lg font-semibold whitespace-nowrap">
          {formatHours(weekTotal(week))} uur{off > 0 && ` + ${formatHours(off)} vrij`}
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))] gap-1.5">
        {dates.map((d) => {
          const hours = dayTotal(week.days[d]);
          const free = !hours && dayOff(week.days[d]) > 0;
          const missing = forgotten.includes(d);
          const text = hours ? formatHours(hours) : free ? 'vrij' : holidayName(d) ? 'feest' : missing ? '?' : '–';
          const spoken = hours ? `${formatHours(hours)} uur` : free ? 'vrij' : (holidayName(d) ?? 'nog leeg');
          return (
            <button
              key={d}
              type="button"
              aria-label={`${dayName(d)}, ${spoken}`}
              aria-current={d === today ? 'date' : undefined}
              onClick={() => go({ name: 'day', date: d })}
              className={`flex min-h-16 flex-col items-center justify-center rounded-lg border-2 ${
                missing
                  ? 'border-amber-500 bg-amber-50 text-amber-900'
                  : hours || free
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-gray-300 bg-white text-gray-700'
              } ${d === today ? 'ring-2 ring-gray-800 ring-offset-1' : ''}`}
            >
              <span className="text-sm">{formatDayShort(d).slice(0, 2)}</span>
              <span className={`font-bold ${text.length > 3 ? 'text-sm' : 'text-lg'}`}>{text}</span>
            </button>
          );
        })}
      </div>
      {forgotten.length > 0 && (
        <p className="text-base text-amber-900">
          <b>{joinWords(forgotten.map(dayName)).replace(/^./, (c) => c.toUpperCase())}</b> {forgotten.length === 1 ? 'is' : 'zijn'} nog leeg. Tik
          op de dag om hem in te vullen.
        </p>
      )}
      {status.kind === 'changed' && (
        <Notice kind="warning">Je hebt iets veranderd na het delen. Deel de week opnieuw.</Notice>
      )}
      {status.kind === 'shared' ? (
        <>
          <Notice kind="ok">
            <b>Je bent bij.</b> Week {current.isoWeek} is {status.how === 'saved' ? 'bewaard' : 'gedeeld'} op{' '}
            {formatDayMonth(status.date)}.
          </Notice>
          <Button variant="secondary" size="md" onClick={() => go({ name: 'week', weekId: id, step: 5 })}>
            Bekijk week {current.isoWeek}
          </Button>
        </>
      ) : (
        <Button
          variant={primary ? 'primary' : 'secondary'}
          size={primary ? 'xl' : 'md'}
          onClick={() => go(finishScreen(id, weeks[id], Boolean(sharedFile)))}
        >
          {primary || isEmptyWeek(week) ? `Week ${current.isoWeek} ${verb(weeks[id])}` : 'Bekijk de hele week'}
          {primary && <span className="block text-base font-normal">{formatRange(weekDates(current))}</span>}
        </Button>
      )}
    </Card>
  );
}

function WeekRow({ week }: { week: WeekRecord }) {
  const { go, sharedFile } = useStore();
  const status = shareStatus(week);
  const off = weekOff(week);
  return (
    <button
      type="button"
      onClick={() => go(weekScreen(week.id, week, Boolean(sharedFile)))}
      className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 text-left shadow-sm active:bg-gray-100"
    >
      <span className="min-w-0">
        <span className="block text-lg font-semibold">Week {week.isoWeek}</span>
        <span className="block text-base text-gray-600">{formatRange(weekDates(week))}</span>
        {status.kind === 'shared' && (
          <span className="block text-base font-semibold text-emerald-800">
            ✓ {status.how === 'saved' ? 'Bewaard' : 'Gedeeld'} op {formatDayMonth(status.date)}
          </span>
        )}
        {status.kind === 'changed' && (
          <span className="block text-base font-semibold text-amber-900">Veranderd na het delen</span>
        )}
        {status.kind === 'open' && <span className="block text-base font-semibold text-amber-900">Nog niet gedeeld</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-lg font-semibold whitespace-nowrap">{formatHours(weekTotal(week))} uur ›</span>
        {off > 0 && <span className="block text-sm whitespace-nowrap text-gray-600">+ {formatHours(off)} vrij</span>}
      </span>
    </button>
  );
}

/** The very first time: three steps, with only the one that is next as a big button. */
function FirstSteps({ hasName, hasJobs }: { hasName: boolean; hasJobs: boolean }) {
  const { go } = useStore();
  const steps: { text: string; done: boolean; open(): void }[] = [
    { text: 'Vul je naam in', done: hasName, open: () => go({ name: 'name' }) },
    { text: 'Zet je eerste klus erin', done: hasJobs, open: () => go({ name: 'location' }) },
    { text: 'Vul je uren in', done: false, open: () => go({ name: 'pick-week' }) },
  ];
  const current = steps.findIndex((s) => !s.done);
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-xl font-bold">Welkom!</h2>
        <p className="mt-1 text-base text-gray-700">
          Met Uurwerk maak je elke week je urenstaat. In drie stappen kun je beginnen.
        </p>
      </div>
      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={step.text}>
            {i === current ? (
              <Button size="xl" onClick={step.open}>
                {i + 1}. {step.text}
              </Button>
            ) : (
              <p
                className={`flex min-h-14 items-center rounded-xl border-2 border-gray-200 px-4 text-lg ${step.done ? 'font-semibold text-emerald-800' : 'text-gray-600'}`}
              >
                {step.done ? '✓' : `${i + 1}.`} {step.text}
              </p>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Choosing the week. Starts at the one that is most likely next. */
export function PickWeek() {
  const { weeks, go, sharedFile } = useStore();
  const [week, setWeek] = useState<IsoWeek>(() => weekToDo(weeks, todayKey()) ?? isoWeekOf(todayKey()));
  const dates = weekDates(week);
  const holidays = dates.filter((d) => holidayName(d));
  const id = weekId(week);
  const current = isoWeekOf(todayKey());
  const nickname =
    id === weekId(current) ? 'Deze week' : id === weekId(shiftWeek(current, -1)) ? 'Vorige week' : String(week.isoYear);

  return (
    <Page
      title="Welke week?"
      footer={<Button onClick={() => go(weekScreen(id, weeks[id], Boolean(sharedFile)))}>Verder</Button>}
    >
      <Card className="text-center">
        <p className="text-base font-semibold text-emerald-800">{nickname}</p>
        <p className="text-4xl font-bold">Week {week.isoWeek}</p>
        <p className="mt-1 text-lg text-gray-700">{formatRange(dates)}</p>
        {holidays.length > 0 && (
          <p className="mt-1 text-base font-semibold text-amber-900">
            {holidays.map((d) => `${formatDayShort(d)} ${holidayName(d)}`).join(' · ')}
          </p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => setWeek(shiftWeek(week, -1))}>
            ‹ Eerder
          </Button>
          <Button variant="secondary" onClick={() => setWeek(shiftWeek(week, 1))}>
            Later ›
          </Button>
        </div>
      </Card>
      {!isEmptyWeek(weeks[id]) && (
        <Notice kind="info">Deze week heb je al. Je gaat verder met wat je eerder hebt ingevuld.</Notice>
      )}
    </Page>
  );
}
