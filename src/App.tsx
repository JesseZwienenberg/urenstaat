import { useEffect } from 'react';
import { Button, Notice, QuestionDialog } from './components/ui';
import { takeSharedFile } from './lib/device';
import { Help } from './screens/Help';
import { Home, PickWeek } from './screens/Home';
import { LocationForm, Locations } from './screens/Locations';
import { ToolsScreen } from './screens/Materials';
import { Overview } from './screens/Overview';
import { NameScreen, SettingsScreen } from './screens/Settings';
import { DayScreen } from './screens/week/DayScreen';
import { WeekFlow } from './screens/week/WeekFlow';
import { useStore } from './store';

export function App() {
  const { ready, loadFailed, setSharedFile } = useStore();

  useEffect(() => {
    void takeSharedFile().then((file) => {
      if (file) setSharedFile(file);
    });
  }, [setSharedFile]);

  if (!ready) return <p className="p-6 text-lg text-gray-600">Laden…</p>;
  if (loadFailed) return <LoadFailed />;
  return (
    <>
      <CurrentScreen />
      <QuestionDialog />
    </>
  );
}

/** Never the empty start screen: that looks as if everything is gone, and invites him to start again. */
function LoadFailed() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 pt-10">
      <h1 className="text-2xl font-bold">Uurwerk kan je gegevens nu niet openen</h1>
      <Notice kind="warning">
        Dit betekent niet dat ze weg zijn. Sluit de app helemaal af en open hem opnieuw. Helpt dat niet, zet dan je
        telefoon uit en weer aan.
      </Notice>
      <p className="text-base text-gray-700">
        <b>Verwijder de app niet</b> en wis geen gegevens in Chrome. Dan ben je alles wel kwijt.
      </p>
      <Button onClick={() => window.location.reload()}>Probeer opnieuw</Button>
    </main>
  );
}

function CurrentScreen() {
  const { screen } = useStore();
  switch (screen.name) {
    case 'home':
      return <Home />;
    case 'pick-week':
      return <PickWeek />;
    case 'week':
      return <WeekFlow key={`${screen.weekId}-${screen.step}`} weekId={screen.weekId} step={screen.step} date={screen.date} />;
    case 'day':
      return <DayScreen key={screen.date} date={screen.date} />;
    case 'locations':
      return <Locations />;
    case 'location':
      return <LocationForm key={screen.id ?? 'new'} id={screen.id} preset={screen.preset} weekId={screen.weekId} date={screen.date} />;
    case 'tools':
      return <ToolsScreen />;
    case 'overview':
      return <Overview />;
    case 'settings':
      return <SettingsScreen restoring={screen.restore} />;
    case 'name':
      return <NameScreen />;
    case 'help':
      return <Help />;
  }
}
