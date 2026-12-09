import { useLanguage } from '@/hooks/use-language';
import { Image } from 'expo-image';
import { ControlMotion } from '@/constants/design-system';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { SymbolView } from '@/components/symbol-view';
import { ThemedText } from '@/components/themed-text';
import { Pressable } from '@/components/analytics-controls';
import { useTheme } from '@/hooks/use-theme';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import type { MerchantProfile } from '@/lib/merchant-profile';
import type { MerchantReviewKind, MerchantReviewPage } from '@/lib/merchant-reviews';
import { MerchantRatingBar } from '@/components/merchant-rating-bar';

type Props = { profile: MerchantProfile; ratings?: Partial<Record<MerchantReviewKind, Pick<MerchantReviewPage, 'rating_average' | 'review_count'> | null>>; onReviewPress?: (kind: MerchantReviewKind) => void;
  // noReviews: one 후기 line instead of the two rating rows while nothing is reviewed (business profile, mockup I-company-01 A).
  noReviews?: boolean };

export function MerchantProfileHeader({ profile, ratings, onReviewPress, noReviews = false }: Props) {
  const { tr } = useLanguage();
  const theme = useTheme(), { play } = useInteractionFeedback();
  const [linkError, setLinkError] = useState('');
  const [failedImage, setFailedImage] = useState<{ avatar?: string; banner?: string }>({});
  const banner = profile.bannerUri && failedImage.banner !== profile.bannerUri ? profile.bannerUri : null;
  return <View style={styles.profile}>
    <View style={styles.identity}>
      <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
        {profile.avatarUri && failedImage.avatar !== profile.avatarUri ? <Image source={{ uri: profile.avatarUri }} transition={ControlMotion.settleMs} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={tr("{0} 로고", (profile.name))}
          onError={() => setFailedImage(value => ({ ...value, avatar: profile.avatarUri! }))} />
          : <ThemedText type="title" style={{ color: theme.accentInk }} accessible={false}>{profile.name.slice(0, 1)}</ThemedText>}
      </View>
      <View style={styles.name}>
        <ThemedText type="subtitle" style={styles.businessName}>{profile.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{[profile.city_name, profile.industry].filter((value): value is string => !!value).map(value => tr(value)).join(' · ')}</ThemedText>
      </View>
      {onReviewPress && <View style={styles.ratings}>{(noReviews ? ['usage'] as const : ['usage', 'employment'] as const).map((kind, index) => {
        const rating = noReviews ? undefined : ratings?.[kind], average = rating?.rating_average ?? null, label = noReviews ? tr('후기') : tr(kind === 'usage' ? '상품·서비스 후기' : '직원 후기');
        const score = average == null ? null : (Math.round(average * 10) / 10).toFixed(1);
        const value = noReviews ? tr('아직 없어요') : rating === undefined ? '…' : rating === null ? tr('다시 확인해 주세요') : score == null ? tr('–/10 · 아직 없어요') : tr('{0}/10 · {1}개', score, rating.review_count);
        return <Pressable key={kind} analyticsId={`company.rating.${kind}`} accessibilityRole="button"
          accessibilityLabel={tr("{0} 보기, {1}", (label), (noReviews ? tr('아직 후기가 없어요') : rating === undefined ? tr('불러오는 중') : rating === null ? tr('점수를 다시 확인해 주세요') : score == null ? tr('아직 후기가 없어요') : tr('10점 만점에 평균 {0}점, 인증 후기 {1}개', score, rating.review_count)))}
          style={({ pressed }) => [styles.rating, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.line }, { opacity: pressed ? 0.82 : 1 }]}
          onPress={() => { play('selection'); onReviewPress(kind); }}>
          <ThemedText type="smallBold" style={styles.ratingLabel}>{label}</ThemedText>
          {!noReviews && <MerchantRatingBar score={average} reviewKind={kind} label={label} />}
          <ThemedText type="small" themeColor="textSecondary" style={styles.ratingValue}>{value}</ThemedText>
          <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={16} tintColor={theme.textSecondary} />
        </Pressable>;
      })}</View>}
    </View>
    {/* No banner, no box: an empty gling. strip still read as a missing picture (QA Q09 → H43-6). The editor asks for a banner on its own. */}
    {banner && <View style={[styles.banner, { backgroundColor: theme.card }]}>
      <Image source={{ uri: banner }} transition={ControlMotion.settleMs} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={tr("{0} 배너", (profile.name))}
        onError={() => setFailedImage(value => ({ ...value, banner }))} />
    </View>}
    {!!profile.services && <ThemedText>{profile.services}</ThemedText>}
    {!!profile.address && <ThemedText type="small" themeColor="textSecondary">{profile.address}</ThemedText>}
    {!!profile.links?.length && <View style={styles.links}>{profile.links.map(link => <Pressable key={link.url}
      analyticsId="company.source" accessibilityRole="link" accessibilityLabel={tr("{0} {1}, 외부 페이지 열기", (profile.name), (link.label))}
      style={[styles.link, { borderColor: theme.line }]} onPress={() => {
        play('selection'); setLinkError('');
        void Linking.openURL(link.url).catch(() => { setLinkError(link.url); play('warning'); });
      }}><ThemedText type="smallBold" themeColor="accent">{link.label} ↗</ThemedText></Pressable>)}</View>}
    {profile.links?.some(link => link.url === linkError) && <ThemedText type="small" accessibilityRole="alert">{tr("비즈니스 페이지를 열지 못했어요. 다시 눌러 주세요.")}</ThemedText>}
  </View>;
}

const styles = StyleSheet.create({
  profile: { gap: 22 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: { minHeight: 44, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderRadius: 12 },
  banner: { width: '100%', aspectRatio: 1.18, maxHeight: 360, borderRadius: 14, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  identity: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  // 이름(43pt)+분류 줄을 합친 높이에 맞춘 로고. 46pt는 큰 이름 옆에서 점처럼 보였다(QA dz-biz-logo).
  avatar: { width: 72, height: 72, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 160, gap: 9 },
  businessName: { fontSize: 34, lineHeight: 43, letterSpacing: -1.6, fontWeight: '600' },
  ratings: { width: '100%' },
  rating: { flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 10 },
  ratingLabel: { minWidth: 104 },
  ratingValue: { flex: 1 },
});
