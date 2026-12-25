/** Phone features: address search, GPS, sharing, downloading, the share target. */

export interface AddressResult {
  label: string;
  lat: number;
  lng: number;
}

interface NominatimRow {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: Record<string, string | undefined>;
}

/** An address the way he would write it: "Kerkstraat 12, 3811 CW Amersfoort". */
export function shortAddress(row: Pick<NominatimRow, 'display_name' | 'address'>): string {
  const a = row.address ?? {};
  const street = a.road ?? a.pedestrian ?? a.residential ?? a.hamlet;
  const town = a.city ?? a.town ?? a.village ?? a.municipality;
  if (!street || !town) return row.display_name ?? '';
  return `${[street, a.house_number].filter(Boolean).join(' ')}, ${[a.postcode, town].filter(Boolean).join(' ')}`;
}

/**
 * Looks up an address with OpenStreetMap Nominatim. This is the only place
 * the app sends anything over the network, and it only sends the typed address.
 * Called on a button tap, never per keystroke (Nominatim allows 1 request/second).
 */
async function lookUp(query: string): Promise<AddressResult[]> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('limit', '5');
  url.searchParams.set('countrycodes', 'nl,be,de');
  url.searchParams.set('accept-language', 'nl');
  url.searchParams.set('q', query);
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Nominatim ${response.status}`);
  const rows = (await response.json()) as NominatimRow[];
  const results = rows
    .map((row) => ({ label: shortAddress(row), lat: Number(row.lat), lng: Number(row.lon) }))
    .filter((r) => r.label !== '' && Number.isFinite(r.lat) && Number.isFinite(r.lng));
  // Shortened, two parts of the same street can read the same: one of them is enough.
  return results.filter((r, i) => results.findIndex((x) => x.label === r.label) === i);
}

/** "Kerkstraat 12a, Zutphen" → "Kerkstraat, Zutphen": for a new house that is not on the map yet. */
export function withoutHouseNumber(query: string): string {
  return query
    .replace(/\s+\d+\s*[a-z]?(?:\s*[-/]\s*\w+)?(?=\s*(?:,|$))/i, '')
    .trim();
}

export async function searchAddress(query: string): Promise<{ results: AddressResult[]; streetOnly: boolean }> {
  const results = await lookUp(query);
  const street = withoutHouseNumber(query);
  if (results.length > 0 || street === query) return { results, streetOnly: false };
  await new Promise((resolve) => setTimeout(resolve, 1100)); // at most one request per second
  return { results: await lookUp(street), streetOnly: true };
}

/** A map with a marker on this spot, in the browser or the Maps app. */
export function mapUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      reject,
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  });
}

export function canShareFile(file: File): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
}

/** Opens the Android share sheet. Resolves false if the user closed it. */
export async function shareFile(file: File): Promise<boolean> {
  try {
    // Files only: some Android apps reject a share that also carries a title or text.
    await navigator.share({ files: [file] });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return false;
    throw err;
  }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const SHARE_CACHE = 'urenstaat-share';

/**
 * Picks up a file that was shared into the app from another Android app.
 * The service worker stored it in a cache and redirected to "?shared=1".
 */
export async function takeSharedFile(): Promise<File | null> {
  const params = new URLSearchParams(window.location.search);
  if (!params.has('shared')) return null;
  window.history.replaceState(null, '', window.location.pathname);
  if (!('caches' in window)) return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const key = new URL('./shared-timeline', document.baseURI).href;
    const response = await cache.match(key);
    if (!response) return null;
    const blob = await response.blob();
    await cache.delete(key);
    return new File([blob], 'Tijdlijn.json', { type: 'application/json' });
  } catch {
    return null;
  }
}

export function registerServiceWorker() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // The app still works online without it.
      });
    });
  }
}
