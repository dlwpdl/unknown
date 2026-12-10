import { useLanguage } from '@/hooks/use-language';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Modal, Platform, StyleSheet, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { Pressable } from '@/components/analytics-controls';
import { CityPlacePhoto } from '@/components/city-place-photo';
import { DiscoveryMap, type DiscoveryMarker } from '@/components/discovery-map';
import { ClayPillFill, useClay } from '@/components/clay';
import { PostPinMap } from '@/components/post-pin-map';
import { SymbolView } from '@/components/symbol-view';
import { ThemedText } from '@/components/themed-text';
import { useCityPlacesRevision } from '@/hooks/use-city-places';
import { ControlStyles, controlPresentation, IconSize } from '@/constants/design-system';
import { useTheme } from '@/hooks/use-theme';
import { getCityDiscoveryPlaces, placeMatchesQuery, type CityPlace } from '@/lib/city-places';
import { DISCOVERY_CATEGORIES, discoveryPlace, pinSubcategory } from '@/lib/discovery';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { isFreshLocation } from '@/lib/location';
import { CITIES } from '@/lib/mock';
import { nearestNeighborhood, neighborhoodName } from '@/lib/neighborhoods';
import { googlePinUrl, type PostPin } from '@/lib/post-maps';

// The revision is part of the cache key: one city's places change only when a refreshed catalog lands.
const discoveryPlaces = (cityId: string | undefined, _revision: number): CityPlace[] => {
  if (!cityId) return [];
  try { return getCityDiscoveryPlaces(cityId); } catch { return []; /* A missing catalog opens the plain pin map. */ }
};

