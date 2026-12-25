import type { WorkLocation } from '../types';

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The nearest item whose radius contains the point, or null. */
export function nearestWithin<T extends { lat: number; lng: number; radius: number }>(
  lat: number,
  lng: number,
  items: T[],
): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const item of items) {
    const distance = haversineMeters(lat, lng, item.lat, item.lng);
    if (distance <= item.radius && distance < bestDistance) {
      best = item;
      bestDistance = distance;
    }
  }
  return best;
}

/** Two jobs closer together than this are taken to be at the same address. */
const SAME_SPOT_M = 25;

/**
 * The nearest location whose radius contains the point, or null.
 *
 * A finished job still counts for days up to the day it was finished, so finishing a job on
 * Friday does not cost him that week's hours. When a finished and a new job are at the same
 * address, those days go to the finished one. `used`: jobs that are in this week already,
 * which also covers jobs finished before the app kept the date.
 */
export function matchLocation(
  lat: number,
  lng: number,
  locations: WorkLocation[],
  { date, used }: { date?: string; used?: ReadonlySet<string> } = {},
): WorkLocation | null {
  const finished = locations.filter(
    (l) => l.archived && (l.archivedOn ? date !== undefined && date <= l.archivedOn : used?.has(l.id)),
  );
  const active = nearestWithin(lat, lng, locations.filter((l) => !l.archived));
  const done = nearestWithin(lat, lng, finished);
  if (!active || !done) return active ?? done;
  const distance = (l: WorkLocation) => haversineMeters(lat, lng, l.lat, l.lng);
  return distance(done) <= distance(active) + SAME_SPOT_M ? done : active;
}
