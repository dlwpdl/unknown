import bundledCatalog from './city-places.catalog.json';
import photoSnapshot from './city-places.photos.json';
import visitedPlaces from './gling-visited.json';
import koreanNames from './city-places.ko.json';
import { replaceExternalPlaceRatings } from './place-external-ratings';
import { readCityServices, type CityService } from './city-services';
import { CITIES } from '@/lib/mock';

export type PlaceCategory = 'all' | 'food' | 'cafe' | 'places';
export type PlacePhoto = {
  placeId: string; cityId: string; uri: string; sourceUrl: string;
  artist: string; license: string; licenseUrl: string; imageSha256: string;
  title?: string; discoveredVia?: 'Wikimedia Commons' | 'Openverse' | 'Flickr' | 'Business site';
};
export type CityPlace = {
  id: string; cityId: string; name: string; category: Exclude<PlaceCategory, 'all'>;
  latitude: number; longitude: number; address: string; sourceUrl: string;
  website?: string | null; openingHours?: string | null;
  // P3 전화·인스타 buttons: no bundled place has these yet (0/1250 on 2026-11-05); the screen checks them before showing a button.
  phone?: string | null; instagram?: string | null;
  nightlife?: true;
  // Filled by the place automation when a source backs it; absent means unknown, never a guess.
  priceLevel?: 1 | 2 | 3 | 4;
  subcategories?: string[];
  photo?: PlacePhoto | null;
  mapPhotoUri?: string;
  recommendation?: PlaceRecommendation;
  diningRecommendation?: PlaceRecommendation;
  glingVisited?: { sourceUrl: string; line?: { ko: string; en: string } };
  // 소개 3칸 (G2), written by the place automation from the place's own site or menu; each line may be missing.
  intro?: PlaceIntro;
  // Korean names for search only, never shown (owner 2026-11-08 "영어를 한글로 쳐도 나오게하자", "물론 보이는건 영어로만 보이게하고").
  searchNames?: string[];
  // Map states from a cited source (owner 2026-11-13), filled by the place automation; absent means unknown. on/since are YYYY-MM-DD.
  opened?: { on: string; sourceUrl: string };
  hot?: { since: string; sourceUrl: string; sourceName: string };
};
export type PlaceIntro = { vibe?: string; order?: string; when?: string; vibeEn?: string; orderEn?: string; whenEn?: string; sourceUrl: string };
const INTRO_FIELDS = ['vibe', 'order', 'when', 'vibeEn', 'orderEn', 'whenEn'] as const;
export type PlaceRecommendation = { placeId: string; reason: string; reasonEn?: string; sourceUrl: string; verifiedAt: string };

type PhotoCatalog = {
  cities: Record<string, PlacePhoto[]>;
  additionalCatalog?: { cities: Record<string, PlacePhoto[]> };
  flickrCatalog?: { cities: Record<string, PlacePhoto[]> };
};
type PlaceCatalog = {
  photoCatalog?: PhotoCatalog; externalRatings?: unknown;
  collectedAt: string; selectionRevision?: number; recommendationTheme?: 'photo-spots'; cities: Record<string, { coverage: string; places: CityPlace[]; regionalPlaces?: CityPlace[]; regionalPhotos?: PlacePhoto[]; recommendations?: PlaceRecommendation[]; diningRecommendations?: PlaceRecommendation[];
    // Places past the 200 that 1.4.4/1.4.5 accept per city; those apps ignore these fields.
    extraPlaces?: CityPlace[]; extraRecommendations?: PlaceRecommendation[]; extraPhotos?: PlacePhoto[];
    // Places past the 500 (200 + 300 extra) that 1.5.1 and earlier accept per city; those apps ignore these fields.
    // Up to 4,500, so a city holds 5,000 (owner 2026-12-06 "다음 앱에 그 여유를 각도시별 5000개로 늘려"); 1.6.0 and earlier take 500.
    morePlaces?: CityPlace[]; moreRecommendations?: PlaceRecommendation[]; morePhotos?: PlacePhoto[];
    // 생활 서비스 from 1.8.1, read by readCityServices; earlier apps ignore the field.
    services?: unknown }>;
};
// Seoul has no places yet and stays out of the catalog: released apps reject a server payload with any other city set.
const withoutCatalog: PlaceCatalog['cities'] = { seoul: { coverage: 'city-center', places: [] } };
const withEmptyCities = (value: PlaceCatalog): PlaceCatalog => ({ ...value, cities: { ...withoutCatalog, ...value.cities } });
const snapshot = withEmptyCities(bundledCatalog as PlaceCatalog);
let catalog = snapshot;
let photoCatalog = photoSnapshot as PhotoCatalog;
// The app downloads one city at a time (get_city_place_catalog_city), so each city keeps the date of the copy it last applied.
type CatalogStamp = Pick<PlaceCatalog, 'selectionRevision' | 'collectedAt'>;
let cityStamps: Record<string, CatalogStamp> = {};
const cityStamp = (cityId: string): CatalogStamp => cityStamps[cityId] ?? catalog;
const isNewer = (next: CatalogStamp, current: CatalogStamp) => (next.selectionRevision ?? 0) > (current.selectionRevision ?? 0)
  || ((next.selectionRevision ?? 0) === (current.selectionRevision ?? 0) && Date.parse(next.collectedAt) > Date.parse(current.collectedAt));
