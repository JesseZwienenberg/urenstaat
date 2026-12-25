/** App state: an in-memory copy of the database, plus simple screen navigation. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as database from './lib/db';
import { applyChange, type MatchData } from './lib/hours';
import { todayKey } from './lib/tz';
import { emptyWeekFor, isOpenWeek } from './lib/week-status';
import {
  DEFAULT_SETTINGS,
  type MarkedPlace,
  type Settings,
  type Tool,
  type WeekRecord,
  type WorkLocation,
} from './types';

export type Screen =
  | { name: 'home' }
  | { name: 'pick-week' }
  /** date: materials for one day, opened from that day. */
  | { name: 'week'; weekId: string; step: 2 | 3 | 4 | 5; date?: string }
  | { name: 'day'; date: string }
  | { name: 'locations' }
  | {
      name: 'location';
      id?: string;
      preset?: { lat: number; lng: number; name?: string; address?: string };
      /** Opened from this week: the job is used there straight away, also when the week is older. */
      weekId?: string;
      /** Opened from this day: a new job gets the day's remaining hours. */
      date?: string;
    }
  | { name: 'tools' }
  | { name: 'overview' }
  /** restore: opened to put a backup back. */
  | { name: 'settings'; restore?: boolean }
  /** First use: only his name. */
  | { name: 'name' }
  | { name: 'help' };

/** A question with two clear answers, instead of the browser's own OK / Cancel box. */
export interface Question {
  title: string;
  text?: string;
  yes: string;
  no: string;
  danger?: boolean;
}

interface Toast {
  id: number;
  text: string;
  undo?: () => void;
}

interface Data {
  settings: Settings;
  locations: WorkLocation[];
  places: MarkedPlace[];
  tools: Tool[];
  weeks: Record<string, WeekRecord>;
}

interface Store extends Data {
  ready: boolean;
  /** The saved data could not be read. Nothing may be shown or saved then. */
  loadFailed: boolean;
  /** Changes that could not be stored on the phone. */
  unsaved: number;
  retryUnsaved(): void;
  saveSettings(settings: Partial<Settings>): Promise<void>;
  /** Saves a job, and brings the weeks he is still working on (and `weekId`) up to date with it. */
  saveLocation(location: WorkLocation, weekId?: string): Promise<void>;
  deleteLocation(id: string): Promise<void>;
  savePlace(place: MarkedPlace, weekId?: string): Promise<void>;
  deletePlace(id: string): Promise<void>;
  saveTool(tool: Tool): Promise<void>;
  deleteTool(id: string): Promise<void>;
  saveWeek(week: WeekRecord): Promise<void>;
  /** Changes the week as it is at this moment, also when the screen has an older copy. */
  updateWeek(id: string, change: (week: WeekRecord) => WeekRecord): Promise<void>;
  deleteWeek(id: string): Promise<void>;
  restore(data: database.AllData): Promise<void>;
  /** A Timeline file shared into the app, waiting to be imported. */
  sharedFile: File | null;
  setSharedFile(file: File | null): void;
  screen: Screen;
  /** The screen below the current one, where back() returns to. */
  previous: Screen | undefined;
  go(screen: Screen): void;
  /** Shows another screen in place of this one; back() skips this one. */
  replace(screen: Screen): void;
  back(): void;
  home(): void;
  /** Something on top of the screen that the phone's back button closes (`close` is called then). */
  openLayer(close: () => void): void;
  closeLayer(): void;
  ask(question: Question): Promise<boolean>;
  question: Question | null;
  answer(yes: boolean): void;
  toast: Toast | null;
  showToast(text: string, undo?: () => void): void;
  hideToast(): void;
  /** While set, leaving the screen asks this question first. */
  setGuard(question: Question | null): void;
}

const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('StoreProvider missing');
  return store;
}

/** Asks before he leaves a screen with something half filled in. Pass null when there is nothing to lose. */
export function useGuard(question: Question | null) {
  const { setGuard } = useStore();
  const key = question && JSON.stringify(question);
  useEffect(() => {
    setGuard(key ? (JSON.parse(key) as Question) : null);
    return () => setGuard(null);
  }, [key, setGuard]);
}