export function PostLocationPicker({ visible, initialPin, initialLabel = '', cityName = '', onClose, onConfirm }: {
  visible: boolean; initialPin: PostPin | null; initialLabel?: string; cityName?: string; onClose: () => void; onConfirm: (pin: PostPin, label: string) => void;
}) {
  const { tr, language } = useLanguage();
  const theme = useTheme(), clay = useClay(), { play } = useInteractionFeedback(), insets = useSafeAreaInsets(), reduced = useReducedMotion();
  const [pin, setPin] = useState<PostPin | null>(initialPin), [label, setLabel] = useState(initialLabel);
  const [query, setQuery] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [folded, setFolded] = useState(false); // 검색으로 고른 뒤에는 검색어를 남기고 결과 목록만 접는다(QA 안드로이드 B10-1)
  const revision = useRef(0);
  const [ready, setReady] = useState(false), [cardHeight, setCardHeight] = useState(150);
  const [dropping, setDropping] = useState(false), [center, setCenter] = useState<{ latitude: number; longitude: number; requestId: number } | null>(initialPin && { latitude: initialPin.latitude, longitude: initialPin.longitude, requestId: 0 });
  // Our map's places come first (owner 2026-11-08 "글쓰기에서 장소추가하면 우리 지도에 있는걸 가져와야"): the phone's address search alone never finds them by name.
  const cityId = CITIES.find(city => city.englishName === cityName)?.id, needle = query.trim().toLocaleLowerCase();
  const catalog = useCityPlacesRevision(cityId);
  let ours: CityPlace[] = [];
  if (needle && cityId) { try { ours = getCityDiscoveryPlaces(cityId).filter(place => placeMatchesQuery(place, needle)).slice(0, 4); } catch { /* A missing catalog leaves the address search. */ } }
  // The picker opens on the map tab's own place pins for the city (owner 2026-11-11 "장소 추가를 열면 지도가 텅 비어 있고"): a place is one tap away and search is for the rest.
  // 직접 핀 놓기 switches to the plain pin map, where any spot or the pin itself can be moved; a city without catalog places opens there.
  // Kept between keystrokes: a new pin list makes the map check and send every pin again (map lag 2026-11-11).
  const places = useMemo(() => discoveryPlaces(cityId, catalog), [cityId, catalog]);
  const free = dropping || !places.length, mapReady = free ? ready : true;
  const chosen = pin && places.find(place => place.latitude === pin.latitude && place.longitude === pin.longitude), accent = theme.accent;
  const area = pin && cityId ? nearestNeighborhood(cityId, pin) : null;
  const markers = useMemo(() => {
    // Same fields as the map tab's place pins (src/app/map.tsx): category colour and 3D art, the kind of place on the second line, TOP 50 and visited places named from further out.
    const list = places.flatMap((place): DiscoveryMarker[] => {
      const item = discoveryPlace(place), category = item && DISCOVERY_CATEGORIES.find(value => value.id === item.category);
      if (!item || !category) return [];
      return [{ id: place.id, latitude: place.latitude, longitude: place.longitude, color: category.color, label: place.name.slice(0, 80), sublabel: tr(pinSubcategory(place.subcategories)?.label ?? category.label).slice(0, 40),
        icon: category.art, ...(item.top25 || item.glingVisited ? { featured: true } : {}), ...(item.top25 ? { top25: true } : {}) }];
    });
    // The map takes at most 500 pins and shows its error card on more (discoveryMarkers); since cities download up to 5,000 places Vancouver has 574 here (QA compose-place-map-broken).
    // Picks come first in the list, as on the map tab, and a chosen place further down still gets its pin.
    const shown = list.slice(0, 499), picked = chosen && list.find(marker => marker.id === chosen.id);
    if (picked && !shown.includes(picked)) shown.push(picked);
    // A spot that is not one of our places (내 위치, an address, an earlier pin) shows as its own chosen pin.
    if (pin && !chosen) shown.push({ id: 'chosen', latitude: pin.latitude, longitude: pin.longitude, color: accent, label: tr('선택한 위치'), featured: true });
    return shown;
  }, [places, pin, chosen, accent, tr]);
  useEffect(() => { const gate = revision; return () => { gate.current++; }; }, []);
  useEffect(() => { const listener = AppState.addEventListener('change', state => { if (state === 'background') { revision.current++; setBusy(false); } }); return () => listener.remove(); }, []);
  // quiet: a tap on a place pin, which the map already answered with its own feedback, so the camera also stays where the person put it.
  const select = (selected: PostPin, name = '', quiet = false) => {
    try { googlePinUrl(selected); } catch { return; }
    revision.current++; if (!quiet) { play('selection'); setCenter({ latitude: selected.latitude, longitude: selected.longitude, requestId: revision.current }); } setPin(selected); setLabel((typeof name === 'string' ? name : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100)); setBusy(false); setMessage('');
  };
  const pick = (place: CityPlace, quiet = false) => { select({ latitude: place.latitude, longitude: place.longitude }, place.name, quiet); if (quiet) setQuery(''); else setFolded(true); };
  const toggle = () => { revision.current++; play('selection'); setBusy(false); setDropping(!free); if (pin) setCenter({ latitude: pin.latitude, longitude: pin.longitude, requestId: revision.current }); };
  const close = () => { revision.current++; setBusy(false); onClose(); };
  const locate = async (search: boolean) => {
    if (!mapReady || busy || (search && !query.trim())) return;
    if (search && ours.length) { pick(ours[0]); return; }
    if (search && Platform.OS === 'web') { play('warning'); setMessage('주소 검색은 앱에서만 돼요. 지도에서 원하는 곳을 골라 주세요.'); return; }
    play('selection'); const operation = ++revision.current; setBusy(true); setMessage('');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!search) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (revision.current !== operation) return;
        if (!permission.granted) throw new Error('PERMISSION');
      } else if (Platform.OS === 'android' && !(await Location.getForegroundPermissionsAsync()).granted) throw new Error('SEARCH_PERMISSION');
      const result = await Promise.race([
        search ? geocodeInCity(query.trim(), cityName) : Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('TIMEOUT')), 15000); }),
      ]);
      if (revision.current !== operation || AppState.currentState !== 'active') return;
      if (Array.isArray(result)) {
        if (!result.length) throw new Error('NOT_FOUND');
        select({ latitude: result[0].latitude, longitude: result[0].longitude }, query.trim());
      } else {
        const fix = { latitude: result.coords.latitude, longitude: result.coords.longitude, accuracy: result.coords.accuracy, measuredAt: result.timestamp, mocked: result.mocked ?? false };
        if (!isFreshLocation(fix) || fix.accuracy == null || fix.accuracy > 250 || Date.now() - fix.measuredAt > 120000) throw new Error('INACCURATE');
        select({ latitude: fix.latitude, longitude: fix.longitude }, '내 위치');
      }
    } catch (error) {
      if (revision.current !== operation) return;
      play('warning'); setMessage(error instanceof Error && error.message === 'PERMISSION' ? '위치 권한이 꺼져 있어요. 지도에서 원하는 지점을 직접 고를 수 있어요.'
        : error instanceof Error && error.message === 'SEARCH_PERMISSION' ? '주소 검색에 위치 권한이 필요해요. 지도에서 핀을 고르거나 내 위치를 눌러 권한을 허용해 주세요.'
        : '위치를 찾지 못했어요. 주소를 다시 확인하거나 지도에서 핀을 골라주세요.');
    } finally { if (timer) clearTimeout(timer); if (revision.current === operation) setBusy(false); }
  };
  return <Modal visible={visible} animationType={reduced ? 'fade' : 'slide'} onRequestClose={close}>
    <SafeAreaProvider style={[styles.backdrop, { backgroundColor: theme.background }]}>
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.header}><Pressable analyticsId="post.location.cancel" accessibilityRole="button" accessibilityLabel={tr("위치 선택 취소")} onPress={() => { play('selection'); close(); }}
        style={({ pressed }) => [ControlStyles.icon, styles.back, controlPresentation(theme, { pressed, clay }).container]}><SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={IconSize.toolbar} tintColor={theme.text} /></Pressable><ThemedText type="smallBold" accessibilityRole="header">{tr("장소 붙이기")}</ThemedText><View style={styles.control} /></View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.canvas}>
        {visible && (free ? <PostPinMap pin={pin} label={label} cityName={cityName} onSelect={select} onReadyChange={setReady} bottomInset={cardHeight + 24} />
          : <DiscoveryMap markers={markers} cityName={cityName} selectedId={chosen ? chosen.id : pin ? 'chosen' : null} center={center} zoom={center ? 15 : undefined} topInset={74} bottomInset={cardHeight + 100} errorText="지도를 불러오지 못했어요. 인터넷 연결을 확인하거나 위 검색칸으로 장소를 찾아 보세요."
            onSelect={id => { const place = places.find(item => item.id === id); if (place) pick(place, true); }} />)}
        <View style={[styles.search, { backgroundColor: theme.card, borderColor: theme.line }]}>
          <TextInput value={query} onChangeText={value => { revision.current++; setBusy(false); setQuery(value); setFolded(false); }} accessibilityLabel={tr("장소·주소 검색")} placeholder={tr("장소나 주소 찾기")} placeholderTextColor={theme.textSecondary}
            onFocus={() => play('selection')} onSubmitEditing={() => void locate(true)} returnKeyType="search" maxLength={150} style={[styles.input, { color: theme.text }]} />
          <Pressable analyticsId="post.location.search" accessibilityRole="button" accessibilityLabel={tr("주소 찾기")} disabled={!mapReady || busy || !query.trim()} onPress={() => void locate(true)} style={[styles.control, clay && { overflow: 'visible', paddingHorizontal: 18 }]}>{clay && <ClayPillFill kind="white" />}<ThemedText themeColor={clay ? undefined : 'accent'}>{tr("검색")}</ThemedText></Pressable>
        </View>
        {ours.length > 0 && !folded && <View style={[styles.results, { backgroundColor: theme.card, borderColor: theme.line }]}>
          <ThemedText type="small" themeColor="textSecondary">{tr("글링 지도에 있는 곳")}</ThemedText>
          {ours.map(place => <Pressable key={place.id} analyticsId="post.location.search" accessibilityRole="button" accessibilityLabel={`${place.name}, ${place.address}`} accessibilityHint={tr("이 장소를 위치로 붙여요")}
            disabled={!mapReady || busy} onPress={() => pick(place)} style={({ pressed }) => [styles.result, { opacity: !mapReady || busy ? 0.5 : pressed ? 0.82 : 1 }]}>
            <CityPlacePhoto place={place} style={styles.photo} />
            <View style={styles.resultText}><ThemedText type="smallBold" numberOfLines={1}>{place.name}</ThemedText><ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>{place.address}</ThemedText></View>
          </Pressable>)}
        </View>}
        {/* Above the pin map's credit line; our place map's credit button sits above this row (its bottomInset). */}
        <View pointerEvents="box-none" style={[styles.tools, { bottom: cardHeight + 48 }]}>
          <Pressable analyticsId="post.location.current" accessibilityRole="button" accessibilityLabel={tr("내 위치 선택")} disabled={!mapReady || busy} onPress={() => void locate(false)} style={[styles.current, clay && { overflow: 'visible', paddingHorizontal: 18 }, { backgroundColor: clay ? 'transparent' : theme.card, borderColor: clay ? 'transparent' : theme.line }]}>{clay && <ClayPillFill kind="white" />}<ThemedText type="smallBold">{busy ? tr("찾는 중…") : tr("내 위치")}</ThemedText></Pressable>
          {places.length > 0 && <Pressable analyticsId="post.location.mode" accessibilityRole="button" onPress={toggle} style={[styles.current, clay && { overflow: 'visible', paddingHorizontal: 18 }, { backgroundColor: clay ? 'transparent' : theme.card, borderColor: clay ? 'transparent' : theme.line }]}>{clay && <ClayPillFill kind="white" />}<ThemedText type="smallBold">{free ? tr("글링 장소 보기") : tr("직접 핀 놓기")}</ThemedText></Pressable>}
        </View>
        <View onLayout={event => setCardHeight(Math.min(900, Math.ceil(event.nativeEvent.layout.height)))} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
          {pin ? <TextInput value={label} onChangeText={value => { revision.current++; setBusy(false); setLabel(value.replace(/[\u0000-\u001f\u007f]/g, ' ')); }} maxLength={100} accessibilityLabel={tr("첨부할 위치 이름")} placeholder={tr("선택한 위치")} placeholderTextColor={theme.textSecondary}
            onFocus={() => play('selection')} style={[styles.name, { color: theme.text, borderColor: theme.line }]} /> : <ThemedText type="smallBold">{tr("지도에서 위치를 선택해 주세요.")}</ThemedText>}
          {!pin && <ThemedText type="small" themeColor="textSecondary">{free ? tr("가게를 누르거나, 원하는 지점으로 핀을 옮겨보세요.") : tr("지도의 장소를 누르거나 이름으로 찾아보세요.")}</ThemedText>}
          {/* A spot without a name still says roughly where it is (QA I-compose-08). */}
          {!!area && <ThemedText type="small" themeColor="textSecondary">{tr('{0} 근처', neighborhoodName(area, language))}</ThemedText>}
          {pin && <ThemedText type="small" themeColor="textSecondary">{tr("글을 올리면 이 위치가 글과 글링 지도에 공개돼요.")}</ThemedText>}
          {!!message && <ThemedText type="small" accessibilityRole="alert">{tr(message)}</ThemedText>}
          <Pressable analyticsId="post.location.confirm" accessibilityRole="button" disabled={!mapReady || !pin || busy} onPress={() => { if (!mapReady || !pin || busy) return; revision.current++; play('selection'); onConfirm(pin, label.trim() || '선택한 위치'); }}
            style={[styles.confirm, clay && { overflow: 'visible', paddingHorizontal: 24 }, { backgroundColor: clay ? 'transparent' : theme.accent, opacity: !mapReady || !pin || busy ? 0.5 : 1 }]}>{clay && <ClayPillFill kind="cta" />}<ThemedText type="smallBold" style={{ color: theme.accentInk }}>{tr("이 위치 첨부")}</ThemedText></Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

