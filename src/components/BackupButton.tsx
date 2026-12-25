import { useState } from 'react';
import { makeAndShareBackup } from '../lib/backup';
import { useStore } from '../store';
import { Button, Notice } from './ui';

/** "Maak back-up", with a clear answer afterwards. */
export function BackupButton({ onDone }: { onDone?(): void }) {
  const store = useStore();
  const [result, setResult] = useState<{ kind: 'ok' | 'warning'; text: string } | null>(null);

  async function backup() {
    setResult(null);
    const now = Date.now();
    const how = await makeAndShareBackup({
      settings: { ...store.settings, lastBackupAt: now },
      locations: store.locations,
      places: store.places,
      tools: store.tools,
      weeks: Object.values(store.weeks),
    });
    if (how === 'cancelled') return setResult({ kind: 'warning', text: 'Er is geen back-up gemaakt.' });
    await store.saveSettings({ lastBackupAt: now });
    setResult({
      kind: 'ok',
      text:
        how === 'shared'
          ? 'Back-up gemaakt en gedeeld.'
          : 'Back-up gemaakt. Hij staat in de map Downloads. Stuur hem ook naar jezelf, dan heb je hem nog als je telefoon kwijt is.',
    });
    onDone?.();
  }

  return (
    <>
      <Button variant="secondary" onClick={backup}>
        Maak back-up
      </Button>
      {result && (
        <Notice kind={result.kind} reveal>
          {result.text}
        </Notice>
      )}
    </>
  );
}
