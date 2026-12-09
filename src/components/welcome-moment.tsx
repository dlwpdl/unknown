import { useLanguage } from '@/hooks/use-language';
import { ThemeOverrideProvider } from '@/hooks/use-theme';
import { CLAY_CONFETTI, ClayBoxFill, ClayPillFill, useClay, useClayBox } from '@/components/clay';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import Reanimated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { Pressable } from '@/components/analytics-controls';
import { SymbolView } from '@/components/symbol-view';
import { ThemedText } from '@/components/themed-text';
import { chillingSchedule } from '@/lib/chilling';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { CITIES } from '@/lib/mock';
import { loadWelcomeMeetups, meetupLabels, MEETUP_LABEL_TEXT, type WelcomeMeetups } from '@/lib/newcomer';
import { supabase } from '@/lib/supabase';

const confetti = [
  [-144, -250, '#F9C76C', -32], [-68, -310, '#CBB9FF', 18], [48, -290, '#F35CBB', 43], [142, -232, '#83D9E7', -18],
  [-158, -92, '#F35CBB', 28], [152, -82, '#F9C76C', -38], [-138, 92, '#83D9E7', 45], [132, 116, '#CBB9FF', 16],
  [-98, 244, '#F9C76C', -20], [20, 280, '#F35CBB', 35], [112, 235, '#83D9E7', -42], [-10, -350, '#F9C76C', 12],
] as const;

export function WelcomeMoment(props: { nickname: string; cityId: string; onContinue: () => void }) {
  // Always dark whatever the app theme, so the dark clay drawings are used.
  return <ThemeOverrideProvider scheme="dark"><WelcomeMomentBody {...props} /></ThemeOverrideProvider>;
}

