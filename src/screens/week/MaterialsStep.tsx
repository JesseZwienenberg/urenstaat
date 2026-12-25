import { useMemo, useRef, useState } from 'react';
import { BarcodeScanner } from '../../components/BarcodeScanner';
import { Button, Card, Checkbox, ErrorNotice, Field, Notice, Page, selectClass, useError } from '../../components/ui';
import { codeToLink, matchBarcode } from '../../lib/barcode';
import { dayName, formatDayMonth } from '../../lib/format';
import { usedJobs } from '../../lib/hours';
import { byWerknummer, locationLabel } from '../../lib/location';
import { sumAmounts } from '../../lib/overview';
import { findByName, searchByName } from '../../lib/search';
import { useGuard, useStore } from '../../store';
import type { ToolUsage, WeekRecord, WorkLocation } from '../../types';

/** date: opened from one day; the materials are then for the job of that day. */
export function MaterialsStep({ week, date }: { week: WeekRecord; date?: string }) {
  const { tools: all, locations, weeks, updateWeek, saveTool, go, back, showToast, openLayer, closeLayer } = useStore();
  const [text, setText] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [amount, setAmount] = useState('');
  const [locationId, setLocationId] = useState('');
  const [regie, setRegie] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'info'; text: string; id: number } | null>(null);
  const [error, setError] = useError();
  const [scanning, setScanning] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  // The last scanned code, with the material it was recognized as (own: from his own list).
  // "Toevoegen" links a code that no material in his list has yet to the material he adds.
  const [scanned, setScanned] = useState<{ code: string; name?: string; own?: boolean } | null>(null);
  const amountField = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const jobField = useRef<HTMLSelectElement>(null);

  const tools = useMemo(() => all.filter((t) => !t.removed), [all]);
  // Lines keep the name of a material that was taken off the list later.
  const toolById = new Map(all.map((t) => [t.id, t]));
  const locationById = new Map(locations.map((l) => [l.id, l]));
  const say = (kind: 'ok' | 'info', words: string) => setMessage((m) => ({ kind, text: words, id: (m?.id ?? 0) + 1 }));

  function scan() {
    openLayer(() => setScanning(false));
    setScanning(true);
  }

  function onScan(code: string) {
    closeLayer();
    setScanning(false);
    setMessage(null);
    setError('');
    setSuggesting(false);
    const match = matchBarcode(tools, code);
    if (match.kind === 'unknown') {
      setScanned({ code });
      setText('');
      setSuggesting(true);
      nameField.current?.focus();
      return;
    }
    const name = match.kind === 'own' ? match.tool.name : match.item.name;
    setScanned({ code, name, own: match.kind === 'own' });
    setText(name);
    // The material is filled in; the amount is what he types next.
    amountField.current?.focus();
  }

  // Free text with suggestions from the list. A name that is not in the list yet is added on "Toevoegen".
  const typed = text.trim();
  const known = findByName(tools, typed);
  const suggestions = useMemo(
    () => (suggesting && typed !== '' ? searchByName(tools, typed).filter((t) => t !== known).slice(0, 6) : []),
    [tools, typed, known, suggesting],
  );

  // Jobs worked on this week come first; they are the likely choice.
  const usedIds = usedJobs(week);
  const onLines = new Set(week.tools.map((u) => u.locationId));
  const options = locations
    .filter((l) => !l.archived || usedIds.has(l.id) || onLines.has(l.id))
    .sort((a, b) => Number(usedIds.has(b.id)) - Number(usedIds.has(a.id)) || byWerknummer(a, b));
  const dayJobs = [...(date ? (week.days[date]?.entries ?? []) : [])].sort((a, b) => b.hours - a.hours);
  const only = dayJobs.length > 0 ? dayJobs[0].locationId : usedIds.size === 1 ? [...usedIds][0] : options.length === 1 ? options[0].id : '';
  const chosen = locationId || only;

  // The last week before this one that has materials: after a holiday that is not simply last week.
  const earlier = Object.values(weeks)
    .filter((w) => w.id < week.id && w.tools.length > 0)
    .sort((a, b) => b.id.localeCompare(a.id))[0];
  const usages = week.tools.filter((u) => toolById.has(u.toolId));
  // The same material can be on a job twice: once normal and once on regie.
  const has = (list: ToolUsage[], tool: string, location: string, onRegie: boolean) =>
    list.some((u) => u.toolId === tool && u.locationId === location && Boolean(u.regie) === onRegie);
  // At an always-regie job everything is regie already, so there is nothing to choose.
  const alwaysRegie = (id: string) => Boolean(locationById.get(id)?.regie);
  const onRegie = regie && !alwaysRegie(chosen);

  const half = typed !== '' || amount.trim() !== '';
  useGuard(
    half
      ? {
          title: typed ? `“${typed}” staat er nog niet bij` : 'Dit materiaal staat er nog niet bij',
          text: 'Je hebt nog niet op Toevoegen getikt.',
          yes: 'Verder zonder dit materiaal',
          no: 'Terug om het toe te voegen',
        }
      : null,
  );

  async function add() {
    setMessage(null);
    if (typed === '') {
      setError('Vul eerst in welk materiaal het is.');
      nameField.current?.focus({ preventScroll: true });
      return;
    }
    if (!chosen) {
      setError('Kies eerst voor welke klus het is.');
      jobField.current?.focus({ preventScroll: true });
      return;
    }
    setError('');
    const link = codeToLink(tools, known, scanned?.code);
    const line = known && week.tools.find((u) => u.toolId === known.id && u.locationId === chosen && Boolean(u.regie) === onRegie);
    const already = line !== undefined;
    const amountText = amount.trim();
    // The same material again, some days later: the amounts are added up on the one line.
    const more = already && amountText !== '';
    const total = more ? sumAmounts([line.amount ?? '', amountText]) : '';
    const name = known?.name ?? typed;
    // A name he took off the list before is the same material again.
    const id = known?.id ?? findByName(all.filter((t) => t.removed), typed)?.id ?? crypto.randomUUID();
    const onto = locationLabel(locationById.get(chosen));

    // Cleared before saving, so a second tap cannot add it twice.
    setScanned(null);
    if (!already || more) {
      setText('');
      setAmount('');
      setRegie(false);
      setSuggesting(false);
      setLocationId(chosen);
    }

    // The scanned code is stored first, so it is kept also when the material is on this job already.
    if (!known) await saveTool({ id, name: typed, description: '', ...(link.action === 'link' ? { barcode: link.code } : {}) });
    else if (link.action === 'link') await saveTool({ ...known, barcode: link.code });

    const notes = [
      more
        ? `✓ ${amountText} erbij. Nu ${total} ${name} bij ${onto}.`
        : already
        ? `${name} staat al${onRegie ? ' op regie' : ''} bij ${onto}. Vul in hoeveel erbij komt, of verander het hieronder.`
        : `✓ ${[amountText, name].filter(Boolean).join(' ')} toegevoegd bij ${onto}.`,
      already && link.action === 'link' && `De barcode is wel onthouden.`,
      link.action === 'has-other' &&
        `${name} heeft al een andere barcode (${link.current}). Veranderen kan bij Materialen op het beginscherm.`,
    ];
    if (!already) {
      await updateWeek(week.id, (w) => ({
        ...w,
        tools: [
          ...w.tools,
          {
            id: crypto.randomUUID(),
            toolId: id,
            locationId: chosen,
            amount: amountText,
            ...(onRegie ? { regie: true } : {}),
            dates: date ? [date] : [],
          },
        ],
      }));
    }
    if (more) {
      const dates = date && !line.dates.includes(date) ? [...line.dates, date].sort() : line.dates;
      await changeLine(line.id, (u) => ({ ...u, amount: total, dates }));
      showToast(`Nu ${total} ${name}.`, () => {
        void changeLine(line.id, () => line);
        setMessage(null);
      });
    }
    say(already && !more ? 'info' : 'ok', notes.filter(Boolean).join(' '));
  }

  async function copyEarlier() {
    if (!earlier) return;
    const finished = (id: string) => locationById.get(id)?.archived ?? true;
    const copies = earlier.tools
      .filter((u) => {
        const tool = toolById.get(u.toolId);
        return tool && !tool.removed && !finished(u.locationId) && !has(week.tools, u.toolId, u.locationId, Boolean(u.regie));
      })
      .map((u) => ({
        id: crypto.randomUUID(),
        toolId: u.toolId,
        locationId: u.locationId,
        ...(u.regie ? { regie: true } : {}),
        dates: [],
      }));
    if (copies.length === 0) return showToast('Er is niets nieuws om over te nemen.');
    const ids = new Set<string>(copies.map((c) => c.id));
    await updateWeek(week.id, (w) => ({ ...w, tools: [...w.tools, ...copies] }));
    showToast(
      `${copies.length} ${copies.length === 1 ? 'materiaal' : 'materialen'} overgenomen. Vul de hoeveelheden nog in.`,
      () => void updateWeek(week.id, (w) => ({ ...w, tools: w.tools.filter((u) => !ids.has(u.id)) })),
    );
  }

  const changeLine = (id: string, change: (u: ToolUsage) => ToolUsage) =>
    updateWeek(week.id, (w) => ({ ...w, tools: w.tools.map((u) => (u.id === id ? change(u) : u)) }));

  function removeLine(usage: ToolUsage) {
    const index = week.tools.findIndex((u) => u.id === usage.id);
    void updateWeek(week.id, (w) => ({ ...w, tools: w.tools.filter((u) => u.id !== usage.id) }));
    showToast(`${toolById.get(usage.toolId)?.name} is weg.`, () =>
      void updateWeek(week.id, (w) => ({ ...w, tools: [...w.tools.slice(0, index), usage, ...w.tools.slice(index)] })),
    );
  }

  return (
    <Page
      title="Materialen"
      subtitle={date ? `${dayName(date)} ${formatDayMonth(date)}` : `Stap 3 van 4 · Week ${week.isoWeek}`}
      footer={
        date ? (
          <Button onClick={back}>Klaar</Button>
        ) : (
        <Button onClick={() => go({ name: 'week', weekId: week.id, step: 5 })}>
          {usages.length === 0 && !half ? 'Verder zonder materialen' : 'Verder'}
        </Button>
        )
      }
    >
      {/* The form is always on top and framed in green; what was added is a plain list below it. */}
      <Card className="space-y-3 border-2 border-emerald-700">
        <h2 className="text-xl font-bold text-emerald-900">Materiaal toevoegen</h2>
        {options.length === 0 ? (
          <>
            <p className="text-base text-gray-700">Zet er eerst een klus in. Daar horen de materialen bij.</p>
            <Button onClick={() => go({ name: 'location', weekId: week.id })}>+ Nieuwe klus</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={scan}>
              Scan barcode
            </Button>
            {scanned && (
              <Notice kind={scanned.name ? 'ok' : 'warning'}>
                {scanned.name ? (
                  <>
                    Herkend: <b>{scanned.name}</b>.
                  </>
                ) : (
                  <>
                    <b>Deze barcode is nieuw.</b> Vul hieronder in welk materiaal het is. Dan herkent Uurwerk hem de
                    volgende keer.
                  </>
                )}
                {/* A code from his own list is linked already; there is nothing to forget. */}
                {!scanned.own && (
                  <Button variant="ghost" size="md" onClick={() => setScanned(null)}>
                    Barcode niet onthouden
                  </Button>
                )}
              </Notice>
            )}
            <Field
              ref={nameField}
              label="Materiaal"
              placeholder="Bijvoorbeeld houtlijm"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSuggesting(true);
                setError('');
                // He types another material than the one that was recognized: the notice no longer applies.
                if (scanned?.own) setScanned(null);
              }}
              autoComplete="off"
            />
            {suggestions.length > 0 && (
              <ul
                className="divide-y divide-emerald-200 overflow-hidden rounded-xl border-2 border-emerald-300 bg-emerald-50"
                aria-label="Suggesties"
              >
                {suggestions.map((tool) => (
                  <li key={tool.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setText(tool.name);
                        setSuggesting(false);
                      }}
                      className="min-h-14 w-full px-3 py-2 text-left text-lg active:bg-emerald-100"
                    >
                      {tool.name}
                      {tool.description && <span className="block text-sm text-gray-600">{tool.description}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Field
              ref={amountField}
              label="Hoeveelheid (hoeft niet)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Bijvoorbeeld 3 of 12 m"
              autoComplete="off"
            />
            <JobSelect ref={jobField} value={chosen} options={options} onChange={(id) => { setLocationId(id); setError(''); }} />
            {alwaysRegie(chosen) ? (
              <p className="text-base text-gray-700">
                <b className="text-emerald-800">Regie:</b> deze klus is altijd regie.
              </p>
            ) : (
              <Checkbox label="Op regie" checked={regie} onChange={setRegie} />
            )}
            <ErrorNotice error={error} />
            <Button onClick={add}>Toevoegen</Button>
            {message && (
              <Notice key={message.id} kind={message.kind} reveal>
                {message.text}
              </Notice>
            )}
          </>
        )}
      </Card>

      {earlier && !date && options.length > 0 && (
        <Button variant="secondary" onClick={copyEarlier}>
          Neem materialen over van week {earlier.isoWeek}
        </Button>
      )}

      {usages.length > 0 && (
        <>
          <h2 className="pt-2 text-xl font-bold">Dit staat erbij{date && ' deze week'} ({usages.length})</h2>
          <ul className="divide-y divide-gray-200 rounded-xl bg-white shadow-sm">
            {usages.map((usage) => {
              const name = toolById.get(usage.toolId)?.name ?? '';
              const open = editing === usage.id;
              return (
                <li key={usage.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-lg font-bold break-words">{[usage.amount?.trim(), name].filter(Boolean).join(' ')}</p>
                      <p className="text-base break-words text-gray-600">
                        {(alwaysRegie(usage.locationId) || usage.regie) && <b className="text-emerald-800">Regie · </b>}
                        {locationLabel(locationById.get(usage.locationId))}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Haal ${name} weg`}
                      className="-mt-1 -mr-1 min-h-12 min-w-12 shrink-0 text-2xl text-gray-600"
                      onClick={() => removeLine(usage)}
                    >
                      ✕
                    </button>
                  </div>
                  {open && (
                    <>
                      <Field
                        label="Hoeveelheid"
                        value={usage.amount ?? ''}
                        onChange={(e) => changeLine(usage.id, (u) => ({ ...u, amount: e.target.value }))}
                        placeholder="Bijvoorbeeld 3 of 12 m"
                        autoComplete="off"
                      />
                      <JobSelect
                        value={usage.locationId}
                        options={options}
                        onChange={(id) => id && changeLine(usage.id, (u) => ({ ...u, locationId: id }))}
                      />
                      {!alwaysRegie(usage.locationId) && (
                        <Checkbox
                          label="Op regie"
                          checked={Boolean(usage.regie)}
                          onChange={(checked) =>
                            changeLine(usage.id, ({ regie: _old, ...rest }) => (checked ? { ...rest, regie: true } : rest))
                          }
                        />
                      )}
                    </>
                  )}
                  <Button variant="secondary" size="md" onClick={() => setEditing(open ? null : usage.id)}>
                    {open ? 'Klaar' : 'Wijzig'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {scanning && <BarcodeScanner onScan={onScan} onClose={closeLayer} />}
    </Page>
  );
}

function JobSelect({
  value,
  options,
  onChange,
  ref,
}: {
  value: string;
  options: WorkLocation[];
  onChange(id: string): void;
  ref?: React.Ref<HTMLSelectElement>;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-base font-semibold text-gray-800">Voor welke klus?</span>
      <select ref={ref} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Kies een klus…</option>
        {options.map((l) => (
          <option key={l.id} value={l.id}>
            {locationLabel(l)}
          </option>
        ))}
      </select>
    </label>
  );
}
