import { Image, type ImageProps } from 'expo-image';
import type { SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Image as NativeImage, PixelRatio, Platform, StyleSheet, View, type ImageSourcePropType, type ViewStyle } from 'react-native';

import { SymbolView } from '@/components/system-symbol';
import { pillSlices } from '@/constants/design-system';
import { Colors } from '@/constants/theme';
import { useDesign, useTheme } from '@/hooks/use-theme';

// Gling's own clay artwork (owner 2026-11-05 "우리가 지금 칩 처럼 만들어야함"): the same Three.js renders as the map chips,
// app-3d-ui-2026-11-05/build/slice_for_app.py. The dark theme has its own lighting: a purple floor glow and a rim, because a black shadow disappears on a dark screen (owner 2026-11-06).
const ICONS = {
  search: require('@/assets/images/ui-3d/search.png'), person: require('@/assets/images/ui-3d/person.png'),
  pencil: require('@/assets/images/ui-3d/pencil.png'), trophy: require('@/assets/images/ui-3d/trophy.png'),
  heart: require('@/assets/images/ui-3d/heart.png'), heart_on: require('@/assets/images/ui-3d/heart_on.png'),
  bubble: require('@/assets/images/ui-3d/bubble.png'), bookmark: require('@/assets/images/ui-3d/bookmark.png'),
  bookmark_on: require('@/assets/images/ui-3d/bookmark_on.png'), sliders: require('@/assets/images/ui-3d/sliders.png'),
  plus: require('@/assets/images/ui-3d/plus.png'), plus_ink: require('@/assets/images/ui-3d/plus_ink.png'),
  minus_ink: require('@/assets/images/ui-3d/minus_ink.png'), list: require('@/assets/images/ui-3d/list.png'),
  locate: require('@/assets/images/ui-3d/locate.png'), refresh: require('@/assets/images/ui-3d/refresh.png'),
  empty: require('@/assets/images/ui-3d/empty.png'), avatar: require('@/assets/images/ui-3d/avatar.png'),
  avatar_me: require('@/assets/images/ui-3d/avatar_me.png'),
  bell: require('@/assets/images/ui-3d/tab_bell_on.png'), meetups: require('@/assets/images/ui-3d/tab_meetups_on.png'),
  map: require('@/assets/images/ui-3d/tab_map_on.png'),
  chevron: require('@/assets/images/ui-3d/chevron.png'), share: require('@/assets/images/ui-3d/share.png'),
  more: require('@/assets/images/ui-3d/more.png'), home: require('@/assets/images/ui-3d/tab_home_on.png'),
  close: require('@/assets/images/ui-3d/close.png'), check: require('@/assets/images/ui-3d/check.png'), pin: require('@/assets/images/ui-3d/pin.png'), store: require('@/assets/images/ui-3d/store.png'), photo: require('@/assets/images/ui-3d/photo.png'), camera: require('@/assets/images/ui-3d/camera.png'), trash: require('@/assets/images/ui-3d/trash.png'), sparkle: require('@/assets/images/ui-3d/sparkle.png'), info: require('@/assets/images/ui-3d/info.png'), calendar: require('@/assets/images/ui-3d/calendar.png'), clock: require('@/assets/images/ui-3d/clock.png'), box: require('@/assets/images/ui-3d/box.png'), send: require('@/assets/images/ui-3d/send.png'), person_add: require('@/assets/images/ui-3d/person_add.png'), gear: require('@/assets/images/ui-3d/gear.png'), flag: require('@/assets/images/ui-3d/flag.png'), warn: require('@/assets/images/ui-3d/warn.png'), doc: require('@/assets/images/ui-3d/doc.png'), seal: require('@/assets/images/ui-3d/seal.png'), lock: require('@/assets/images/ui-3d/lock.png'), link: require('@/assets/images/ui-3d/link.png'), phone: require('@/assets/images/ui-3d/phone.png'), globe: require('@/assets/images/ui-3d/globe.png'), gift: require('@/assets/images/ui-3d/gift.png'), envelope: require('@/assets/images/ui-3d/envelope.png'), megaphone: require('@/assets/images/ui-3d/megaphone.png'), flame: require('@/assets/images/ui-3d/flame.png'), open: require('@/assets/images/ui-3d/open.png'),
  chevron_right: require('@/assets/images/ui-3d/chevron_right.png'), chevron_left: require('@/assets/images/ui-3d/chevron_left.png'), chevron_up: require('@/assets/images/ui-3d/chevron_up.png'), target: require('@/assets/images/ui-3d/target.png'),
  check_on: require('@/assets/images/ui-3d/check_on.png'),
  eye: require('@/assets/images/ui-3d/eye.png'), eye_off: require('@/assets/images/ui-3d/eye_off.png'), bookmark_off: require('@/assets/images/ui-3d/bookmark_off.png'),
  up: require('@/assets/images/ui-3d/up.png'), sun: require('@/assets/images/ui-3d/sun.png'), person_remove: require('@/assets/images/ui-3d/person_remove.png'),
  reply: require('@/assets/images/ui-3d/reply.png'), stop: require('@/assets/images/ui-3d/stop.png'), pause: require('@/assets/images/ui-3d/pause.png'),
  play: require('@/assets/images/ui-3d/play.png'), paperclip: require('@/assets/images/ui-3d/paperclip.png'), directions: require('@/assets/images/ui-3d/directions.png'),
  shield: require('@/assets/images/ui-3d/shield.png'), download: require('@/assets/images/ui-3d/download.png'), folder: require('@/assets/images/ui-3d/folder.png'),
  star: require('@/assets/images/ui-3d/star.png'), hand: require('@/assets/images/ui-3d/hand.png'), grid: require('@/assets/images/ui-3d/grid.png'),
  copy: require('@/assets/images/ui-3d/copy.png'), number: require('@/assets/images/ui-3d/number.png'), id_card: require('@/assets/images/ui-3d/id_card.png'), indent: require('@/assets/images/ui-3d/indent.png'),
  chip_all: require('@/assets/images/ui-3d/chip_all.png'), chip_life: require('@/assets/images/ui-3d/chip_life.png'),
  chip_dining: require('@/assets/images/ui-3d/chip_dining.png'), chip_business: require('@/assets/images/ui-3d/chip_business.png'),
  chip_festival: require('@/assets/images/ui-3d/chip_festival.png'), chip_housing: require('@/assets/images/ui-3d/chip_housing.png'),
  chip_settlement: require('@/assets/images/ui-3d/chip_settlement.png'), chip_meetup: require('@/assets/images/ui-3d/chip_meetup.png'),
  chip_places: require('@/assets/images/ui-3d/chip_places.png'),
} as const;

