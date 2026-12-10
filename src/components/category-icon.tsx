import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { Colors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ALIVE_BEZIER, aliveMotion, aliveSteps } from '@/lib/category-motion';
import { PLACE_SUBCATEGORIES } from '@/lib/discovery';

// Owner 2026-11-04 ⑪: Gling's own 3D artwork (category-icon-chips-2026-11-03/own3d/s, 144px, transparent).
const ART = {
  top25: require('@/assets/images/map-categories/top25.png'), delivery: require('@/assets/images/map-categories/delivery.png'),
  dining: require('@/assets/images/map-categories/dining.png'), cafe: require('@/assets/images/map-categories/cafe.png'),
  festival: require('@/assets/images/map-categories/festival.png'), nightlife: require('@/assets/images/map-categories/nightlife.png'),
  places: require('@/assets/images/map-categories/places.png'), housing: require('@/assets/images/map-categories/housing.png'),
  used: require('@/assets/images/map-categories/used.png'), events: require('@/assets/images/map-categories/events.png'),
  // Map row settings (owner picks 2026-11-04): 보여 줄 곳, 전체, 지금 영업 중, Visited (the gling logo tag).
  scope: require('@/assets/images/map-categories/scope.png'), all: require('@/assets/images/map-categories/all.png'), open: require('@/assets/images/map-categories/open.png'),
  visited: require('@/assets/images/map-categories/visited.png'), bubble: require('@/assets/images/map-categories/bubble.png'),
  // 생활 서비스 (1.8.1) reuses the feed's 생활 chip art.
  services: require('@/assets/images/ui-3d/chip_life.png'),
  // Sub-categories (subchip-icons-2026-11-04, owner: all 13 approved).
  lunch: require('@/assets/images/map-categories/lunch.png'), dinner: require('@/assets/images/map-categories/dinner.png'),
  late_night: require('@/assets/images/map-categories/late_night.png'), solo: require('@/assets/images/map-categories/solo.png'),
  date: require('@/assets/images/map-categories/date.png'), izakaya: require('@/assets/images/map-categories/izakaya.png'),
  pocha: require('@/assets/images/map-categories/pocha.png'), cocktail_bar: require('@/assets/images/map-categories/cocktail_bar.png'),
  wine_bar: require('@/assets/images/map-categories/wine_bar.png'), pub: require('@/assets/images/map-categories/pub.png'),
  dessert: require('@/assets/images/map-categories/dessert.png'), brunch: require('@/assets/images/map-categories/brunch.png'),
  work_friendly: require('@/assets/images/map-categories/work_friendly.png'),
  // Sub-categories added 2026-11-05 (subchip-icons-2026-11-05, owner 9cb7200d "세부칩에 들어갈 아이콘도 싹다 만들어").
  park: require('@/assets/images/map-categories/park.png'), beach: require('@/assets/images/map-categories/beach.png'),
  garden: require('@/assets/images/map-categories/garden.png'), viewpoint: require('@/assets/images/map-categories/viewpoint.png'),
  trail: require('@/assets/images/map-categories/trail.png'), museum: require('@/assets/images/map-categories/museum.png'),
  gallery: require('@/assets/images/map-categories/gallery.png'), library: require('@/assets/images/map-categories/library.png'),
  zoo_aquarium: require('@/assets/images/map-categories/zoo_aquarium.png'), historic: require('@/assets/images/map-categories/historic.png'),
  market: require('@/assets/images/map-categories/market.png'), theatre: require('@/assets/images/map-categories/theatre.png'),
  club: require('@/assets/images/map-categories/club.png'), bar: require('@/assets/images/map-categories/bar.png'),
  brewery: require('@/assets/images/map-categories/brewery.png'), live_music: require('@/assets/images/map-categories/live_music.png'),
  korean: require('@/assets/images/map-categories/korean.png'), japanese: require('@/assets/images/map-categories/japanese.png'),
  chinese: require('@/assets/images/map-categories/chinese.png'), vietnamese: require('@/assets/images/map-categories/vietnamese.png'),
  thai: require('@/assets/images/map-categories/thai.png'), indian: require('@/assets/images/map-categories/indian.png'),
  italian: require('@/assets/images/map-categories/italian.png'), mexican: require('@/assets/images/map-categories/mexican.png'),
  burger: require('@/assets/images/map-categories/burger.png'), pizza: require('@/assets/images/map-categories/pizza.png'),
  seafood: require('@/assets/images/map-categories/seafood.png'), vegan: require('@/assets/images/map-categories/vegan.png'),
  bakery: require('@/assets/images/map-categories/bakery.png'), bubble_tea: require('@/assets/images/map-categories/bubble_tea.png'),
  roastery: require('@/assets/images/map-categories/roastery.png'),
  // Sub-categories added 2026-11-11 (subchip-icons-2026-11-11, owner "8개 다 좋아요").
  breakfast: require('@/assets/images/map-categories/breakfast.png'), ice_cream: require('@/assets/images/map-categories/ice_cream.png'),
  matcha: require('@/assets/images/map-categories/matcha.png'), karaoke: require('@/assets/images/map-categories/karaoke.png'),
  speakeasy: require('@/assets/images/map-categories/speakeasy.png'), jazz: require('@/assets/images/map-categories/jazz.png'),
  sports_bar: require('@/assets/images/map-categories/sports_bar.png'), happy_hour: require('@/assets/images/map-categories/happy_hour.png'),
  // Leisure chips added 2026-11-11 (leisure-icons-2026-11-11, owner "4개 다 좋아요").
  cinema: require('@/assets/images/map-categories/cinema.png'), bowling: require('@/assets/images/map-categories/bowling.png'),
  arcade: require('@/assets/images/map-categories/arcade.png'), escape_room: require('@/assets/images/map-categories/escape_room.png'),
  // 페스티벌 kinds (festival-subchip-icons-2026-12-09, owner "3d 세부칩"), same renderer and size.
  ev_festival: require('@/assets/images/map-categories/ev_festival.png'), ev_music: require('@/assets/images/map-categories/ev_music.png'),
  ev_comedy: require('@/assets/images/map-categories/ev_comedy.png'), ev_theatre: require('@/assets/images/map-categories/ev_theatre.png'),
  ev_sports: require('@/assets/images/map-categories/ev_sports.png'), ev_film: require('@/assets/images/map-categories/ev_film.png'),
  ev_other: require('@/assets/images/map-categories/ev_other.png'),
  // 생활 서비스 kinds and subs (owner 2026-12-08 "음식점 하위칩들처럼 3d로"), same renderer and size.
  // The 12-09 service types and 이동·여행 (owner 2026-12-10 "없는 쓰리디아이콘이 많네").
  svc_airport_pickup: require('@/assets/images/map-categories/svc_airport_pickup.png'), svc_blinds: require('@/assets/images/map-categories/svc_blinds.png'),
  svc_body_care: require('@/assets/images/map-categories/svc_body_care.png'), svc_boxing: require('@/assets/images/map-categories/svc_boxing.png'),
  svc_car_rental: require('@/assets/images/map-categories/svc_car_rental.png'), svc_certificate: require('@/assets/images/map-categories/svc_certificate.png'),
  svc_custom_cake: require('@/assets/images/map-categories/svc_custom_cake.png'), svc_dol_party: require('@/assets/images/map-categories/svc_dol_party.png'),
  svc_errand: require('@/assets/images/map-categories/svc_errand.png'), svc_ev_charger: require('@/assets/images/map-categories/svc_ev_charger.png'),
  svc_eyewear: require('@/assets/images/map-categories/svc_eyewear.png'), svc_garage_door: require('@/assets/images/map-categories/svc_garage_door.png'),
  svc_gear_rental: require('@/assets/images/map-categories/svc_gear_rental.png'), svc_hanbok: require('@/assets/images/map-categories/svc_hanbok.png'),
  svc_laser_hair: require('@/assets/images/map-categories/svc_laser_hair.png'), svc_pet_sitting: require('@/assets/images/map-categories/svc_pet_sitting.png'),
  svc_piercing: require('@/assets/images/map-categories/svc_piercing.png'), svc_profile_photo: require('@/assets/images/map-categories/svc_profile_photo.png'),
  svc_settlement: require('@/assets/images/map-categories/svc_settlement.png'), svc_ski_snowboard: require('@/assets/images/map-categories/svc_ski_snowboard.png'),
  svc_test_prep: require('@/assets/images/map-categories/svc_test_prep.png'), svc_tour: require('@/assets/images/map-categories/svc_tour.png'),
  svc_travel: require('@/assets/images/map-categories/svc_travel.png'), svc_wallpaper: require('@/assets/images/map-categories/svc_wallpaper.png'),
  svc_ac_heatpump: require('@/assets/images/map-categories/svc_ac_heatpump.png'), svc_ac_indoor: require('@/assets/images/map-categories/svc_ac_indoor.png'),
  svc_alteration: require('@/assets/images/map-categories/svc_alteration.png'), svc_appliance: require('@/assets/images/map-categories/svc_appliance.png'),
  svc_art: require('@/assets/images/map-categories/svc_art.png'), svc_auto: require('@/assets/images/map-categories/svc_auto.png'),
  svc_auto_repair: require('@/assets/images/map-categories/svc_auto_repair.png'), svc_babysitter: require('@/assets/images/map-categories/svc_babysitter.png'),
  svc_barber: require('@/assets/images/map-categories/svc_barber.png'), svc_basement: require('@/assets/images/map-categories/svc_basement.png'),
  svc_beauty: require('@/assets/images/map-categories/svc_beauty.png'), svc_bike: require('@/assets/images/map-categories/svc_bike.png'),
  svc_boarding_daycare: require('@/assets/images/map-categories/svc_boarding_daycare.png'), svc_body_paint: require('@/assets/images/map-categories/svc_body_paint.png'),
  svc_boiler: require('@/assets/images/map-categories/svc_boiler.png'), svc_brake: require('@/assets/images/map-categories/svc_brake.png'),
  svc_brow_pmu: require('@/assets/images/map-categories/svc_brow_pmu.png'), svc_care: require('@/assets/images/map-categories/svc_care.png'),
  svc_carpentry: require('@/assets/images/map-categories/svc_carpentry.png'), svc_carpet: require('@/assets/images/map-categories/svc_carpet.png'),
  svc_catering: require('@/assets/images/map-categories/svc_catering.png'), svc_climbing: require('@/assets/images/map-categories/svc_climbing.png'),
  svc_color_perm: require('@/assets/images/map-categories/svc_color_perm.png'), svc_computer: require('@/assets/images/map-categories/svc_computer.png'),
  svc_dance: require('@/assets/images/map-categories/svc_dance.png'), svc_dashcam_remote: require('@/assets/images/map-categories/svc_dashcam_remote.png'),
  svc_detailing: require('@/assets/images/map-categories/svc_detailing.png'), svc_dishwasher: require('@/assets/images/map-categories/svc_dishwasher.png'),
  svc_dj_mc: require('@/assets/images/map-categories/svc_dj_mc.png'), svc_drain: require('@/assets/images/map-categories/svc_drain.png'),
  svc_driving: require('@/assets/images/map-categories/svc_driving.png'), svc_drywall: require('@/assets/images/map-categories/svc_drywall.png'),
  svc_duct: require('@/assets/images/map-categories/svc_duct.png'), svc_elder_care: require('@/assets/images/map-categories/svc_elder_care.png'),
  svc_electrical: require('@/assets/images/map-categories/svc_electrical.png'), svc_event_wedding: require('@/assets/images/map-categories/svc_event_wedding.png'),
  svc_fence_deck: require('@/assets/images/map-categories/svc_fence_deck.png'), svc_fitness: require('@/assets/images/map-categories/svc_fitness.png'),
  svc_fix: require('@/assets/images/map-categories/svc_fix.png'), svc_flooring: require('@/assets/images/map-categories/svc_flooring.png'),
  svc_flower: require('@/assets/images/map-categories/svc_flower.png'), svc_fridge: require('@/assets/images/map-categories/svc_fridge.png'),
  svc_furnace: require('@/assets/images/map-categories/svc_furnace.png'), svc_furniture_assembly: require('@/assets/images/map-categories/svc_furniture_assembly.png'),
  svc_glass: require('@/assets/images/map-categories/svc_glass.png'), svc_golf: require('@/assets/images/map-categories/svc_golf.png'),
  svc_grooming: require('@/assets/images/map-categories/svc_grooming.png'), svc_gutter: require('@/assets/images/map-categories/svc_gutter.png'),
  svc_gym_pt: require('@/assets/images/map-categories/svc_gym_pt.png'), svc_hair_women: require('@/assets/images/map-categories/svc_hair_women.png'),
  svc_handyman: require('@/assets/images/map-categories/svc_handyman.png'), svc_home_repair: require('@/assets/images/map-categories/svc_home_repair.png'),
  svc_house_clean: require('@/assets/images/map-categories/svc_house_clean.png'), svc_housekeeper: require('@/assets/images/map-categories/svc_housekeeper.png'),
  svc_id_photo: require('@/assets/images/map-categories/svc_id_photo.png'), svc_inspection: require('@/assets/images/map-categories/svc_inspection.png'),
  svc_instrument: require('@/assets/images/map-categories/svc_instrument.png'), svc_insulation: require('@/assets/images/map-categories/svc_insulation.png'),
  svc_junk: require('@/assets/images/map-categories/svc_junk.png'), svc_kitchen_bath: require('@/assets/images/map-categories/svc_kitchen_bath.png'),
  svc_landscaping: require('@/assets/images/map-categories/svc_landscaping.png'), svc_language: require('@/assets/images/map-categories/svc_language.png'),
  svc_lash: require('@/assets/images/map-categories/svc_lash.png'), svc_laundry: require('@/assets/images/map-categories/svc_laundry.png'),
  svc_lawn_mowing: require('@/assets/images/map-categories/svc_lawn_mowing.png'), svc_lessons: require('@/assets/images/map-categories/svc_lessons.png'),
  svc_life_etc: require('@/assets/images/map-categories/svc_life_etc.png'), svc_locksmith: require('@/assets/images/map-categories/svc_locksmith.png'),
  svc_makeup: require('@/assets/images/map-categories/svc_makeup.png'), svc_martial_arts: require('@/assets/images/map-categories/svc_martial_arts.png'),
  svc_massage_spa: require('@/assets/images/map-categories/svc_massage_spa.png'), svc_move_clean: require('@/assets/images/map-categories/svc_move_clean.png'),
  svc_moving_cleaning: require('@/assets/images/map-categories/svc_moving_cleaning.png'), svc_moving_local: require('@/assets/images/map-categories/svc_moving_local.png'),
  svc_moving_long: require('@/assets/images/map-categories/svc_moving_long.png'), svc_music: require('@/assets/images/map-categories/svc_music.png'),
  svc_nail: require('@/assets/images/map-categories/svc_nail.png'), svc_oil_change: require('@/assets/images/map-categories/svc_oil_change.png'),
  svc_oven: require('@/assets/images/map-categories/svc_oven.png'), svc_painting: require('@/assets/images/map-categories/svc_painting.png'),
  svc_party_deco: require('@/assets/images/map-categories/svc_party_deco.png'), svc_pedicure: require('@/assets/images/map-categories/svc_pedicure.png'),
  svc_pest: require('@/assets/images/map-categories/svc_pest.png'), svc_pet: require('@/assets/images/map-categories/svc_pet.png'),
  svc_phone_tablet: require('@/assets/images/map-categories/svc_phone_tablet.png'), svc_photo_studio: require('@/assets/images/map-categories/svc_photo_studio.png'),
  svc_plumbing: require('@/assets/images/map-categories/svc_plumbing.png'), svc_postpartum: require('@/assets/images/map-categories/svc_postpartum.png'),
  svc_pressure_wash: require('@/assets/images/map-categories/svc_pressure_wash.png'), svc_printing: require('@/assets/images/map-categories/svc_printing.png'),
  svc_renovation: require('@/assets/images/map-categories/svc_renovation.png'), svc_roofing: require('@/assets/images/map-categories/svc_roofing.png'),
  svc_scalp: require('@/assets/images/map-categories/svc_scalp.png'), svc_shipping: require('@/assets/images/map-categories/svc_shipping.png'),
  svc_shoe_bag: require('@/assets/images/map-categories/svc_shoe_bag.png'), svc_skincare: require('@/assets/images/map-categories/svc_skincare.png'),
  svc_snap: require('@/assets/images/map-categories/svc_snap.png'), svc_snow: require('@/assets/images/map-categories/svc_snow.png'),
  svc_sod: require('@/assets/images/map-categories/svc_sod.png'), svc_sprinkler: require('@/assets/images/map-categories/svc_sprinkler.png'),
  svc_storage: require('@/assets/images/map-categories/svc_storage.png'), svc_swim: require('@/assets/images/map-categories/svc_swim.png'),
  svc_tanning: require('@/assets/images/map-categories/svc_tanning.png'), svc_tile: require('@/assets/images/map-categories/svc_tile.png'),
  svc_tint_ppf: require('@/assets/images/map-categories/svc_tint_ppf.png'), svc_tire: require('@/assets/images/map-categories/svc_tire.png'),
  svc_towing: require('@/assets/images/map-categories/svc_towing.png'), svc_training: require('@/assets/images/map-categories/svc_training.png'),
  svc_tree: require('@/assets/images/map-categories/svc_tree.png'), svc_tutoring: require('@/assets/images/map-categories/svc_tutoring.png'),
  svc_tv_mount: require('@/assets/images/map-categories/svc_tv_mount.png'), svc_venue: require('@/assets/images/map-categories/svc_venue.png'),
  svc_walking: require('@/assets/images/map-categories/svc_walking.png'), svc_washer_dryer: require('@/assets/images/map-categories/svc_washer_dryer.png'),
  svc_watch: require('@/assets/images/map-categories/svc_watch.png'), svc_water_heater: require('@/assets/images/map-categories/svc_water_heater.png'),
  svc_waterproofing: require('@/assets/images/map-categories/svc_waterproofing.png'), svc_waxing: require('@/assets/images/map-categories/svc_waxing.png'),
  svc_wedding_photo: require('@/assets/images/map-categories/svc_wedding_photo.png'), svc_window_cleaning: require('@/assets/images/map-categories/svc_window_cleaning.png'),
  svc_window_door: require('@/assets/images/map-categories/svc_window_door.png'), svc_yard: require('@/assets/images/map-categories/svc_yard.png'),
  svc_yoga_pilates: require('@/assets/images/map-categories/svc_yoga_pilates.png'),
} as const;
const easing = Easing.bezier(...ALIVE_BEZIER);

