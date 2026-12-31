import type { DiscoveryItem } from './discovery.ts';
import { isFreshNearbyLocation, type LocationFix } from './location.ts';
import type { PostPin } from './post-maps.ts';

export function discoveryDistanceKm(item: Pick<DiscoveryItem, 'latitude' | 'longitude'>, origin: PostPin | null): number | null {
  const { latitude, longitude } = item;
  if (!origin || latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || !Number.isFinite(origin.latitude) || !Number.isFinite(origin.longitude)
    || Math.abs(origin.latitude) > 90 || Math.abs(origin.longitude) > 180) return null;
  const rad = Math.PI / 180, dLat = (latitude-origin.latitude)*rad, dLon = (longitude-origin.longitude)*rad;
  const a = Math.sin(dLat/2)**2 + Math.cos(origin.latitude*rad)*Math.cos(latitude*rad)*Math.sin(dLon/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1, a)));
}

/** The other city whose centre is nearest to `point` and within 80 km (Toronto's own suburbs reach about 65), or null around `cityId` and far from every city. */
export function otherCityAt<T extends { id: string; center: PostPin }>(point: PostPin, cityId: string, cities: readonly T[]): T | null {
  let near: T | null = null, best = 80;
  for (const city of cities) {
    const km = discoveryDistanceKm(point, city.center);
    if (km !== null && km <= best) { near = city; best = km; }
  }
  return near?.id === cityId ? null : near;
}

/**
 * The zoom that shows `origin` with its `count` nearest points around it, within 150pt of the middle on a 512px-tile map (12–16).
 * Without a located point the city zoom (11) stays.
 */
export function nearbyZoom(origin: PostPin, points: readonly PostPin[], count = 3) {
  const far = points.map(point => discoveryDistanceKm(point, origin)).filter((km): km is number => km !== null).sort((a, b) => a - b).slice(0, count).at(-1);
  if (far === undefined) return 11;
  const zoom = Math.log2(78271.517 * Math.cos(origin.latitude * Math.PI / 180) * 150 / Math.max(far * 1000, 1));
  return Math.min(16, Math.max(12, Math.floor(zoom * 2) / 2));
}

export function sortDiscoveryItems(items: readonly DiscoveryItem[], origin: PostPin | null, order: 'near' | 'discount' | 'saves', saverCount: (item: DiscoveryItem) => number = () => 0) {
  return items.map(item => ({ item, distance: discoveryDistanceKm(item, origin) ?? Infinity, saves: order === 'saves' ? saverCount(item) : 0,
    discount: Number.isFinite(item.webshopDiscount) && item.webshopDiscount! > 0 && item.webshopDiscount! <= 100 ? item.webshopDiscount! : -Infinity }))
    .sort((a, b) => {
      if (order === 'discount' && a.discount !== b.discount) return b.discount-a.discount;
      if (a.saves !== b.saves) return b.saves-a.saves;
      return a.distance === b.distance ? 0 : a.distance-b.distance;
    }).map(row => row.item);
}


export function rankPlacesByDistance<T extends { latitude: number | null; longitude: number | null }>(places: readonly T[], fix: LocationFix | null, now = Date.now()) {
  const origin = fix && isFreshNearbyLocation(fix, now) ? fix : null;
  return places.map((place, index) => ({ place, index, distance: discoveryDistanceKm(place, origin) }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity) || a.index - b.index);
}

export function formatNearbyDistance(distance: number | null, tr: (text: string, ...values: unknown[]) => string) {
  return distance !== null && Number.isFinite(distance) && distance >= 0
    ? distance < .1 ? tr('100m 이내') : tr('약 {0}km', distance.toFixed(1)) : null;
}

// Places Gling members actually go to come first: server-ranked ratings/saves, then Gling's own visits; the rest keep their order.
export function preferVisitedPlaces<T extends { place: { id: string; glingVisited?: unknown } }>(rows: readonly T[], signalIds: readonly string[]) {
  const rank = ({ place }: T) => { const index = signalIds.indexOf(place.id); return index >= 0 ? index : place.glingVisited ? signalIds.length : signalIds.length + 1; };
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

// Event lists (QA C22-3): one row per event id even when loaded pages overlap, then the city's own day and start time; an event with no time yet goes last on its day, ties keep load order.
// The venue's own clock comes first because that is what each row shows: the feed tags some Vancouver venues with Los Angeles
// time, so their startsAt is an hour late now that BC stays on UTC-7 (tz 2026b, final QA C22-3).
export function sortEventList<T extends { id: string; localDate?: string | null; localTime?: string | null; startsAt?: string | null }>(events: readonly T[]): T[] {
  const seen = new Set<string>(), day = (event: T) => event.localDate ?? '9999-12-31', time = (event: T) => Date.parse(event.startsAt ?? '') || Infinity;
  const clock = (event: T) => /^\d{2}:\d{2}/.test(event.localTime ?? '') ? event.localTime!.slice(0, 5) : '99:99';
  return events.filter(event => !seen.has(event.id) && !!seen.add(event.id)).sort((a, b) => day(a).localeCompare(day(b)) || clock(a).localeCompare(clock(b)) || time(a) - time(b) || 0);
}
