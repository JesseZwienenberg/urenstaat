import { useState } from 'react';
import { BackupButton } from '../components/BackupButton';
import { Button, Card, ErrorNotice, Field, Fold, Notice, Page, useError } from '../components/ui';
import { parseBackup } from '../lib/db';
import { hourToTime, timeToHour } from '../lib/format';
import { useGuard, useStore } from '../store';
import type { Settings } from '../types';

const NOT_SAVED = {
  title: 'Nog niet opgeslagen',
  text: 'Wat je hebt veranderd is nog niet opgeslagen.',
  yes: 'Weggaan zonder opslaan',
  no: 'Hier blijven',
  danger: true,
};

/** First use: only what goes on top of the timesheet. */
export function NameScreen() {
  const { settings, saveSettings, back } = useStore();
  const [name, setName] = useState(settings.name);
  const [company, setCompany] = useState(settings.company);
  const [error, setError] = useError();

  async function save() {
    if (name.trim() === '' && company.trim() === '') return setError('Vul eerst je naam in.');
    await saveSettings({ name: name.trim(), company: company.trim() });
    back();
  }

  return (
    <Page title="Jouw naam" footer={<Button onClick={save}>Opslaan</Button>}>
      <ErrorNotice error={error} />
      <Card className="space-y-4">
        <Field
          label="Naam"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          hint="Deze naam komt boven je urenstaat."
        />
        <Field label="Bedrijf (hoeft niet)" value={company} onChange={(e) => setCompany(e.target.value)} autoComplete="organization" />
      </Card>
    </Page>
  );
}

interface Form {
  name: string;
  company: string;
  normHours: string;
  minStayMinutes: string;
  start: string;
  end: string;
}

const toForm = (s: Settings): Form => ({
  name: s.name,
  company: s.company,
  normHours: String(s.normHours).replace('.', ','),
  minStayMinutes: String(s.minStayMinutes),
  start: hourToTime(s.workStartHour),
  end: hourToTime(s.workEndHour),
});

const number = (text: string) => (text.trim() === '' ? NaN : Number(text.trim().replace(',', '.')));

export function SettingsScreen({ restoring = false }: { restoring?: boolean }) {
  const store = useStore();
  const [form, setForm] = useState(() => toForm(store.settings));
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string; id: number } | null>(null);
  // A new id each time, so a repeated error is scrolled into view again.
  const show = (kind: 'ok' | 'error', text: string) => setMessage((m) => ({ kind, text, id: (m?.id ?? 0) + 1 }));
  useGuard(JSON.stringify(form) === JSON.stringify(toForm(store.settings)) ? null : NOT_SAVED);
  const field = (key: keyof Form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  async function save() {
    const hours = number(form.normHours);
    if (!(hours >= 1 && hours <= 24)) return show('error', 'Vul bij “Uren per werkdag” een getal in, bijvoorbeeld 8 of 7,5.');
    const stay = number(form.minStayMinutes);
    if (!(stay >= 0 && stay <= 240)) return show('error', 'Vul bij “Korte stops” een aantal minuten in, bijvoorbeeld 15.');
    const start = timeToHour(form.start);
    const end = timeToHour(form.end);
    if (start === null || end === null) return show('error', 'Vul bij je werktijd in hoe laat je begint en stopt.');
    if (end <= start) return show('error', 'De eindtijd moet later zijn dan de begintijd.');
    const next = {
      name: form.name.trim(),
      company: form.company.trim(),
      normHours: Math.round(hours * 2) / 2,
      minStayMinutes: Math.round(stay),
      workStartHour: start,
      workEndHour: end,
    };
    await store.saveSettings(next);
    setForm(toForm({ ...store.settings, ...next }));
    show('ok', 'Instellingen opgeslagen. Staat als een huis.');
  }

  async function restore(file: File | undefined) {
    if (!file) return;
    try {
      const data = parseBackup(await file.text());
      const ok = await store.ask({
        title: 'Back-up terugzetten?',
        text: 'Alles wat nu in de app staat, wordt vervangen door de back-up.',
        yes: 'Ja, zet terug',
        no: 'Nee, laat alles zo',
        danger: true,
      });
      if (!ok) return;
      await store.restore(data);
      setForm(toForm(data.settings));
      show('ok', 'Back-up teruggezet.');
    } catch (err) {
      show('error', err instanceof Error && err.message ? err.message : 'Terugzetten is mislukt.');
    }
  }

  return (
    <Page title="Instellingen">
      {message && (
        <Notice key={message.id} kind={message.kind} reveal>
          {message.text}
        </Notice>
      )}
      <Card className="space-y-4">
        <Field label="Naam" {...field('name')} />
        <Field label="Bedrijf" {...field('company')} />
        <Field label="Uren per werkdag" inputMode="decimal" {...field('normHours')} />
        <div>
          <p className="mb-1 text-base font-semibold text-gray-800">Je werktijd</p>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
            <Field label="Van" type="time" step={900} {...field('start')} />
            <Field label="Tot" type="time" step={900} {...field('end')} />
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Tijd daarvoor en daarna telt niet mee. Behalve bij een klus op regie: daar telt alle tijd.
          </p>
        </div>
        <Field
          label="Korte stops overslaan (minuten)"
          inputMode="numeric"
          {...field('minStayMinutes')}
          hint="Ergens korter geweest dan dit? Dan telt het niet mee."
        />
        <Button onClick={save}>Opslaan</Button>
        <p className="text-sm text-gray-600">Weken die je al hebt ingevuld, veranderen hier niet door.</p>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-xl font-bold">Back-up</h2>
        <p className="text-base text-gray-700">
          Alles staat alleen op deze telefoon. Stuur af en toe een back-up naar jezelf, bijvoorbeeld met WhatsApp of
          mail.
        </p>
        <BackupButton />
        <p className="text-sm text-gray-600">
          In de back-up staat ook waar je bent geweest. Stuur hem dus niet naar kantoor.
        </p>
      </Card>

      <Fold title="Back-up terugzetten" startOpen={restoring}>
        <p className="text-base text-gray-700">Heb je een nieuwe telefoon? Zet de back-up daar eerst op, en kies hem hier.</p>
        <label className="flex min-h-14 w-full cursor-pointer items-center justify-center rounded-xl border-2 border-emerald-700 bg-white px-4 text-lg font-semibold text-emerald-800">
          Kies back-up
          <input
            type="file"
            accept=".json,.txt,application/json,text/plain"
            className="sr-only"
            onChange={(e) => {
              void restore(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </Fold>
    </Page>
  );
}