// A name missing here falls back to the light drawing.
const ICONS_DARK: Partial<Record<keyof typeof ICONS, number>> = {
  search: require('@/assets/images/ui-3d/search_d.png'), person: require('@/assets/images/ui-3d/person_d.png'), heart: require('@/assets/images/ui-3d/heart_d.png'), heart_on: require('@/assets/images/ui-3d/heart_on_d.png'), bubble: require('@/assets/images/ui-3d/bubble_d.png'), bookmark: require('@/assets/images/ui-3d/bookmark_d.png'), bookmark_on: require('@/assets/images/ui-3d/bookmark_on_d.png'), sliders: require('@/assets/images/ui-3d/sliders_d.png'), plus_ink: require('@/assets/images/ui-3d/plus_ink_d.png'), minus_ink: require('@/assets/images/ui-3d/minus_ink_d.png'), list: require('@/assets/images/ui-3d/list_d.png'), locate: require('@/assets/images/ui-3d/locate_d.png'), refresh: require('@/assets/images/ui-3d/refresh_d.png'), avatar: require('@/assets/images/ui-3d/avatar_d.png'), avatar_me: require('@/assets/images/ui-3d/avatar_me_d.png'), chevron: require('@/assets/images/ui-3d/chevron_d.png'), share: require('@/assets/images/ui-3d/share_d.png'), more: require('@/assets/images/ui-3d/more_d.png'),
  bell: require('@/assets/images/ui-3d/tab_bell_on_d.png'), meetups: require('@/assets/images/ui-3d/tab_meetups_on_d.png'), map: require('@/assets/images/ui-3d/tab_map_on_d.png'), home: require('@/assets/images/ui-3d/tab_home_on_d.png'),
  close: require('@/assets/images/ui-3d/close_d.png'), check: require('@/assets/images/ui-3d/check_d.png'), pin: require('@/assets/images/ui-3d/pin_d.png'), store: require('@/assets/images/ui-3d/store_d.png'), photo: require('@/assets/images/ui-3d/photo_d.png'), camera: require('@/assets/images/ui-3d/camera_d.png'), trash: require('@/assets/images/ui-3d/trash_d.png'), sparkle: require('@/assets/images/ui-3d/sparkle_d.png'), info: require('@/assets/images/ui-3d/info_d.png'), calendar: require('@/assets/images/ui-3d/calendar_d.png'), clock: require('@/assets/images/ui-3d/clock_d.png'), box: require('@/assets/images/ui-3d/box_d.png'), send: require('@/assets/images/ui-3d/send_d.png'), person_add: require('@/assets/images/ui-3d/person_add_d.png'), gear: require('@/assets/images/ui-3d/gear_d.png'), flag: require('@/assets/images/ui-3d/flag_d.png'), warn: require('@/assets/images/ui-3d/warn_d.png'), doc: require('@/assets/images/ui-3d/doc_d.png'), seal: require('@/assets/images/ui-3d/seal_d.png'), lock: require('@/assets/images/ui-3d/lock_d.png'), link: require('@/assets/images/ui-3d/link_d.png'), phone: require('@/assets/images/ui-3d/phone_d.png'), globe: require('@/assets/images/ui-3d/globe_d.png'), gift: require('@/assets/images/ui-3d/gift_d.png'), envelope: require('@/assets/images/ui-3d/envelope_d.png'), megaphone: require('@/assets/images/ui-3d/megaphone_d.png'), flame: require('@/assets/images/ui-3d/flame_d.png'), open: require('@/assets/images/ui-3d/open_d.png'), pencil: require('@/assets/images/ui-3d/pencil_d.png'), trophy: require('@/assets/images/ui-3d/trophy_d.png'), plus: require('@/assets/images/ui-3d/plus_d.png'), empty: require('@/assets/images/ui-3d/empty_d.png'),
  chevron_right: require('@/assets/images/ui-3d/chevron_right_d.png'), chevron_left: require('@/assets/images/ui-3d/chevron_left_d.png'), chevron_up: require('@/assets/images/ui-3d/chevron_up_d.png'), target: require('@/assets/images/ui-3d/target_d.png'),
  check_on: require('@/assets/images/ui-3d/check_on_d.png'),
  eye: require('@/assets/images/ui-3d/eye_d.png'), eye_off: require('@/assets/images/ui-3d/eye_off_d.png'), bookmark_off: require('@/assets/images/ui-3d/bookmark_off_d.png'),
  up: require('@/assets/images/ui-3d/up_d.png'), sun: require('@/assets/images/ui-3d/sun_d.png'), person_remove: require('@/assets/images/ui-3d/person_remove_d.png'),
  reply: require('@/assets/images/ui-3d/reply_d.png'), stop: require('@/assets/images/ui-3d/stop_d.png'), pause: require('@/assets/images/ui-3d/pause_d.png'),
  play: require('@/assets/images/ui-3d/play_d.png'), paperclip: require('@/assets/images/ui-3d/paperclip_d.png'), directions: require('@/assets/images/ui-3d/directions_d.png'),
  shield: require('@/assets/images/ui-3d/shield_d.png'), download: require('@/assets/images/ui-3d/download_d.png'), folder: require('@/assets/images/ui-3d/folder_d.png'),
  star: require('@/assets/images/ui-3d/star_d.png'), hand: require('@/assets/images/ui-3d/hand_d.png'), grid: require('@/assets/images/ui-3d/grid_d.png'),
  copy: require('@/assets/images/ui-3d/copy_d.png'), number: require('@/assets/images/ui-3d/number_d.png'), id_card: require('@/assets/images/ui-3d/id_card_d.png'), indent: require('@/assets/images/ui-3d/indent_d.png'),
};