// 주소 찾기는 못 알아본 검색어에도 도시 한가운데를 돌려준다(QA B10-2: 'ㅅㄱㄷㄷㄴ'에 시청 앞 핀). 도시 이름만 찾은 자리와 같으면 못 찾은 것으로 본다.
async function geocodeInCity(text: string, cityName: string) {
  const found = await Location.geocodeAsync([text, cityName].filter(Boolean).join(', '));
  if (!found.length || !cityName) return found;
  const [city] = await Location.geocodeAsync(cityName);
  return city && Math.abs(city.latitude - found[0].latitude) < 1e-4 && Math.abs(city.longitude - found[0].longitude) < 1e-4 ? [] : found;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  screen: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center' }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 56 },
  control: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' }, back: { borderWidth: 1 },
  search: { position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', borderWidth: 1, borderRadius: 14, paddingLeft: 12 },
  results: { position: 'absolute', top: 72, left: 16, right: 16, borderWidth: 1, borderRadius: 14, padding: 8, gap: 4 },
  result: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 }, photo: { width: 40, height: 40, borderRadius: 8, overflow: 'hidden' }, resultText: { flex: 1, gap: 2 },
  input: { flex: 1, minHeight: 48 }, canvas: { flex: 1 }, name: { minHeight: 44, fontSize: 17, borderBottomWidth: 1, paddingVertical: 6 },
  tools: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  current: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderWidth: 1, borderRadius: 12 },
  card: { position: 'absolute', bottom: 16, left: 16, right: 16, borderRadius: 16, padding: 12, gap: 8, borderWidth: 1 },
  confirm: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 12 },
});
