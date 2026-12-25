import { useState } from 'react';
import { BackupButton } from '../components/BackupButton';
import { Button, Card, Fold, Notice, Page } from '../components/ui';
import { backupDue } from '../lib/backup';
import { formatDayMonth, formatDayShort, formatHours, formatRange } from '../lib/format';
import { holidayName } from '../lib/holidays';
import { weekOff, weekTotal } from '../lib/hours';
import { todayKey } from '../lib/tz';
import { isoWeekOf, shiftWeek, weekDates, weekId, type IsoWeek } from '../lib/week';
import { isEmptyWeek, shareStatus, weekToDo } from '../lib/week-status';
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

const shareStatusOf = (week: WeekRecord | undefined) => week && shareStatus(week).kind;

export function Home() {
  const { weeks, locations, settings, go, sharedFile, saveSettings } = useStore();
  const [backupMade, setBackupMade] = useState(false);
  const today = todayKey();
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
          {next && nextId ? (
            <Button size="xl" onClick={() => go(weekScreen(nextId, weeks[nextId], Boolean(sharedFile)))}>
              Week {next.isoWeek} {isEmptyWeek(weeks[nextId]) ? 'invullen' : 'afmaken'}
              <span className="block text-base font-normal">{formatRange(weekDates(next))}</span>
            </Button>
          ) : (
            <Notice kind="ok">
              <b>Je bent bij.</b> Week {current.isoWeek} is klaar.
            </Notice>
          )}
          {/* Last week comes first until it is shared, but it must not stand in the way of this week. */}
          {nextId && nextId !== currentId && shareStatusOf(weeks[currentId]) !== 'shared' && (
            <Button variant="secondary" onClick={() => go(weekScreen(currentId, weeks[currentId], Boolean(sharedFile)))}>
              Week {current.isoWeek} {isEmptyWeek(weeks[currentId]) ? 'invullen' : 'afmaken'}
              <span className="block text-base font-normal">{formatRange(weekDates(current))}</span>
            </Button>
          )}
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

      {saved.length > 0 && (
        <>
          <h2 className="pt-2 text-xl font-bold">Jouw weken</h2>
          {saved.slice(0, RECENT_WEEKS).map((week) => (
            <WeekRow key={week.id} week={week} />
          ))}
          {saved.length > RECENT_WEEKS && (
            <Fold title={`Oudere weken (${saved.length - RECENT_WEEKS})`}>
              {[...new Set(saved.slice(RECENT_WEEKS).map((w) => w.isoYear))].map((year) => (
                <div key={year} className="space-y-3">
                  <h3 className="text-lg font-bold">{year}</h3>
                  {saved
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
    { text: 'Vul je eerste week in', done: false, open: () => go({ name: 'pick-week' }) },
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