// Three slices stretch the same on iOS and Android. end = end width ÷ art height; drop = the shadow hanging below the control.
// The middle starts where an end's image stops and the end's last columns repeat the middle, so the half-clear shadow rows meet at one pixel edge: an end overlapping the middle left a thin vertical line in the shadow on Android (QA D24-1).
const PILLS = {
  on: { l: require('@/assets/images/ui-3d/pill_on_l.png'), m: require('@/assets/images/ui-3d/pill_on_m.png'), r: require('@/assets/images/ui-3d/pill_on_r.png'), dark: { l: require('@/assets/images/ui-3d/pill_on_d_l.png'), m: require('@/assets/images/ui-3d/pill_on_d_m.png'), r: require('@/assets/images/ui-3d/pill_on_d_r.png') }, end: 0.7366, drop: '-5.7%' },
  white: { l: require('@/assets/images/ui-3d/pill_white_l.png'), m: require('@/assets/images/ui-3d/pill_white_m.png'), r: require('@/assets/images/ui-3d/pill_white_r.png'), dark: { l: require('@/assets/images/ui-3d/pill_white_d_l.png'), m: require('@/assets/images/ui-3d/pill_white_d_m.png'), r: require('@/assets/images/ui-3d/pill_white_d_r.png') }, end: 0.7446, drop: '-6.4%' },
  cta: { l: require('@/assets/images/ui-3d/pill_cta_l.png'), m: require('@/assets/images/ui-3d/pill_cta_m.png'), r: require('@/assets/images/ui-3d/pill_cta_r.png'), dark: { l: require('@/assets/images/ui-3d/pill_cta_d_l.png'), m: require('@/assets/images/ui-3d/pill_cta_d_m.png'), r: require('@/assets/images/ui-3d/pill_cta_d_r.png') }, end: 0.7202, drop: '-6.1%' },
  tray: { l: require('@/assets/images/ui-3d/pill_tray_l.png'), m: require('@/assets/images/ui-3d/pill_tray_m.png'), r: require('@/assets/images/ui-3d/pill_tray_r.png'), dark: { l: require('@/assets/images/ui-3d/pill_tray_d_l.png'), m: require('@/assets/images/ui-3d/pill_tray_d_m.png'), r: require('@/assets/images/ui-3d/pill_tray_d_r.png') }, end: 0.7312, drop: '-6%' },
  line: { l: require('@/assets/images/ui-3d/pill_line_l.png'), m: require('@/assets/images/ui-3d/pill_line_m.png'), r: require('@/assets/images/ui-3d/pill_line_r.png'), dark: { l: require('@/assets/images/ui-3d/pill_line_d_l.png'), m: require('@/assets/images/ui-3d/pill_line_d_m.png'), r: require('@/assets/images/ui-3d/pill_line_d_r.png') }, end: 0.6978, drop: '-12.4%' },
} as const;

