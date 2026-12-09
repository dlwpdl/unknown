import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { useCallback, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { cityPlacesRevision, replaceCityPlacesCatalog, subscribeCityPlaces } from '@/lib/city-places';
import { refreshCityPlaces } from '@/lib/city-place-refresh';
import { supabase } from '@/lib/supabase';

// Android AsyncStorage cannot read back one value near 2 MB (CursorWindow) and caps its whole database at 6 MB, and a city's
// places outgrow that. Native apps keep each city in a cache file; if the OS clears it, the next visit downloads once more.
const catalogFile = (key: string, suffix = '') => new File(Paths.cache, `${key}.json${suffix}`);
const catalogStorage = Platform.OS === 'web' ? AsyncStorage : {
  getItem: async (key: string) => { const file = catalogFile(key); return file.exists ? file.text() : null; },
  // Write a temporary file and move it over the catalog (as share-card-image.ts does), so a crash mid-write keeps the last good file.
  setItem: async (key: string, value: string) => {
    const next = catalogFile(key, '.tmp');
    await next.write(value);
    await next.move(catalogFile(key), { overwrite: true });
    // The whole catalog 1.6.0 and earlier kept (about 5 MB in a file, or in AsyncStorage before 1.6.0) is not read any more.
    try {
      const old = new File(Paths.cache, 'gling-city-places.json');
      if (old.exists) await old.delete();
      await AsyncStorage.removeItem('gling.city-places.v1');
    } catch { /* The OS clears the cache folder in time. */ }
  },
};

async function fetchCity(cityId: string) {
  // One city's places (owner 2026-12-06 "다음 앱은 보고 있는 도시만 받기"): a third of the whole catalog this 45 s was sized for on a slow 3G link.
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const { data, error } = await supabase.rpc('get_city_place_catalog_city', { p_city_id: cityId }).abortSignal(controller.signal);
    if (error) throw new Error('PLACE_CATALOG_UNAVAILABLE');
    // null is an answer (a city with no places yet, e.g. Seoul): the validator rejects it and the city is not asked again until the next publication.
    return data;
  } finally { clearTimeout(timeout); }
}

/** Re-renders when place data changes and downloads `cityId`'s places at most once per daily publication. */
export function useCityPlacesRevision(cityId: string | undefined) {
  const revision = useSyncExternalStore(subscribeCityPlaces, cityPlacesRevision, cityPlacesRevision);
  useFocusEffect(useCallback(() => {
    if (!cityId) return;
    const refresh = () => { void refreshCityPlaces(catalogStorage, () => fetchCity(cityId), replaceCityPlacesCatalog, Date.now(), `gling.city-places.v2.${cityId}`); };
    // Reading and checking a saved city (up to 5,000 places) blocks the JS thread for about 0.1–0.3s. It only waits for the JS thread to go idle:
    // measured on a release build (2026-12-09), it ran 0–45ms after a screen opened, usually before that screen had drawn.
    // React Native 0.88 removed InteractionManager; requestIdleCallback is its replacement. Safari has no requestIdleCallback, so web reads at once.
    const idle = Platform.OS === 'web' ? null : requestIdleCallback(refresh, { timeout: 1000 });
    if (idle == null) refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { if (idle != null) cancelIdleCallback(idle); listener.remove(); };
  }, [cityId]));
  return revision;
}
