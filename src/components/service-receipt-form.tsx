import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, TextInput, View, type GestureResponderEvent, type ViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable, ScrollView } from '@/components/analytics-controls';
import { RaisedActionButton } from '@/components/raised-action-button';
import { SelectionChip } from '@/components/selection-chip';
import { SymbolView } from '@/components/symbol-view';
import { ThemedText } from '@/components/themed-text';
import { ControlStyles, Typography } from '@/constants/design-system';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { SERVICE_MIDS, itemKey, priceLabel, unitLabel, type CityService } from '@/lib/city-services';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { preparePostImage } from '@/lib/post-image-picker';
import { isEvidenceUrl, sendServiceBusiness, sendServiceReceipt, serviceReceiptError } from '@/lib/service-price-reports';
import { supabase } from '@/lib/supabase';

type Photo = { uri: string; width: number; height: number };
type Bar = { x: number; y: number };
const BAR = { w: 0.5, h: 0.07 };
const CUSTOM = '__custom__';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The covered receipt as it is on screen; only the bars-burned-in copy ever leaves the phone. */
async function captureCovered(view: ViewInstance, photo: Photo) {
  const scale = Math.min(1, 1600 / Math.max(photo.width, photo.height));
  const width = Math.round(photo.width * scale), height = Math.round(photo.height * scale);
  let uri: string;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded lazily like share-card-image.ts; without it nothing is sent
    const { captureRef } = require('react-native-view-shot') as typeof import('react-native-view-shot');
    uri = await captureRef(view as never, { format: 'png', result: 'tmpfile', width, height });
  } catch { throw new Error('CAPTURE_UNAVAILABLE'); }
  return preparePostImage({ uri, width, height } as ImagePicker.ImagePickerAsset);
}

/** 가격이 달라요: a member sends the price they paid with a receipt; an admin checks it before anyone else sees it.
 * With no service it is 여기 없는 비즈니스: name, kind, address or link and one price, with a photo or a link as evidence. */
