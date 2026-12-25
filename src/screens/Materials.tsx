import { useMemo, useState } from 'react';
import { BarcodeScanner } from '../components/BarcodeScanner';
import { Button, Card, ErrorNotice, Field, Page, useError } from '../components/ui';
import { barcodeKey, cleanBarcode, findByBarcode, matchBarcode } from '../lib/barcode';
import { findByName, searchByName } from '../lib/search';
import { useGuard, useStore } from '../store';

/** How many materials the list shows at once. With more, the search box narrows it down. */
const LIST_LIMIT = 50;

export function ToolsScreen() {
  const { tools: all, saveTool, deleteTool, showToast, openLayer, closeLayer } = useStore();
  const tools = useMemo(() => all.filter((t) => !t.removed), [all]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [barcode, setBarcode] = useState('');
  const [start, setStart] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useError();
  useGuard(
    editing && start !== JSON.stringify([name, description, barcode])
      ? {
          title: 'Materiaal nog niet opgeslagen',
          text: 'Als je nu weggaat, ben je kwijt wat je hebt ingevuld.',
          yes: 'Weggaan zonder opslaan',
          no: 'Hier blijven',
          danger: true,
        }
      : null,
  );
  // A code typed in the search box finds its material too.
  const found = useMemo(() => {
    const byName = searchByName(tools, query);
    const key = barcodeKey(query);
    if (key.length < 3) return byName;
    const byCode = tools.filter((t) => t.barcode && barcodeKey(t.barcode).includes(key) && !byName.includes(t));
    return [...byName, ...byCode];
  }, [tools, query]);
  const shown = found.slice(0, LIST_LIMIT);

  function open(id: string | null, preset: { name?: string; barcode?: string } = {}) {
    const tool = tools.find((t) => t.id === id);
    const fields = [tool?.name ?? preset.name ?? '', tool?.description ?? '', tool?.barcode ?? preset.barcode ?? ''] as const;
    setEditing(id ?? 'new');
    setName(fields[0]);
    setDescription(fields[1]);
    setBarcode(fields[2]);
    // What was filled in for him counts as typed, so a scanned code is not lost by accident.
    setStart(JSON.stringify(tool ? fields : ['', '', '']));
    setError('');
    window.scrollTo(0, 0);
  }

  function scan() {
    openLayer(() => setScanning(false));
    setScanning(true);
  }

  function onScan(code: string) {
    closeLayer();
    setScanning(false);
    setError('');
    if (editing) return setBarcode(code);
    // Scanned from the list: open the material with this code, or start a new one for it.
    const match = matchBarcode(tools, code);
    if (match.kind === 'own') return open(match.tool.id);
    open(null, { barcode: code, name: match.kind === 'catalog' && !findByName(tools, match.item.name) ? match.item.name : '' });
  }

  async function save() {
    const trimmed = name.trim();
    if (trimmed === '') return setError('Vul eerst een naam in.');
    // A name he took off the list before: the same material again.
    const before = editing === 'new' ? findByName(all.filter((t) => t.removed), trimmed)?.id : undefined;
    const id = editing && editing !== 'new' ? editing : (before ?? crypto.randomUUID());
    const same = findByName(tools, trimmed);
    if (same && same.id !== id) return setError(`“${same.name}” staat al in je lijst.`);
    const code = cleanBarcode(barcode);
    const sameCode = findByBarcode(tools, code);
    if (sameCode && sameCode.id !== id) return setError(`Deze barcode hoort al bij “${sameCode.name}”.`);
    await saveTool({ id, name: trimmed, description: description.trim(), ...(code ? { barcode: code } : {}) });
    setEditing(null);
    showToast(`✓ ${trimmed} opgeslagen.`);
  }

  return (
    <Page
      title="Materialen"
      footer={
        editing ? (
          <>
            <Button onClick={save}>Opslaan</Button>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Annuleer
            </Button>
          </>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3">
            <Button variant="secondary" onClick={scan}>
              Scan barcode
            </Button>
            {/* A new material starts with what was typed in the search box, unless that is already in the list. */}
            <Button onClick={() => open(null, { name: findByName(tools, query) ? '' : query.trim() })}>+ Nieuw</Button>
          </div>
        )
      }
    >
      {editing ? (
        <Card key={editing} className="space-y-4">
          <h2 className="text-xl font-bold">{editing === 'new' ? 'Nieuw materiaal' : 'Materiaal wijzigen'}</h2>
          <ErrorNotice error={error} />
          <Field label="Naam" value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" />
          <Field label="Omschrijving (hoeft niet)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Field label="Barcode (hoeft niet)" value={barcode} onChange={(e) => setBarcode(e.target.value)} autoComplete="off" />
          <Button variant="secondary" onClick={scan}>
            Scan barcode
          </Button>
        </Card>
      ) : (
        <>
          {(tools.length > 10 || query !== '') && (
            <Field
              label="Zoek materiaal"
              placeholder="Naam of barcode"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              type="search"
            />
          )}
          {tools.length > 0 && found.length === 0 && (
            <p className="text-lg text-gray-600">Geen materiaal gevonden met “{query.trim()}”.</p>
          )}
          {tools.length === 0 && (
            <p className="text-lg text-gray-600">
              Nog geen materialen. Dat hoeft ook niet: vul je bij een week iets nieuws in, dan komt het vanzelf hier te staan.
            </p>
          )}
          {shown.map((tool) => (
            <Card key={tool.id} className="space-y-3">
              <div>
                <p className="text-lg font-bold break-words">{tool.name}</p>
                {tool.description && <p className="text-base break-words text-gray-700">{tool.description}</p>}
                {tool.barcode && <p className="text-sm break-all text-gray-600">Barcode {tool.barcode}</p>}
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
                <Button variant="secondary" size="md" onClick={() => open(tool.id)}>
                  Wijzig
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  onClick={() => {
                    void deleteTool(tool.id);
                    showToast(`${tool.name} is van je lijst.`, () => void saveTool(tool));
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
        </>
      )}
      {scanning && <BarcodeScanner onScan={onScan} onClose={closeLayer} />}
    </Page>
  );
}