// capInsets are in points of the @3x art and only iOS honours them, so Android keeps the flat box.
const DOME = require('@/assets/images/ui-3d/photo_dome.png'), DOME_DARK = require('@/assets/images/ui-3d/photo_dome_d.png');
const BOXES = {
  text: { art: require('@/assets/images/ui-3d/text.png'), dark: require('@/assets/images/ui-3d/text_d.png'), insets: { top: 20, left: 20, bottom: 23, right: 20 }, outset: 2.6 },
  tile: { art: require('@/assets/images/ui-3d/tile.png'), dark: require('@/assets/images/ui-3d/tile_d.png'), insets: { top: 18, left: 18, bottom: 18, right: 18 }, outset: 3 },
} as const;

export const CLAY_CONFETTI = {
  '#F9C76C': require('@/assets/images/ui-3d/confetti_y_d.png'), '#CBB9FF': require('@/assets/images/ui-3d/confetti_p_d.png'),
  '#F35CBB': require('@/assets/images/ui-3d/confetti_m_d.png'), '#83D9E7': require('@/assets/images/ui-3d/confetti_c_d.png'),
} as const;

// What pops when something is done (owner 2026-11-08 3D 축하): the same renders at 360px (png/, not the 144px s/), so a 120pt drawing stays sharp.
// The full-screen celebration is always dark (_d); the small ring follows the theme, so only seal and sparkle have both.
export const CLAY_CELEBRATION = {
  seal: require('@/assets/images/ui-3d/celebrate_seal.png'), seal_d: require('@/assets/images/ui-3d/celebrate_seal_d.png'),
  sparkle: require('@/assets/images/ui-3d/celebrate_sparkle.png'), sparkle_d: require('@/assets/images/ui-3d/celebrate_sparkle_d.png'),
  megaphone_d: require('@/assets/images/ui-3d/celebrate_megaphone_d.png'), trophy_d: require('@/assets/images/ui-3d/celebrate_trophy_d.png'),
  gift_d: require('@/assets/images/ui-3d/celebrate_gift_d.png'),
  // Light letters: the celebration screen is dark (owner 2026-11-08 "보라색에 검은글이라 잘안보이는데").
  wordmark_d: require('@/assets/brand/gling-3d-wordmark-dark.png'),
} as const;

