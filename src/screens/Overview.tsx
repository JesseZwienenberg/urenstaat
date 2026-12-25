import { useMemo, useState } from 'react';
import { Button, Field, Fold, Notice, Page } from '../components/ui';
import { formatDayMonth, formatHours } from '../lib/format';
import { addressLine, locationLabel } from '../lib/location';
import { buildOverview, jobText, type JobOverview } from '../lib/overview';
import { normalizeName } from '../lib/search';
import { useStore } from '../store';

/** Totals per job over all saved weeks, newest job first. */
export function Overview() {
  const { weeks, locations, tools } = useStore();
  const jobs = useMemo(() => buildOverview(Object.values(weeks), locations, tools), [weeks, locations, tools]);
  const [filter, setFilter] = useState('');
  const words = normalizeName(filter).split(' ').filter(Boolean);
  const shown = jobs.filter((job) => {
    const text = normalizeName(`${locationLabel(job.location)} ${job.location?.address ?? ''}`);
    return words.every((w) => text.includes(w));
  });

  return (
    <Page title="Overzicht per klus" subtitle="Tik op een klus voor de weken en materialen">
      {jobs.length === 0 ? (
        <p className="text-gray-600">Nog geen uren of materialen opgeslagen.</p>
      ) : (
        <>
          {jobs.length > 5 && (
            <Field
              label="Zoek werknummer, naam of adres"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              inputMode="search"
            />
          )}
          {shown.length === 0 && <p className="text-gray-600">Niets gevonden.</p>}
          {shown.map((job) => (
            <JobCard key={job.locationId} job={job} />
          ))}
        </>
      )}
    </Page>
  );
}

function JobCard({ job }: { job: JobOverview }) {
  const address = addressLine(job.location);
  const [copied, setCopied] = useState<'ok' | 'manual' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(jobText(job));
      setCopied('ok');
    } catch {
      setCopied('manual');
    }
  }

  return (
    <Fold
      title={
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block break-words">{locationLabel(job.location)}</span>
            {address && <span className="block text-sm font-normal break-words text-gray-600">{address}</span>}
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-xl font-bold whitespace-nowrap">{formatHours(job.hours)} uur</span>
            {job.regieHours > 0 && (
              <span className="block text-sm text-emerald-800">{formatHours(job.regieHours)} regie</span>
            )}
          </span>
        </span>
      }
    >
          <p className="text-base text-gray-700">
            {job.days} {job.days === 1 ? 'dag' : 'dagen'} gewerkt, in {job.weeks.length}{' '}
            {job.weeks.length === 1 ? 'week' : 'weken'}: van {formatDayMonth(job.firstDate)} t/m {formatDayMonth(job.lastDate)}{' '}
            {job.lastDate.slice(0, 4)}.
          </p>

          <div>
            <h2 className="text-lg font-semibold">Per week</h2>
            <ul className="mt-1 divide-y divide-gray-200">
              {job.weeks.map((w) => (
                <li key={w.id} className="flex justify-between py-1.5 text-base">
                  <span>
                    Week {w.isoWeek} · {w.isoYear}
                  </span>
                  <span className="font-semibold">{formatHours(w.hours)} uur</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-lg font-semibold">Materialen</h2>
            {job.materials.length === 0 ? (
              <p className="text-base text-gray-600">Geen materialen.</p>
            ) : (
              <ul className="mt-1 divide-y divide-gray-200">
                {job.materials.map((m) => (
                  <li key={`${m.name}-${m.regie}`} className="flex justify-between gap-3 py-1.5 text-base">
                    <span className="min-w-0 break-words">
                      {m.name}
                      {m.regie && <span className="text-emerald-800"> (regie)</span>}
                    </span>
                    <span className="shrink-0 font-semibold">{m.amount || '–'}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-sm text-gray-600">Aantallen met dezelfde eenheid zijn opgeteld.</p>
          </div>

          <Button variant="secondary" onClick={copy}>
            Kopieer als tekst
          </Button>
          {copied === 'ok' && <Notice kind="ok">Gekopieerd. Plak het waar je wilt, bijvoorbeeld in je factuur.</Notice>}
          {copied === 'manual' && (
            <>
              <Notice kind="info">Kopiëren lukte niet vanzelf. Houd je vinger op de tekst hieronder en kies Kopiëren.</Notice>
              <textarea
                readOnly
                rows={8}
                value={jobText(job)}
                className="w-full rounded-xl border border-gray-300 p-3 font-mono text-sm"
              />
            </>
          )}
    </Fold>
  );
}