export function ServiceReceiptForm({ cityId, service, sub: initialSub, onClose, onSent }: { cityId: string; service: CityService | null; sub: string; onClose: () => void; onSent: () => void }) {
  const theme = useTheme(), { tr, language } = useLanguage(), { play } = useInteractionFeedback(), { me } = useAuth();
  const [sub, setSub] = useState(initialSub), [name, setName] = useState(''), [place, setPlace] = useState(''), [link, setLink] = useState('');
  const kinds = SERVICE_MIDS.find(mid => mid.subs.some(value => value.id === initialSub))?.subs ?? [];
  const items = (service?.prices ?? []).filter(price => !price.sub || price.sub === sub)
    .filter((price, index, all) => all.findIndex(other => itemKey(other) === itemKey(price)) === index);
  const [item, setItem] = useState(items[0] ? itemKey(items[0]) : CUSTOM), [custom, setCustom] = useState('');
  const [amount, setAmount] = useState(''), [paidOn, setPaidOn] = useState(today), [tax, setTax] = useState<'included' | 'extra'>('included');
  const [photo, setPhoto] = useState<Photo | null>(null), [bars, setBars] = useState<Bar[]>([]), [nothing, setNothing] = useState(false);
  const [frame, setFrame] = useState(0), [busy, setBusy] = useState(false), [note, setNote] = useState(''), [sent, setSent] = useState(false);
  const shot = useRef<ViewInstance>(null), pending = useRef(false);
  const chosen = items.find(price => itemKey(price) === item);
  const price = Number(amount.replace(/[$,\s]/g, ''));
  const priceOk = /^\d{1,5}(\.\d{1,2})?$/.test(amount.replace(/[$,\s]/g, '')) && price > 0 && price < 100000;
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(paidOn) && !Number.isNaN(Date.parse(paidOn));
  const itemOk = chosen || custom.trim().length > 0;
  const linkOk = isEvidenceUrl(link), covered = !!photo && (bars.length > 0 || nothing);
  // A listed business needs the receipt; a new one a covered photo or a price link (a picked photo must still be covered).
  const evidenceOk = service ? covered : photo ? covered : linkOk;
  const businessOk = !!service || (name.trim().length > 0 && place.trim().length > 0);
  const ready = evidenceOk && businessOk && priceOk && dateOk && itemOk && !busy;

  async function pick(camera: boolean) {
    play('selection'); setNote('');
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { setNote(tr('카메라를 쓸 수 있게 설정에서 허용해 주세요.')); play('warning'); return; }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? null : result.assets[0];
      if (!asset?.width || !asset.height) return;
      setPhoto({ uri: asset.uri, width: asset.width, height: asset.height }); setBars([]); setNothing(false);
    } catch { play('warning'); setNote(tr('사진을 열지 못했어요. 다시 골라 주세요.')); }
  }
  const cover = (event: GestureResponderEvent) => {
    if (!photo || !frame) return;
    play('selection'); setNothing(false);
    const height = frame * photo.height / photo.width;
    const x = Math.min(1 - BAR.w, Math.max(0, event.nativeEvent.locationX / frame - BAR.w / 2));
    const y = Math.min(1 - BAR.h, Math.max(0, event.nativeEvent.locationY / height - BAR.h / 2));
    setBars(value => [...value, { x, y }]);
  };
  async function send() {
    if (!ready || pending.current || (photo && !shot.current)) return;
    pending.current = true; setBusy(true); setNote(''); play('selection');
    try {
      const image = photo && shot.current ? await captureCovered(shot.current, photo) : null;
      const itemName = chosen ? chosen.itemKo ?? chosen.item : custom.trim();
      if (service && image) await sendServiceReceipt(supabase, me.id, { cityId, serviceId: service.id, sub, item: itemName,
        // shortcut: an item that is not on the list counts once per visit; ask for a unit if members send other kinds.
        unit: chosen?.unit ?? 'per_service', price, tax, paidOn }, image.base64);
      else if (!service) await sendServiceBusiness(supabase, me.id, { cityId, sub, name, place, item: itemName, price, tax, paidOn, evidenceUrl: link }, image?.base64 ?? null);
      else return;
      setSent(true); play('success'); onSent();
    } catch (failure) {
      play('warning');
      setNote(failure instanceof Error && failure.message === 'CAPTURE_UNAVAILABLE' ? tr('이 앱 버전에서는 사진을 가릴 수 없어요. 앱을 업데이트해 주세요.') : tr(serviceReceiptError(failure)));
    } finally { pending.current = false; setBusy(false); }
  }
  const close = () => { play('selection'); onClose(); };
  const chip = (id: string, label: string, selected: boolean, analyticsId: string, onPress: () => void) =>
    <SelectionChip key={id} selected={selected} baseColor={theme.backgroundElement} analyticsId={analyticsId} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={() => { play('selection'); onPress(); }} style={[styles.pill, { borderColor: selected ? theme.accent : theme.line }]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.accentInk : theme.text }}>{label}</ThemedText>
    </SelectionChip>;
  const field = (label: string, value: string, onChange: (value: string) => void, placeholder: string, keyboardType: 'default' | 'decimal-pad' | 'numbers-and-punctuation' | 'url', maxLength = 120) =>
    <TextInput accessibilityLabel={tr(label)} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.textSecondary} editable={!busy}
      keyboardType={keyboardType} autoCapitalize={keyboardType === 'url' ? 'none' : undefined} maxLength={keyboardType === 'default' || keyboardType === 'url' ? maxLength : 10} style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]} />;
  const shown = photo && frame ? frame * photo.height / photo.width : 0;

  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
    <SafeAreaView edges={['top', 'bottom']} style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable analyticsId="service.receipt.close" accessibilityRole="button" accessibilityLabel={tr('닫기')} onPress={close} style={[styles.circle, { backgroundColor: theme.backgroundElement }]}>
          <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} tintColor={theme.text} />
        </Pressable>
        <ThemedText accessibilityRole="header" numberOfLines={1} style={[Typography.menu, styles.flex]}>{service ? tr('낸 가격 알려 주기') : tr('여기 없는 비즈니스 알려 주기')}</ThemedText>
      </View>
      {sent ? <View style={styles.content}>
        <ThemedText type="smallBold" accessibilityLiveRegion="polite">{tr('보냈어요. 확인이 끝나면 알림으로 알려 드릴게요.')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{tr('확인 중인 값은 나에게만 보여요.')}</ThemedText>
        <RaisedActionButton analyticsId="service.receipt.close" label={tr('닫기')} onPress={close} />
      </View> : <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <ScrollView analyticsId="service.receipt.scroll" keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {service ? <ThemedText type="small" themeColor="textSecondary">{tr('{0} · 영수증과 맞으면 비교 창 값이 바뀌어요', service.name)}</ThemedText> : <>
            <ThemedText type="small" themeColor="textSecondary">{tr('확인이 끝나면 비교 창에 넣어요.')}</ThemedText>
            <ThemedText type="smallBold">{tr('비즈니스 이름')}</ThemedText>
            {field('비즈니스 이름', name, setName, tr('예: 한빛 헤어'), 'default')}
            <ThemedText type="smallBold">{tr('서비스 종류')}</ThemedText>
            <View style={styles.wrap}>{kinds.map(value => chip(value.id, language === 'en' ? value.en : value.ko, sub === value.id, 'service.business.sub', () => setSub(value.id)))}</View>
            <ThemedText type="smallBold">{tr('주소나 링크')}</ThemedText>
            {field('주소나 링크', place, setPlace, tr('예: 123 Robson St 또는 홈페이지 주소'), 'default', 300)}
          </>}
          <ThemedText type="smallBold">{tr('무엇을 받았어요?')}</ThemedText>
          {service && <View style={styles.wrap}>
            {items.map(value => chip(itemKey(value), tr('{0} · 지금 {1}', value.itemKo ?? value.item, priceLabel(value)) + (items.some(other => other !== value && (other.itemKo ?? other.item) === (value.itemKo ?? value.item)) ? ` (${unitLabel(value.unit, language)})` : ''),
              item === itemKey(value), 'service.receipt.item', () => setItem(itemKey(value))))}
            {chip(CUSTOM, tr('+ 목록에 없어요'), item === CUSTOM, 'service.receipt.item', () => setItem(CUSTOM))}
          </View>}
          {item === CUSTOM && field('받은 서비스', custom, setCustom, tr('예: 남성 컷'), 'default')}
          <View style={styles.row}>
            <View style={styles.flex}><ThemedText type="small" themeColor="textSecondary">{tr('낸 가격')}</ThemedText>{field('낸 가격', amount, setAmount, '$', 'decimal-pad')}</View>
            <View style={styles.flex}><ThemedText type="small" themeColor="textSecondary">{tr('받은 날')}</ThemedText>{field('받은 날', paidOn, setPaidOn, 'YYYY-MM-DD', 'numbers-and-punctuation')}</View>
          </View>
          <View style={styles.wrap}>
            {chip('included', tr('세금 포함'), tax === 'included', 'service.receipt.tax', () => setTax('included'))}
            {chip('extra', tr('세금 빼고'), tax === 'extra', 'service.receipt.tax', () => setTax('extra'))}
          </View>
          <ThemedText type="caption" themeColor="textSecondary">{tr('팁은 빼고 적어 주세요')}</ThemedText>
          <ThemedText type="smallBold">{service ? tr('영수증 사진') : tr('영수증이나 견적 사진')}</ThemedText>
          {Platform.OS === 'web' ? <ThemedText type="small" themeColor="textSecondary">{tr('영수증은 앱에서 보내 주세요.')}</ThemedText> : <>
            <View style={styles.wrap}>
              <RaisedActionButton compact tone="secondary" analyticsId="service.receipt.camera" label={tr('사진 찍기')} disabled={busy} onPress={() => void pick(true)} />
              <RaisedActionButton compact tone="secondary" analyticsId="service.receipt.album" label={tr('앨범에서 고르기')} disabled={busy} onPress={() => void pick(false)} />
            </View>
            {photo && <>
              <ThemedText type="small" themeColor="textSecondary">{tr('카드번호와 이름이 있는 곳을 눌러 검은 줄로 가려 주세요. 비즈니스 이름·날짜·금액만 보이면 돼요.')}</ThemedText>
              <View onLayout={event => setFrame(event.nativeEvent.layout.width)} style={styles.frame}>
                {frame > 0 && <Pressable analyticsId="service.receipt.cover" accessibilityRole="button" accessibilityLabel={tr('누른 곳을 검은 줄로 가리기')} disabled={busy} onPress={cover}>
                  <View ref={shot} collapsable={false} style={{ width: frame, height: shown }}>
                    <Image source={{ uri: photo.uri }} contentFit="fill" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
                    {bars.map((bar, index) => <View key={index} pointerEvents="none" style={[styles.bar, { left: bar.x * frame, top: bar.y * shown, width: BAR.w * frame, height: BAR.h * shown }]} />)}
                  </View>
                </Pressable>}
              </View>
              <View style={styles.wrap}>
                {bars.length > 0 && <RaisedActionButton compact tone="secondary" analyticsId="service.receipt.undo" label={tr('줄 하나 지우기')} disabled={busy}
                  onPress={() => { play('selection'); setBars(value => value.slice(0, -1)); }} />}
                {!bars.length && chip('nothing', tr('가릴 게 없어요'), nothing, 'service.receipt.none', () => setNothing(value => !value))}
              </View>
            </>}
          </>}
          {!service && <>
            <ThemedText type="smallBold">{tr('또는 가격이 나온 링크')}</ThemedText>
            {field('가격이 나온 링크', link, setLink, 'https://', 'url', 490)}
          </>}
          <ThemedText type="caption" themeColor="textSecondary">{service ? tr('영수증 사진은 다른 회원에게 보이지 않고, 확인 뒤 30일이 지나면 지워요. 비교 창에는 금액과 날짜만 올라가요.')
            : tr('사진과 링크는 다른 회원에게 보이지 않고, 사진은 확인 뒤 30일이 지나면 지워요. 비교 창에는 비즈니스 이름·주소, 금액과 날짜만 올라가요.')}</ThemedText>
          {note ? <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>{note}</ThemedText> : null}
          <RaisedActionButton analyticsId="service.receipt.send" label={tr('보내기')} busy={busy} disabled={!ready} onPress={() => void send()} />
        </ScrollView>
      </KeyboardAvoidingView>}
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 }, flex: { flex: 1, minWidth: 0, gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, row: { flexDirection: 'row', gap: 12 },
  pill: { ...ControlStyles.pill, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12 },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, lineHeight: 22 },
  frame: { width: '100%', borderRadius: 12, overflow: 'hidden' },
  bar: { position: 'absolute', backgroundColor: '#000' },
});