export type ClayName = keyof typeof ICONS;
export type ClayPillKind = keyof typeof PILLS;
export type ClayBoxKind = keyof typeof BOXES;

// iOS only: Android's tab bar tints every icon, so it keeps the Material symbols. The bar itself and its selected glass are the system's, only the icons can be drawings.
const tab = (name: string, selected: number, plain: number) => ({ [name]: { default: plain, selected } });
export const CLAY_TABS = {
  ...tab('store', require('@/assets/images/ui-3d/tab_store.png'), require('@/assets/images/ui-3d/tab_store.png')),
  ...tab('home', require('@/assets/images/ui-3d/tab_home_on.png'), require('@/assets/images/ui-3d/tab_home.png')),
  ...tab('meetups', require('@/assets/images/ui-3d/tab_meetups_on.png'), require('@/assets/images/ui-3d/tab_meetups.png')),
  ...tab('map', require('@/assets/images/ui-3d/tab_map_on.png'), require('@/assets/images/ui-3d/tab_map.png')),
  ...tab('chat', require('@/assets/images/ui-3d/tab_chat_on.png'), require('@/assets/images/ui-3d/tab_chat.png')),
  ...tab('bell', require('@/assets/images/ui-3d/tab_bell_on.png'), require('@/assets/images/ui-3d/tab_bell.png')),
};
export const CLAY_TABS_DARK = {
  ...tab('store', require('@/assets/images/ui-3d/tab_store_d.png'), require('@/assets/images/ui-3d/tab_store_d.png')),
  ...tab('home', require('@/assets/images/ui-3d/tab_home_on_d.png'), require('@/assets/images/ui-3d/tab_home_d.png')),
  ...tab('meetups', require('@/assets/images/ui-3d/tab_meetups_on_d.png'), require('@/assets/images/ui-3d/tab_meetups_d.png')),
  ...tab('map', require('@/assets/images/ui-3d/tab_map_on_d.png'), require('@/assets/images/ui-3d/tab_map_d.png')),
  ...tab('chat', require('@/assets/images/ui-3d/tab_chat_on_d.png'), require('@/assets/images/ui-3d/tab_chat_d.png')),
  ...tab('bell', require('@/assets/images/ui-3d/tab_bell_on_d.png'), require('@/assets/images/ui-3d/tab_bell_d.png')),
};

export const useDark = () => useTheme() === Colors.dark;
export function useClay() {
  const design = useDesign(), theme = useTheme();
  return design === '3d' && theme !== Colors.admin && Platform.OS !== 'web';
}
export function useClayBox() {
  return useClay() && Platform.OS === 'ios';
}

/** A control icon: the clay drawing where it applies, otherwise the same flat symbol as before. The layout box stays `size`, so nothing around it moves. */
export function ClayIcon({ clay, claySize, name, size = 21, tintColor }: { clay: ClayName; claySize?: number; name?: SymbolViewProps['name']; size?: number; tintColor?: string }) {
  const pill = useClay(), dark = useDark();
  if (!pill) return name ? <SymbolView name={name} size={size} tintColor={tintColor} /> : null;
  const drawn = claySize ?? Math.round(size * 1.24), pull = (size - drawn) / 2;
  return <Image source={(dark && ICONS_DARK[clay]) || ICONS[clay]} style={{ width: drawn, height: drawn, margin: pull }} contentFit="contain" accessible={false} />;
}