function WelcomeMomentBody({ nickname, cityId, onContinue }: { nickname: string; cityId: string; onContinue: () => void }) {
  const { tr, t, locale } = useLanguage();
  const router = useRouter();
  const clay = useClay(), clayBox = useClayBox();
  const city = tr(CITIES.find(item => item.id === cityId)?.name ?? cityId);
  // No meetups (or a failed load) keeps the original greeting-only screen.
  const [meetups, setMeetups] = useState<WelcomeMeetups | null>(null);
  useEffect(() => {
    let active = true;
    loadWelcomeMeetups(supabase).then(value => { if (active) setMeetups(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const list = meetups && meetups.mode !== 'none' ? meetups : null;
  const reducedMotion = useReducedMotion();
  const { play } = useInteractionFeedback();
  const [burst] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [rise] = useState(() => new Animated.Value(reducedMotion ? 0 : 24));

  useEffect(() => {
    if (reducedMotion) return;
    Animated.parallel([
      Animated.timing(burst, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(rise, { toValue: 0, speed: 13, bounciness: 7, useNativeDriver: true }),
    ]).start();
  }, [burst, reducedMotion, rise]);

  return <SafeAreaView style={styles.screen}>
    <Image source={require('@/assets/brand/gling-night-splash-light.png')} resizeMode="cover" style={styles.light} />
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, list && styles.contentTop]} showsVerticalScrollIndicator={false}>
      {!reducedMotion && confetti.map(([x, y, color, angle], index) => {
        const motion = [styles.confetti, clay && styles.confettiClay, list && styles.confettiTop, {
        ...(clay ? null : { backgroundColor: color }),
        opacity: burst.interpolate({ inputRange: [0, 0.2, 0.75, 1], outputRange: [0, 1, 0.75, 0] }),
        transform: [
          { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, x] }) },
          // With meetups below, the burst stays above the list.
          { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, list ? Math.min(y, 0) * 0.55 : y] }) },
          { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${angle}deg`] }) },
        ],
      }];
        return clay ? <Animated.Image key={index} pointerEvents="none" source={CLAY_CONFETTI[color]} style={motion} /> : <Animated.View key={index} pointerEvents="none" style={motion} />;
      })}
      <Animated.View style={{ alignItems: 'center', transform: [{ translateY: rise }] }}>
        <Animated.View style={{ transform: reducedMotion ? undefined : [{ scale: burst.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0.72, 1.08, 1] }) }] }}>
          <Image source={clay ? require('@/assets/brand/gling-3d-wordmark-dark.png') : require('@/assets/brand/gling-night-wordmark.png')} resizeMode="contain" style={[styles.mark, list && styles.markSmall]} />
        </Animated.View>
        <ThemedText accessibilityRole="header" style={styles.title}>{tr('{0}님, 반가워요!', nickname)}</ThemedText>
        <ThemedText style={styles.subtitle}>{tr("페스티벌도, 동네에서 가볍게 한잔도. 마음 맞는 사람을 여기서 만나요.")}</ThemedText>
      </Animated.View>
      {list && <Reanimated.View style={styles.meetups} entering={reducedMotion ? FadeIn.duration(150) : FadeInDown.duration(250)}>
        {list.mode === 'welcome' ? <View style={styles.sectionCopy}>
          <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{tr('처음 가도 괜찮은 이번 주 {0} 모임', city)}</ThemedText>
          <ThemedText style={styles.sectionNote}>{tr('호스트가 처음 오는 분도 반긴다고 한 모임이에요.')}</ThemedText>
        </View> : <ThemedText style={styles.sectionNote}>{tr('아직 처음 와도 되는 {0} 모임이 없어요. 이번 주 새로 열린 모임을 먼저 보여 드릴게요.', city)}</ThemedText>}
        {list.posts.map(post => {
          const room = post.room!;
          const labels = meetupLabels(post).map(label => tr(MEETUP_LABEL_TEXT[label]));
          const people = room.capacity ? tr('{0} / {1}명', room.memberCount, room.capacity) : t.feed.members(room.memberCount);
          const schedule = chillingSchedule(room, locale);
          return <Pressable key={post.id} analyticsId="onboarding.welcome.meetup" accessibilityRole="button"
            accessibilityLabel={[...labels, post.title, schedule, city, people].join(', ')}
            onPress={() => { play('selection'); onContinue(); router.push({ pathname: '/post/[id]', params: { id: post.id } }); }}
            style={({ pressed }) => [styles.row, clayBox && styles.rowClay, { opacity: pressed ? 0.82 : 1 }]}>
            {clayBox && <ClayBoxFill kind="tile" />}
            <View style={styles.rowCopy}>
              <ThemedText style={styles.rowTitle} numberOfLines={2}>{post.title}</ThemedText>
              <ThemedText style={styles.rowMeta}>{`${schedule} · ${city}`}</ThemedText>
              <ThemedText style={styles.rowMeta}>{[people, ...labels].join(' · ')}</ThemedText>
            </View>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} tintColor="#CBB9FF" />
          </Pressable>;
        })}
      </Reanimated.View>}
    </ScrollView>
    <Pressable analyticsId="onboarding.welcome.start" accessibilityRole="button" onPress={() => { play('selection'); onContinue(); }} style={({ pressed }) => [styles.button, clay && styles.buttonClay, { opacity: pressed ? 0.72 : 1, transform: [{ scale: pressed && !reducedMotion ? 0.97 : 1 }] }]}>
      {clay && <ClayPillFill kind="cta" />}
      <ThemedText type="smallBold" style={styles.buttonText}>{tr("글링 시작하기")}</ThemedText>
    </Pressable>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0B12', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 28 },
  // No width here: a percent width resolves against the screen's padded box and cuts the glow off 56pt short.
  light: { ...StyleSheet.absoluteFill },
  scroll: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  contentTop: { justifyContent: 'flex-start', paddingTop: 32 },
  confetti: { position: 'absolute', width: 11, height: 22, borderRadius: 3 },
  confettiClay: { width: 28, height: 28, borderRadius: 0 },
  confettiTop: { top: 120 },
  mark: { width: 250, height: 110, marginBottom: 20 },
  markSmall: { width: 180, height: 80, marginBottom: 12 },
  title: { color: '#F6F3F0', fontSize: 27, lineHeight: 36, fontWeight: '800', textAlign: 'center', letterSpacing: -1 },
  subtitle: { color: '#D2CBDB', fontSize: 15, lineHeight: 23, textAlign: 'center', marginTop: 12, maxWidth: 285 },
  meetups: { alignSelf: 'stretch', marginTop: 32, gap: 10 },
  sectionCopy: { gap: 4, marginBottom: 4 },
  sectionTitle: { color: '#F6F3F0', fontSize: 18, lineHeight: 26, fontWeight: '700' },
  sectionNote: { color: '#D2CBDB', fontSize: 14, lineHeight: 20 },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  rowClay: { backgroundColor: 'transparent', borderWidth: 0 },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: '#F6F3F0', fontSize: 16, lineHeight: 22, fontWeight: '700' },
  rowMeta: { color: '#D2CBDB', fontSize: 13, lineHeight: 19 },
  button: { marginTop: 12, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 28, backgroundColor: '#CBB9FF' },
  buttonClay: { minHeight: 52, backgroundColor: 'transparent', overflow: 'visible' },
  buttonText: { color: '#171123', fontSize: 16, fontWeight: '700' },
});