const TOAST_MS = 10_000;

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [data, setData] = useState<Data>({ settings: DEFAULT_SETTINGS, locations: [], places: [], tools: [], weeks: {} });
  // The newest data, for actions that follow each other faster than the screen is redrawn.
  const latest = useRef(data);
  const [sharedFile, setSharedFile] = useState<File | null>(null);
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);
  const depth = useRef(0);
  const layers = useRef<(() => void)[]>([]);
  const guard = useRef<Question | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const answered = useRef(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // What could not be stored, by item, so a later success of the same item clears it.
  const failed = useRef(new Map<string, () => Promise<unknown>>());
  const [unsaved, setUnsaved] = useState(0);

  const commit = useCallback((patch: Partial<Data>) => {
    latest.current = { ...latest.current, ...patch };
    setData(latest.current);
  }, []);

  const store = useCallback(async (key: string, write: () => Promise<unknown>) => {
    try {
      await write();
      failed.current.delete(key);
    } catch {
      failed.current.set(key, write);
    }
    setUnsaved(failed.current.size);
  }, []);

  const apply = useCallback(
    (all: database.AllData) => commit({ ...all, weeks: Object.fromEntries(all.weeks.map((w) => [w.id, w])) }),
    [commit],
  );

  useEffect(() => {
    // Inside then(): a phone without usable storage can also fail before there is a promise.
    Promise.resolve()
      .then(() => database.loadAll())
      .then(apply)
      .catch(() => setLoadFailed(true))
      .finally(() => setReady(true));
    // Ask the browser not to evict the data when the phone runs low on space.
    navigator.storage?.persist?.().catch(() => undefined);
  }, [apply]);

  const openLayer = useCallback((close: () => void) => {
    layers.current.push(close);
    depth.current += 1;
    window.history.pushState({ depth: depth.current }, '');
  }, []);

  /** Resolves once the question is off the screen again. The phone's back button means "no". */
  const ask = useCallback(
    (next: Question) =>
      new Promise<boolean>((resolve) => {
        answered.current = false;
        setQuestion(next);
        openLayer(() => {
          setQuestion(null);
          resolve(answered.current);
        });
      }),
    [openLayer],
  );

  // Screens are browser history entries, so the Android back button works.
  useEffect(() => {
    const onPop = () => {
      const close = layers.current.pop();
      if (!close && guard.current && depth.current > 0) {
        // Something is half filled in: stay here, and ask.
        window.history.pushState({ depth: depth.current }, '');
        void ask(guard.current).then((leave) => {
          if (!leave) return;
          guard.current = null;
          window.history.back();
        });
        return;
      }
      depth.current = Math.max(0, depth.current - 1);
      if (close) close();
      else setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [ask]);

  /** Does `next` now, or after he agreed to lose what is half filled in. */
  const leave = useCallback(
    (next: () => void) => {
      if (!guard.current) return next();
      void ask(guard.current).then((ok) => {
        if (!ok) return;
        guard.current = null;
        next();
      });
    },
    [ask],
  );

  const actions = useMemo(() => {
    async function saveWeek(week: WeekRecord) {
      const stamped = { ...week, tracked: true, updatedAt: Date.now() };
      commit({ weeks: { ...latest.current.weeks, [stamped.id]: stamped } });
      await store(`week-${stamped.id}`, () => database.putWeek(stamped));
    }

    /** After a change to the jobs or places: only weeks he is still working on follow it. */
    async function follow(before: MatchData, weekId?: string) {
      const { locations, places, settings, weeks } = latest.current;
      const today = todayKey();
      for (const week of Object.values(weeks)) {
        if (week.id !== weekId && !isOpenWeek(week, today)) continue;
        const next = applyChange(week, before, { locations, places }, settings);
        if (next !== week) await saveWeek(next);
      }
    }
    const matchData = (): MatchData => ({ locations: latest.current.locations, places: latest.current.places });

    return {
      retryUnsaved() {
        for (const [key, write] of [...failed.current]) void store(key, write);
      },
      async saveSettings(patch: Partial<Settings>) {
        const settings = { ...latest.current.settings, ...patch };
        commit({ settings });
        await store('settings', () => database.putSettings(settings));
      },
      async saveLocation(location: WorkLocation, weekId?: string) {
        const before = matchData();
        commit({ locations: upsert(before.locations, location) });
        await store(`location-${location.id}`, () => database.putLocation(location));
        await follow(before, weekId);
      },
      async deleteLocation(id: string) {
        commit({ locations: latest.current.locations.filter((l) => l.id !== id) });
        await store(`location-${id}`, () => database.removeLocation(id));
      },
      async savePlace(place: MarkedPlace, weekId?: string) {
        const before = matchData();
        commit({ places: upsert(before.places, place) });
        await store(`place-${place.id}`, () => database.putPlace(place));
        await follow(before, weekId);
      },
      async deletePlace(id: string) {
        const before = matchData();
        commit({ places: before.places.filter((p) => p.id !== id) });
        await store(`place-${id}`, () => database.removePlace(id));
        await follow(before);
      },
      async saveTool(tool: Tool) {
        commit({ tools: upsert(latest.current.tools, tool) });
        await store(`tool-${tool.id}`, () => database.putTool(tool));
      },
      async deleteTool(id: string) {
        const { tools, weeks } = latest.current;
        const tool = tools.find((t) => t.id === id);
        if (!tool) return;
        if (Object.values(weeks).some((w) => w.tools.some((u) => u.toolId === id))) {
          // Still on a saved timesheet: off the list, but its name stays there. The barcode is free again.
          const kept: Tool = { id, name: tool.name, description: tool.description, removed: true };
          commit({ tools: upsert(tools, kept) });
          await store(`tool-${id}`, () => database.putTool(kept));
        } else {
          commit({ tools: tools.filter((t) => t.id !== id) });
          await store(`tool-${id}`, () => database.removeTool(id));
        }
      },
      saveWeek,
      async updateWeek(id: string, change: (week: WeekRecord) => WeekRecord) {
        await saveWeek(change(latest.current.weeks[id] ?? emptyWeekFor(id)));
      },
      async deleteWeek(id: string) {
        const { [id]: _removed, ...rest } = latest.current.weeks;
        commit({ weeks: rest });
        await store(`week-${id}`, () => database.removeWeek(id));
      },
      async restore(all: database.AllData) {
        // Not through store(): a restore that fails must be reported on the spot, and changes nothing.
        await database.restoreAll(all);
        failed.current.clear();
        setUnsaved(0);
        apply(all);
      },
      go(screen: Screen) {
        leave(() => {
          depth.current += 1;
          window.history.pushState({ depth: depth.current }, '');
          setStack((s) => [...s, screen]);
          window.scrollTo(0, 0);
        });
      },
      replace(screen: Screen) {
        leave(() => {
          setStack((s) => [...s.slice(0, -1), screen]);
          window.scrollTo(0, 0);
        });
      },
      back() {
        if (depth.current > 0) window.history.back();
      },
      home() {
        leave(() => {
          if (depth.current === 0) return;
          const steps = depth.current;
          depth.current = 0;
          setStack([{ name: 'home' }]);
          // Unwind quietly; the popstate handler finds nothing left to pop.
          window.history.go(-steps);
        });
      },
      closeLayer() {
        if (layers.current.length > 0) window.history.back();
      },
      answer(yes: boolean) {
        answered.current = yes;
        window.history.back();
      },
      showToast(text: string, undo?: () => void) {
        clearTimeout(toastTimer.current);
        setToast((t) => ({ id: (t?.id ?? 0) + 1, text, undo }));
        toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
      },
      hideToast() {
        clearTimeout(toastTimer.current);
        setToast(null);
      },
      setGuard(next: Question | null) {
        guard.current = next;
      },
    };
  }, [apply, commit, leave, store]);

  const value = useMemo<Store>(
    () => ({
      ...data,
      ...actions,
      ready,
      loadFailed,
      unsaved,
      sharedFile,
      setSharedFile,
      screen: stack[stack.length - 1],
      previous: stack[stack.length - 2],
      openLayer,
      ask,
      question,
      toast,
    }),
    [data, actions, ready, loadFailed, unsaved, sharedFile, stack, openLayer, ask, question, toast],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