/** Stretched behind a control's content. The caller clears the control's own background. */
export function ClayPillFill({ kind }: { kind: ClayPillKind }) {
  const { end, drop, dark, ...light } = PILLS[kind], { l, m, r } = useDark() ? dark : light;
  // The first frame uses ratios; once measured, every slice edge sits on a whole device pixel (pillSlices).
  const [box, setBox] = useState<{ width: number; height: number }>();
  const fit = box && pillSlices(box.width, box.height, end, PixelRatio.get());
  const endBox = fit ? { height: '100%' as const, width: fit.end } : { height: '100%' as const, aspectRatio: end };
  // Android fades a dimmed (disabled) control's children one by one, so the slices' overlap would show as two vertical lines; the layer fades them as one.
  return <View pointerEvents="none" renderToHardwareTextureAndroid style={[styles.pill, { bottom: drop as ViewStyle['bottom'] }]}
    onLayout={({ nativeEvent: { layout: { width, height } } }) => setBox(old => old?.width === width && old.height === height ? old : { width, height })}>
    <View style={[styles.slices, { width: fit ? fit.width : '100%' }]}>
      <View style={endBox} />
      <Image source={m} style={styles.middle} contentFit="fill" accessible={false} />
      <View style={endBox} />
      {/* Each end is cut at the centre line: on a 44pt round button the two would overlap and their flat tops poke past each other's curve. A % maxWidth does not work here: Yoga resolves it against the text width. */}
      <View style={[styles.half, { left: 0, width: fit ? fit.half : '50%' }]}><Image source={l} style={endBox} contentFit="fill" accessible={false} /></View>
      <View style={[styles.half, { left: fit ? fit.half : '50%', right: 0 }]}><Image source={r} style={[styles.rightEnd, endBox]} contentFit="fill" accessible={false} /></View>
    </View>
  </View>;
}

export function ClayBoxFill({ kind }: { kind: ClayBoxKind }) {
  const { art, dark, insets, outset } = BOXES[kind], source = useDark() ? dark : art;
  return <NativeImage pointerEvents="none" source={source as ImageSourcePropType} capInsets={insets} resizeMode="stretch" accessible={false}
    style={[StyleSheet.absoluteFill, { left: -outset, right: -outset, bottom: -outset, width: undefined, height: undefined }]} />;
}

/** The round coin behind a member's first letter when they have no photo. */
export function ClayCoinFill({ me = false }: { me?: boolean }) {
  const dark = useDark(), name = me ? 'avatar_me' : 'avatar';
  return <Image source={(dark && ICONS_DARK[name]) || ICONS[name]} style={styles.coin} contentFit="fill" accessible={false} />;
}

/** A member's photo, domed: cut to a full circle under a highlight that overhangs it by 20% on each side, so its parent must not clip. */
export function ClayPhoto({ uri, size, ...image }: { uri: string; size: number } & Omit<ImageProps, 'source' | 'style'>) {
  const pill = useClay(), dark = useDark();
  const photo = <Image accessible={!!image.accessibilityLabel} transition={120} contentFit="cover" accessibilityIgnoresInvertColors {...image} source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  if (!pill) return photo;
  return <View style={{ width: size, height: size }}>{photo}
    <Image source={dark ? DOME_DARK : DOME} style={{ position: 'absolute', top: -size * 0.2, left: -size * 0.2, width: size * 1.4, height: size * 1.4 }} contentFit="fill" accessible={false} />
  </View>;
}

/** Behind a control that used controlPresentation's colours: the same tone rules, as clay. Ghost controls have no surface. Pass `clay` to controlPresentation too so it clears its own. */
export function ClayControlFill({ tone = 'secondary', selected = false }: { tone?: 'primary' | 'secondary' | 'ghost'; selected?: boolean }) {
  if (!useClay() || tone === 'ghost') return null;
  return <ClayPillFill kind={tone === 'primary' ? 'cta' : selected ? 'on' : 'white'} />;
}

const styles = StyleSheet.create({
  // Sits 1pt low so the label rests on the top face rather than across the front edge (mockup v2, owner "이대로").
  pill: { position: 'absolute', top: 0, left: 0, right: 0, transform: [{ translateY: 1 }] },
  slices: { position: 'absolute', top: 0, bottom: 0, left: 0, flexDirection: 'row' },
  middle: { flex: 1, height: '100%' },
  half: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  rightEnd: { position: 'absolute', top: 0, bottom: 0, right: 0 },
  coin: { position: 'absolute', top: '-3%', left: '-3%', width: '106%', height: '106%' },
});