export let CITY_PLACES_COLLECTED_AT = catalog.collectedAt;
let revision = 0;
const listeners = new Set<() => void>();
export const cityPlacesRevision = () => revision;
export function subscribeCityPlaces(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

function regionalPlacesForCity(cityId: string): CityPlace[] {
  return catalog.cities[cityId].regionalPlaces ?? (snapshot as PlaceCatalog).cities[cityId]?.regionalPlaces ?? [];
}

const addedPlacesForCity = (cityId: string) => [...regionalPlacesForCity(cityId), ...(catalog.cities[cityId].extraPlaces ?? []), ...(catalog.cities[cityId].morePlaces ?? [])];
const diningPicksForCity = (cityId: string) => [...(catalog.cities[cityId].diningRecommendations ?? []), ...(catalog.cities[cityId].extraRecommendations ?? []), ...(catalog.cities[cityId].moreRecommendations ?? [])];

function photosForCity(cityId: string): PlacePhoto[] {
  const photos = [...(photoCatalog.cities[cityId] ?? [])], ids = new Set(photos.map(photo => photo.placeId));
  for (const group of [photoCatalog.additionalCatalog, photoCatalog.flickrCatalog]) {
    for (const photo of group?.cities[cityId] ?? []) {
      if (ids.has(photo.placeId)) continue;
      ids.add(photo.placeId);
      photos.push(photo);
    }
  }
  for (const photo of [...(catalog.cities[cityId].regionalPhotos ?? (snapshot as PlaceCatalog).cities[cityId]?.regionalPhotos ?? []), ...(catalog.cities[cityId].extraPhotos ?? []), ...(catalog.cities[cityId].morePhotos ?? [])]) {
    if (!ids.has(photo.placeId)) { ids.add(photo.placeId); photos.push(photo); }
  }
  return photos;
}

export function replaceCityPlacesCatalog(value: unknown, now = Date.now()): boolean {
  const next = value as PlaceCatalog;
  const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
  const invalid = () => { throw new Error('INVALID_PLACE_CATALOG'); };
  // Parsing a URL is most of this check's time on the phone, so a photo's three links are parsed once and the parsed URL is reused.
  const httpsUrl = (v: unknown) => {
    if (!text(v, 2500)) return null;
    try { const u = new URL(v as string); return u.protocol === 'https:' && !u.username && !u.password ? u : null; } catch { return null; }
  };
  const https = (v: unknown) => httpsUrl(v) !== null;
  const photoUrls = (photo: PlacePhoto) => [httpsUrl(photo.uri) ?? invalid(), httpsUrl(photo.sourceUrl) ?? invalid(), httpsUrl(photo.licenseUrl) ?? invalid()] as const;
  const day = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
  const cited = (v: unknown, dateKey: 'on' | 'since', extra: readonly string[]) => !!v && typeof v === 'object' && !Array.isArray(v) && day((v as Record<string, unknown>)[dateKey])
    && https((v as Record<string, unknown>).sourceUrl) && Object.keys(v).every(key => [dateKey, 'sourceUrl', ...extra].includes(key));
  const validateFlickrPhoto = (photo: PlacePhoto, cityId: string, ids: Set<string>, discoveredVia: 'Openverse' | 'Flickr') => {
    if (!photo || photo.cityId !== cityId || !ids.has(photo.placeId)
      || !text(photo.artist, 1000) || !text(photo.title, 1000) || photo.discoveredVia !== discoveredVia
      || !/^[a-f0-9]{64}$/.test(photo.imageSha256)) invalid();
    const [image, source, license] = photoUrls(photo);
    const imageId = /^\/\d+\/([1-9]\d*)_[a-f0-9]+(?:_[a-z0-9]+)?\.(?:jpe?g|png)$/i.exec(image.pathname)?.[1];
    const sourceId = /^\/photos\/[^/]+\/([1-9]\d*)\/?$/.exec(source.pathname)?.[1];
    const cc = /^CC BY(-SA)? ([234]\.0|2\.5)$/.exec(photo.license);
    const licensePath = photo.license === 'CC0' ? '/publicdomain/zero/1.0' : photo.license === 'Public domain' ? '/publicdomain/mark/1.0'
      : cc ? `/licenses/by${cc[1] ? '-sa' : ''}/${cc[2]}` : null;
    if (image.hostname !== 'live.staticflickr.com' || source.hostname !== 'www.flickr.com' || !sourceId || imageId !== sourceId
      || image.port || image.search || image.hash || source.port || source.search || source.hash
      || license.hostname !== 'creativecommons.org' || license.port || license.search || license.hash
      || !licensePath || license.pathname.replace(/\/$/, '') !== licensePath) invalid();
  };
  const catalogCities = CITIES.filter(city => !Object.hasOwn(withoutCatalog, city.id));
  const keys = next?.cities && typeof next.cities === 'object' ? Object.keys(next.cities) : [];
  // Either the whole catalog or one city's slice from get_city_place_catalog_city, which carries only that city's rows.
  const slice = keys.length === 1 && catalogCities.length > 1, cityId = keys[0];
  const targetCities = slice ? catalogCities.filter(city => city.id === cityId) : catalogCities;
  if (!next || !text(next.collectedAt, 80) || !Number.isFinite(Date.parse(next.collectedAt)) || Date.parse(next.collectedAt) > now + 300_000
    || !next.cities || keys.length !== targetCities.length || keys.some(id => !targetCities.some(c => c.id === id))) invalid();
  if (next.recommendationTheme !== 'photo-spots') return false;
  const nextSelection = next.selectionRevision ?? 0;
  if (!Number.isSafeInteger(nextSelection) || nextSelection < 0) invalid();
  // A catalog that would not replace the current one skips the full per-city validation below. A whole catalog must also be newer than every city slice.
  if ((slice ? [cityStamp(cityId)] : [catalog, ...Object.values(cityStamps)]).some(current => !isNewer(next, current))) return false;
  for (const city of targetCities) {
    const data = next.cities[city.id];
    if (next.photoCatalog && (!next.photoCatalog.cities || Object.keys(next.photoCatalog.cities).length !== targetCities.length)) invalid();
    if (!data || !['municipal-boundary', 'city-center'].includes(data.coverage) || !Array.isArray(data.places) || !data.places.length || data.places.length > 200) invalid();
    const ids = new Set<string>();
    if (data.regionalPlaces !== undefined && (!Array.isArray(data.regionalPlaces) || data.regionalPlaces.length > 4500)) invalid();
    if (data.extraPlaces !== undefined && (!Array.isArray(data.extraPlaces) || data.extraPlaces.length > 300)) invalid();
    if (data.morePlaces !== undefined && (!Array.isArray(data.morePlaces) || data.morePlaces.length > 4500)) invalid();
    for (const rows of [data.places, data.regionalPlaces ?? [], data.extraPlaces ?? [], data.morePlaces ?? []]) {
      const seen = new Set<string>();
      for (const p of rows) {
        if (!p || !text(p.id, 80) || !/^osm:(node|way|relation):[1-9]\d*$/.test(p.id) || seen.has(p.id) || p.cityId !== city.id || !text(p.name, 300)
          || !['food', 'cafe', 'places'].includes(p.category) || !Number.isFinite(p.latitude) || p.latitude < 40 || p.latitude > 85
          || !Number.isFinite(p.longitude) || p.longitude < -142 || p.longitude > -52 || typeof p.address !== 'string' || p.address.length > 1000
          || p.sourceUrl !== `https://www.openstreetmap.org/${p.id.split(':').slice(1).join('/')}`
          || (p.website != null && !https(p.website)) || (p.openingHours != null && !text(p.openingHours, 1000))
          || (p.nightlife !== undefined && p.nightlife !== true)
          || (p.priceLevel !== undefined && ![1, 2, 3, 4].includes(p.priceLevel))
          || (p.opened !== undefined && !cited(p.opened, 'on', []))
          || (p.hot !== undefined && (!cited(p.hot, 'since', ['sourceName']) || !text(p.hot.sourceName, 80)))
          // Unknown subcategory names are ignored on read, so a later value does not reject the catalog.
          || (p.subcategories !== undefined && (!Array.isArray(p.subcategories) || p.subcategories.length > 12 || p.subcategories.some(value => !text(value, 40))))
          || (p.intro !== undefined && (!p.intro || typeof p.intro !== 'object' || !https(p.intro.sourceUrl) || !INTRO_FIELDS.some(key => p.intro![key] !== undefined)
            || INTRO_FIELDS.some(key => p.intro![key] !== undefined && !text(p.intro![key], 160))))) invalid();
        seen.add(p.id); ids.add(p.id);
      }
    }
    const baseIds = new Set(data.places.map(place => place.id)), extraIds = new Set((data.extraPlaces ?? []).map(place => place.id));
    const moreIds = new Set((data.morePlaces ?? []).map(place => place.id));
    if ([...extraIds].some(id => baseIds.has(id)) || [...moreIds].some(id => baseIds.has(id) || extraIds.has(id))) invalid();
    for (const [photos, photoIds, regional, max] of [...(next.photoCatalog ? [[next.photoCatalog.cities[city.id], baseIds, false, 200] as const] : []), ...(data.regionalPhotos !== undefined ? [[data.regionalPhotos, ids, true, 4500] as const] : []),
      ...(data.extraPhotos !== undefined ? [[data.extraPhotos, extraIds, false, 300] as const] : []), ...(data.morePhotos !== undefined ? [[data.morePhotos, moreIds, false, 4500] as const] : [])]) {
      const seenPhotos = new Set<string>();
      if (!Array.isArray(photos) || photos.length > max) invalid();
      for (const photo of photos) {
        if (regional && (photo?.discoveredVia === 'Openverse' || photo?.discoveredVia === 'Flickr')) {
          validateFlickrPhoto(photo, city.id, photoIds, photo.discoveredVia);
          if (seenPhotos.has(photo.placeId)) invalid();
          seenPhotos.add(photo.placeId); continue;
        }
        if (!photo || photo.cityId !== city.id || !photoIds.has(photo.placeId) || seenPhotos.has(photo.placeId)
          || typeof photo.artist !== 'string' || !photo.artist.trim() || photo.artist.length > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.artist) || !/^[a-f0-9]{64}$/.test(photo.imageSha256)) invalid();
        const [image, source, license] = photoUrls(photo);
        if (photo.discoveredVia === 'Business site') {
          // Venue-provided photo: the business page is both image credit and licence reference.
          if (photo.license !== 'Business-provided photo' || photo.licenseUrl !== photo.sourceUrl) invalid();
        } else if (!/^(CC BY(?:-SA)? [234]\.0|CC BY(?:-SA)? 2\.5|CC0|Public domain)$/.test(photo.license)
          || !['thumb.wikimedia.org', 'upload.wikimedia.org'].includes(image.hostname) || !image.pathname.startsWith('/wikipedia/commons/')
          || source.hostname !== 'commons.wikimedia.org' || !source.pathname.startsWith('/wiki/File:')
          || license.hostname !== 'creativecommons.org' || !/^\/(licenses|publicdomain)\//.test(license.pathname)) invalid();
        seenPhotos.add(photo.placeId);
      }
    }
    for (const [picks, dining, pickIds, max] of [[data.recommendations, false, baseIds, 50], [data.diningRecommendations ?? [], true, baseIds, 200], [data.extraRecommendations ?? [], false, extraIds, 300], [data.moreRecommendations ?? [], false, moreIds, 4500]] as const) {
      if (!Array.isArray(picks) || picks.length > max) invalid();
      const selected = new Set<string>();
      for (const pick of picks!) {
        if (!pick || !pickIds.has(pick.placeId) || selected.has(pick.placeId) || !text(pick.reason, 500) || (pick.reasonEn !== undefined && !text(pick.reasonEn, 500)) || !https(pick.sourceUrl)
          || !text(pick.verifiedAt, 80) || !Number.isFinite(Date.parse(pick.verifiedAt)) || Date.parse(pick.verifiedAt) > now + 300_000
          || (dining && !data.places.some(p => p.id === pick.placeId && ['food', 'cafe'].includes(p.category)))) invalid();
        selected.add(pick.placeId);
      }
    }
  }
  const optional: Pick<PhotoCatalog, 'additionalCatalog' | 'flickrCatalog'> = {};
  for (const [field, discoveredVia] of [['additionalCatalog', 'Openverse'], ['flickrCatalog', 'Flickr']] as const) {
    if (next.photoCatalog?.[field] === undefined) continue;
    try {
      const extra = next.photoCatalog[field];
      if (!extra || !extra.cities || typeof extra.cities !== 'object' || Array.isArray(extra.cities)) invalid();
      for (const [cityId, rows] of Object.entries(extra.cities)) {
        if (!CITIES.some(city => city.id === cityId) || !Array.isArray(rows) || rows.length > 200) invalid();
        const ids = new Set(next.cities[cityId].places.map(place => place.id)), seen = new Set<string>();
        for (const photo of rows) {
          validateFlickrPhoto(photo, cityId, ids, discoveredVia);
          if (seen.has(photo.placeId)) invalid();
          seen.add(photo.placeId);
        }
      }
      optional[field] = extra;
    } catch { /* An invalid optional group must not discard the compatible Commons catalog. */ }
  }
  if (next.externalRatings !== undefined) {
    if (!Array.isArray(next.externalRatings) || next.externalRatings.some(row => !row || typeof row !== 'object'
      || !next.cities[row.cityId]?.places.some(place => place.id === row.placeId && place.name === row.placeName))
      || !replaceExternalPlaceRatings(next.externalRatings, slice ? cityId : undefined)) invalid();
  }
  if (slice) {
    // A slice replaces only its own city's rows; other cities keep what they last applied.
    const withCity = (group: { cities: Record<string, PlacePhoto[]> } | undefined, rows: PlacePhoto[] | undefined) => ({ cities: { ...group?.cities, [cityId]: rows ?? [] } });
    if (next.photoCatalog) photoCatalog = { ...photoCatalog, cities: { ...photoCatalog.cities, [cityId]: next.photoCatalog.cities[cityId] },
      additionalCatalog: withCity(photoCatalog.additionalCatalog, optional.additionalCatalog?.cities[cityId]), flickrCatalog: withCity(photoCatalog.flickrCatalog, optional.flickrCatalog?.cities[cityId]) };
    catalog = { ...catalog, recommendationTheme: 'photo-spots', cities: { ...catalog.cities, [cityId]: next.cities[cityId] } };
    cityStamps = { ...cityStamps, [cityId]: { selectionRevision: next.selectionRevision, collectedAt: next.collectedAt } };
  } else {
    if (next.photoCatalog) photoCatalog = { ...next.photoCatalog, additionalCatalog: optional.additionalCatalog, flickrCatalog: optional.flickrCatalog };
    catalog = withEmptyCities(next); cityStamps = {};
  }
  // shortcut: one date for all cities, that of the copy applied last (the city on screen); give each city its own if a screen lists several.
  CITY_PLACES_COLLECTED_AT = next.collectedAt; revision++;
  listeners.forEach(listener => listener());
  return true;
}

function reviewedPicks(cityId: string): PlaceRecommendation[] {
  if (catalog.recommendationTheme !== 'photo-spots') return [];
  const current = catalog.cities[cityId].recommendations ?? [];
  // Bundled additions belong only to the same editorial selection.
  const stamp = cityStamp(cityId);
  const additions = (stamp.selectionRevision === (snapshot as PlaceCatalog).selectionRevision ? (snapshot as PlaceCatalog).cities[cityId].recommendations ?? [] : [])
    .filter(pick => Date.parse(pick.verifiedAt) > Date.parse(stamp.collectedAt) && !current.some(item => item.placeId === pick.placeId));
  return [...current, ...additions].slice(0, 50);
}

function displayedPicks(cityId: string): PlaceRecommendation[] {
  if (catalog.recommendationTheme !== 'photo-spots') return [];
  const city = catalog.cities[cityId];
  const places = new Map([...(snapshot as PlaceCatalog).cities[cityId].places, ...addedPlacesForCity(cityId), ...city.places].map(place => [place.id, place]));
  const photographed = new Set(photosForCity(cityId).map(photo => photo.placeId));
  const picks = [...reviewedPicks(cityId), ...diningPicksForCity(cityId)];
  const seen = new Set<string>();
  const groups = (['places', 'food', 'cafe'] as const).map(category => picks.filter(pick => {
    if (places.get(pick.placeId)?.category !== category || seen.has(pick.placeId)) return false;
    seen.add(pick.placeId);
    return true;
  }).sort((a, b) => Number(photographed.has(b.placeId)) - Number(photographed.has(a.placeId))));
  const selected: PlaceRecommendation[] = [];
  for (let index = 0; groups.some(group => group[index]); index++) {
    for (const group of groups) if (group[index]) selected.push(group[index]);
  }
  return selected.slice(0, 50);
}

// Keep unselected OSM identities available to existing detail and review links.
const koreanNamesFor = (id: string) => { const names = (koreanNames as Record<string, unknown> | undefined)?.[id]; return Array.isArray(names) ? names as string[] : undefined; };
const squash = (text: string) => text.normalize('NFC').toLocaleLowerCase().replace(/\s+/g, '');
/** True when the query is inside one of the place's Korean search names, spaces ignored ("콜렉티브카페" finds "크루 콜렉티브 카페"). */
export function koreanNameMatches(names: readonly string[] | undefined, query: string): boolean {
  const needle = squash(query);
  return !!needle && (names ?? []).some(name => squash(name).includes(needle));
}
/** A place search box: the shown (English) name or address, or a Korean search name. */
export function placeMatchesQuery(place: Pick<CityPlace, 'name' | 'address' | 'searchNames'>, query: string): boolean {
  return squash(`${place.name} ${place.address}`).includes(squash(query)) || koreanNameMatches(place.searchNames, query);
}

// Built once per city and catalog revision: the map, today and place screens ask for the same list (up to 5,000 places) on every render.
// Each caller gets its own array copy, so sorting a result never changes the next caller's list.
const built = new Map<string, CityPlace[]>();
let builtRevision = -1;
function remembered(key: string, build: () => CityPlace[]): CityPlace[] {
  if (builtRevision !== revision) { built.clear(); builtRevision = revision; }
  let value = built.get(key);
  if (!value) built.set(key, value = build());
  return value.slice();
}

export function getCityPlaces(cityId: string, category: PlaceCategory = 'all'): CityPlace[] {
  return remembered(`places:${cityId}:${category}`, () => buildCityPlaces(cityId, category));
}

function buildCityPlaces(cityId: string, category: PlaceCategory): CityPlace[] {
  if (!CITIES.some(city => city.id === cityId)) throw new Error('INVALID_PLACE_CITY');
  if (!['all', 'food', 'cafe', 'places'].includes(category)) throw new Error('INVALID_PLACE_CATEGORY');
  const city = catalog.cities[cityId];
  if (!city) throw new Error('PLACE_CATALOG_MISSING');
  // shortcut: verified photos cover a subset; add licensed same-place images as they are checked.
  const photos = photosForCity(cityId);
  const photoOrder = new Map(photos.map((photo, index) => [photo.placeId, index]));
  const reviewed = new Map(displayedPicks(cityId).map(pick => [pick.placeId, pick]));
  const dining = new Map(diningPicksForCity(cityId).map(pick => [pick.placeId, pick]));
  const currentIds = new Set(city.places.map(place => place.id));
  const current = [...city.places, ...addedPlacesForCity(cityId).filter(place => !currentIds.has(place.id))];
  for (const place of current) currentIds.add(place.id);
  const archived = (snapshot as PlaceCatalog).cities[cityId]?.places.filter(place => !currentIds.has(place.id)) ?? [];
  return [...current, ...archived].filter(place => category === 'all' || place.category === category)
    .map(place => {
      const visit = (visitedPlaces as { cityId: string; placeId: string; sourceUrl: string; line?: { ko: string; en: string }; photo?: (typeof photos)[number] }[]).find(row => row.cityId === cityId && row.placeId === place.id);
      return { ...place, photo: photos[photoOrder.get(place.id) ?? -1] ?? visit?.photo ?? null, recommendation: reviewed.get(place.id), diningRecommendation: dining.get(place.id),
        glingVisited: visit ? { sourceUrl: visit.sourceUrl, ...(visit.line ? { line: visit.line } : {}) } : undefined, searchNames: koreanNamesFor(place.id) };
    })
    .sort((a, b) => (photoOrder.get(a.id) ?? photos.length) - (photoOrder.get(b.id) ?? photos.length));
}

export function getCityRecommendations(cityId: string, category: PlaceCategory = 'all'): CityPlace[] {
  const places = getCityPlaces(cityId, category), picks = displayedPicks(cityId);
  const byId = new Map(places.map(place => [place.id, place]));
  return picks.flatMap(pick => {
    const place = byId.get(pick.placeId);
    return place ? [{ ...place, recommendation: pick }] : [];
  });
}

// Keep all admitted map destinations even when the displayed Top list is capped.
export function getCityDiscoveryPlaces(cityId: string): CityPlace[] {
  return remembered(`discovery:${cityId}`, () => buildCityDiscoveryPlaces(cityId));
}

function buildCityDiscoveryPlaces(cityId: string): CityPlace[] {
  const places = getCityPlaces(cityId), byId = new Map(places.map(place => [place.id, place]));
  const picks = [...reviewedPicks(cityId), ...diningPicksForCity(cityId)];
  const ids = new Set([...picks.map(pick => pick.placeId), ...addedPlacesForCity(cityId).map(place => place.id), ...places.filter(place => place.glingVisited).map(place => place.id)]);
  return [...ids].flatMap(id => { const place = byId.get(id); return place ? [place] : []; });
}

// A map place the writer may take as its place (owner 2026-11-11 "지도에서 장소누르고 글 추가"): the same places its place search lists,
// in a city that takes posts. Anything else, such as a stale link or a city that is not open yet, gives null.
export function composePlace(cityId: unknown, placeId: unknown): CityPlace | null {
  if (typeof cityId !== 'string' || typeof placeId !== 'string' || CITIES.find(city => city.id === cityId)?.state !== 'open') return null;
  try { return getCityDiscoveryPlaces(cityId).find(place => place.id === placeId) ?? null; } catch { return null; }
}

export function getCityBrowsePlaces(cityId: string, category: PlaceCategory = 'all'): CityPlace[] {
  getCityPlaces(cityId, category);
  return category === 'all' ? getCityRecommendations(cityId) : getCityDiscoveryPlaces(cityId).filter(place => place.category === category);
}

/** The city's service businesses with prices (생활 서비스); empty until the server catalog carries them. */
export const getCityServices = (cityId: string): CityService[] => readCityServices(catalog.cities[cityId]?.services);

export function getCityPlacesCoverage(cityId: string): string {
  getCityPlaces(cityId);
  if (regionalPlacesForCity(cityId).length) return '도시와 인근 지역의 장소';
  return catalog.cities[cityId].coverage === 'municipal-boundary' ? '도시 경계 안의 장소' : '도심 주변의 장소';
}
