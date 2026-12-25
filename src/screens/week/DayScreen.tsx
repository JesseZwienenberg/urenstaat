import { Button, Card, Page } from '../../components/ui';
import { dayName, formatDayMonth } from '../../lib/format';
import { locationLabel } from '../../lib/location';
import { addDays } from '../../lib/tz';
import { weekOfDay } from '../../lib/week-status';
import { useToday } from '../../lib/useToday';
import { useStore } from '../../store';
import { DayCard } from './DayCard';
import { useDays } from './useDays';
import { useWeek } from './WeekFlow';

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** One day on its own: for filling in every day, without the rest of the week around it. */
export function DayScreen({ date }: { date: string }) {
  const { go, replace, back, tools } = useStore();
  const week = useWeek(weekOfDay(date));
  const { cardProps, locationById } = useDays(week);
  const today = useToday();
  const nickname = date === today ? 'Vandaag' : date === addDays(today, -1) ? 'Gisteren' : `Week ${week.isoWeek}`;

  const day = week.days[date];
  const toolById = new Map(tools.map((t) => [t.id, t]));
  const materials = week.tools.filter((u) => u.dates.includes(date) && toolById.has(u.toolId));

  return (
    <Page
      title={`${capital(dayName(date))} ${formatDayMonth(date)}`}
      subtitle={nickname}
      footer={<Button onClick={back}>Klaar</Button>}
    >
      <DayCard {...cardProps(date)} alone />

      {day && day.entries.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-xl font-bold">Materialen</h2>
          {materials.length === 0 ? (
            <p className="text-base text-gray-600">Nog niets voor deze dag.</p>
          ) : (
            <ul className="divide-y divide-gray-200">
              {materials.map((u) => (
                <li key={u.id} className="py-2">
                  <p className="text-lg font-semibold">{[u.amount?.trim(), toolById.get(u.toolId)?.name].filter(Boolean).join(' ')}</p>
                  <p className="text-base text-gray-600">{locationLabel(locationById.get(u.locationId))}</p>
                </li>
              ))}
            </ul>
          )}
          <Button variant="secondary" onClick={() => go({ name: 'week', weekId: week.id, step: 4, date })}>
            {materials.length === 0 ? '+ Materiaal' : 'Materiaal toevoegen of wijzigen'}
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        {[-1, 1].map((by) => {
          const other = addDays(date, by);
          return (
            <Button key={by} variant="secondary" size="md" onClick={() => replace({ name: 'day', date: other })}>
              {by < 0 && '‹ '}
              {capital(dayName(other))}
              {by > 0 && ' ›'}
            </Button>
          );
        })}
      </div>
    </Page>
  );
}