// A thin halo keeps the artwork readable over the map seen through the chip (mockup ⑪): white on light chips, dark on dark ones.
// iOS draws `filter: drop-shadow` only behind a React Native feature flag, so it gets a layer shadow, which follows the transparent edge.
const halo = (light: boolean) => Platform.OS === 'ios'
  ? { shadowColor: light ? '#FFFFFF' : '#0B0B12', shadowOpacity: light ? 0.95 : 0.9, shadowRadius: 1.2, shadowOffset: { width: 0, height: 0 } }
  : { filter: light ? 'drop-shadow(0 0 1.2px rgba(255,255,255,0.95)) drop-shadow(0 0 0.6px rgba(255,255,255,0.95))' : 'drop-shadow(0 0 1.2px rgba(11,11,18,0.9))' };

/** A map category's 3D icon, hidden from screen readers (the chip carries the name). Each new `play` value runs its gesture once. */
export function CategoryIcon({ id, play, size = 24, cache = true }: { id: string; play: number; size?: number; cache?: boolean }) {
  const light = useTheme() === Colors.light, reduced = useReducedMotion();
  const x = useSharedValue(0), y = useSharedValue(0), rotate = useSharedValue(0), scaleX = useSharedValue(1), scaleY = useSharedValue(1);
  const played = useRef(0);
  const motion = aliveMotion(id, size, reduced), originX = motion?.originX ?? 0, originY = motion?.originY ?? 0;
  useEffect(() => {
    if (!play || play === played.current) return;
    played.current = play;
    const gesture = aliveMotion(id, size, reduced);
    if (!gesture) return;
    for (const [key, value] of [['x', x], ['y', y], ['rotate', rotate], ['scaleX', scaleX], ['scaleY', scaleY]] as const) {
      const track = gesture.tracks[key];
      if (track) value.set(withSequence(withTiming(track[0][1], { duration: 0 }), ...aliveSteps(track).map(([to, duration]) => withTiming(to, { duration, easing }))));
    }
  }, [play, id, size, reduced, x, y, rotate, scaleX, scaleY]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: originX + x.get() }, { translateY: originY + y.get() }, { rotate: `${rotate.get()}deg` },
    { scaleX: scaleX.get() }, { scaleY: scaleY.get() }, { translateX: -originX }, { translateY: -originY }] }));
  // A sub-category without its own picture yet borrows its map category's (owner 2026-11-05: its own is being drawn).
  const art = Object.hasOwn(ART, id) ? id : PLACE_SUBCATEGORIES.find(option => option.id === id)?.filter;
  if (!art || !Object.hasOwn(ART, art)) return null;
  const box = { width: size, height: size };
  // Owner 2026-11-12 (map lag ⑤): iOS draws the icon and its halo once and reuses that bitmap; the gesture only moves/scales it.
  // A parent that keeps the icon scaled up passes cache={false} so the bitmap is not stretched. Android's drop-shadow is already its own layer.
  return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    shouldRasterizeIOS={cache} style={[box, halo(light), moving]}>
    <Image source={ART[art as keyof typeof ART]} contentFit="contain" style={box} accessible={false} />
  </Animated.View>;
}

