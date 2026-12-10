import { useEffect } from 'react';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable, ScrollView } from '@/components/analytics-controls';
import { KeyboardScreen } from '@/components/keyboard-screen';
import { MerchantReviews } from '@/components/merchant-reviews';
import { PageHeader } from '@/components/page-header';
import { StateCard } from '@/components/state-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ControlStyles, controlPresentation } from '@/constants/design-system';
import { useCityPlacesRevision } from '@/hooks/use-city-places';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { getCityServices } from '@/lib/city-places';
import { pricesIn, priceLabel, serviceSub, unitLabel } from '@/lib/city-services';
import { mapAppUrl } from '@/lib/discovery';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { recordProductEvent } from '@/lib/product-analytics';
import { supabase } from '@/lib/supabase';

// 생활 서비스 비즈니스 프로필 (board 2026-12-09): prices by sub plus receipt-verified Gling reviews. Its business row is made on the first review.
export default function ServiceProfileRoute() {
  const { id, sub } = useLocalSearchParams<{ id: string; sub?: string }>();
  const cityId = typeof id === 'string' ? /^svc:([a-z0-9-]{1,64}):[a-z0-9-]{1,80}$/.exec(id)?.[1] : undefined;
  useCityPlacesRevision(cityId);
  const { tr, language } = useLanguage(), theme = useTheme(), { play } = useInteractionFeedback();
  const service = cityId ? getCityServices(cityId).find(row => row.id === id) : undefined;
  const site = service?.bookingUrl ?? service?.website;
  const maps = service?.lat != null && service.lng != null && cityId ? mapAppUrl({ cityId, latitude: service.lat, longitude: service.lng, place: service.address ? { name: service.name, address: service.address } : undefined }, 'google') : null;
  const parking = maps && cityId && service ? mapAppUrl({ cityId, latitude: service.lat!, longitude: service.lng! }, 'parking', Platform.OS === 'ios') : null;
  // The sub the member came from first, then the business's other subs.
  const subs = service ? [...service.subs].sort((a, b) => Number(b === sub) - Number(a === sub)) : [];
  // Per-business views and clicks for the admin 대상별 행동 table (20261209130000_service_business_reports.sql); members only, never blocks the tap.
  const { isAuthed } = useAuth(), isFocused = useIsFocused(), serviceId = service?.id;
  const track = (kind: 'business_view' | 'business_directions' | 'business_website') => {
    if (isAuthed && cityId && serviceId) void recordProductEvent(supabase, { kind, targetId: serviceId, cityId, platform: Platform.OS }).catch(() => {});
  };
  useEffect(() => {
    if (isFocused && isAuthed && cityId && serviceId) void recordProductEvent(supabase, { kind: 'business_view', targetId: serviceId, cityId, platform: Platform.OS }).catch(() => {});
  }, [isFocused, isAuthed, cityId, serviceId]);
  const link = (label: string, url: string, analyticsId: string, kind: 'business_directions' | 'business_website') => <Pressable key={label} analyticsId={analyticsId} accessibilityRole="link"
    style={({ pressed }) => [ControlStyles.pill, styles.link, controlPresentation(theme, { pressed }).container]}
    onPress={() => { play('selection'); void openBrowserAsync(url).then(() => track(kind), () => play('warning')); }}>
    <ThemedText type="smallBold">{label}</ThemedText></Pressable>;

  return <KeyboardScreen><ThemedView style={styles.page}><SafeAreaView style={styles.page} edges={['left', 'right', 'bottom']}>
    <PageHeader title={tr('비즈니스 프로필')} analyticsId="service.profile.back" fallback="/map" />
    <ScrollView analyticsId="service.profile" contentContainerStyle={styles.content}>
      {service && cityId ? <>
        <View style={styles.head}>
          <ThemedText type="subtitle">{service.name}</ThemedText>
          {!!(service.address ?? service.area) && <ThemedText type="small" themeColor="textSecondary">{service.address ?? service.area}</ThemedText>}
          {(site || maps) && <View style={styles.links}>
            {site && link(tr('웹사이트 ↗'), site, 'service.profile.website', 'business_website')}
            {maps && link('Google Maps ↗', maps, 'service.profile.maps', 'business_directions')}
            {parking && <Pressable analyticsId="discovery.parking" accessibilityRole="link" accessibilityLabel={tr('주변 주차장 찾기, 지도 앱 열기')}
              style={({ pressed }) => [ControlStyles.pill, styles.link, controlPresentation(theme, { pressed }).container]}
              onPress={() => { play('selection'); void Linking.openURL(parking).catch(() => play('warning')); }}>
              <ThemedText type="smallBold">{tr('주변 주차')} ↗</ThemedText></Pressable>}
          </View>}
        </View>
        {subs.map(subId => {
          const prices = pricesIn(service, subId).slice().sort((a, b) => a.price - b.price);
          const label = serviceSub(subId);
          return <View key={subId} style={[styles.section, { borderTopColor: theme.line }]}>
            <ThemedText type="smallBold">{label ? language === 'en' ? label.en : label.ko : subId}</ThemedText>
            {prices.length ? prices.map((price, index) => <View key={index} style={styles.priceRow}>
              <ThemedText type="small" style={styles.flex}>{language === 'en' ? price.item : price.itemKo ?? price.item}</ThemedText>
              <ThemedText type="smallBold">{`${priceLabel(price)} ${unitLabel(price.unit, language)}`}</ThemedText>
            </View>) : <ThemedText type="small" themeColor="textSecondary">{service.quoteOnly ? tr('가격은 문의해야 알 수 있어요') : tr('공개된 가격이 없어요')}</ThemedText>}
          </View>;
        })}
        <ThemedText type="caption" themeColor="textSecondary">{tr('가격은 비즈니스 공식 사이트에서 {0}에 확인한 참고용이에요.', service.checkedAt.slice(0, 10))}</ThemedText>
        <MerchantReviews postId={service.id} service={{ cityId, serviceId: service.id }} />
      </> : <StateCard title={tr('비즈니스를 찾지 못했어요')} body={tr('목록에서 빠졌거나 주소가 바뀌었어요.')} />}
    </ScrollView>
  </SafeAreaView></ThemedView></KeyboardScreen>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: 22, paddingBottom: 48, gap: 16 },
  head: { gap: 6 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 6 },
  link: { borderWidth: StyleSheet.hairlineWidth },
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 6 },
  priceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
});
