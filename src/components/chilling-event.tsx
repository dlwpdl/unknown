import { useLanguage } from '@/hooks/use-language';
import { Pressable } from '@/components/analytics-controls';
import { memo, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { ControlMotion } from '@/constants/design-system';
import { Alert, StyleSheet, View } from 'react-native';
import { ClayPillFill, useClay } from '@/components/clay';
import { ThemedText } from '@/components/themed-text';
import { ReportSheet } from '@/components/report-sheet';
import { MeetupManageSheet } from '@/components/meetup-manage-sheet';
import { TrustBadge } from '@/components/trust-badge';
import { PostShareSheet } from '@/components/post-share-sheet';
import { recordPostShare, setPostHidden } from '@/lib/community-data';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { chillingCountdown, chillingKind, chillingSchedule, recommendedAgeLabel, type ChillingKind, type ChillingSchedule, chillingTimezoneLabel } from '@/lib/chilling';
import { getPostImageSource } from '@/lib/feed-data';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { meetupFeeAmount, meetupFeeDue } from '@/lib/meetup-host-tools';
import { MeetupLabelBadges, useMeetupLabelPrefix } from '@/components/newcomer';
import { languagePairLabel, meetupCategoryOf, parseLanguageExchange } from '@/lib/meetup-language';
import { MeetupPartnerLine } from '@/components/meetup-partner-line';
import { TranslationControl } from '@/components/content-translation';
import { useContentTranslation } from '@/hooks/use-content-translation';
import { visibleTranslationSource } from '@/lib/translation-source';
import type { Post, RoomPreview } from '@/lib/types';

export function ChillingKindTabs({ value, onChange }: { value: ChillingKind; onChange: (kind: ChillingKind) => void }) {
  const { tr } = useLanguage();
  const theme = useTheme();
  const { play } = useInteractionFeedback();
  return <View accessibilityRole="tablist" accessibilityLabel={tr("모임 종류")} style={[styles.tabs, { backgroundColor: theme.backgroundElement }]}>
    {(['once', 'group'] as const).map(kind => <Pressable analyticsId="components_chilling-event.pressable.1" key={kind} accessibilityRole="tab" accessibilityState={{ selected: value === kind }} onPress={() => { play('selection'); onChange(kind); }} style={[styles.tab, value === kind && { backgroundColor: theme.background }]}><ThemedText type="smallBold">{kind === 'once' ? tr('칠링') : tr('정기모임')}</ThemedText></Pressable>)}
  </View>;
}

/** paid is the viewer's own mark; omit it for applicants and the public card. */
export function MeetupFeeLine({ fee, paid }: { fee: NonNullable<RoomPreview['fee']>; paid?: boolean | null }) {
  const { tr, locale: appLocale } = useLanguage();
  return <ThemedText type="small" style={styles.support} themeColor="textSecondary">{[tr('회비 {0}', meetupFeeAmount(fee.amount)), fee.note, fee.dueOn && tr('{0}까지', meetupFeeDue(fee.dueOn, appLocale)), paid == null ? '' : paid ? tr('냈어요') : tr('아직 안 냈어요')].filter(Boolean).join(' · ')}</ThemedText>;
}

export function ChillingEventSchedule({ room }: { room: ChillingSchedule & Pick<RoomPreview, 'fee'> }) {
  const { tr, locale: appLocale } = useLanguage();
  const once = chillingKind(room) === 'once', clay = useClay();
  return <View style={{ gap: 4 }}>
    {clay ? <View style={[styles.clayLabel, { alignSelf: 'flex-start' }]}><ClayPillFill kind="white" /><ThemedText type="smallBold" style={styles.support} themeColor="accent">{once ? tr('칠링') : tr('정기모임')}</ThemedText></View>
      : <ThemedText type="smallBold" style={styles.support} themeColor="accent">{once ? tr('칠링') : tr('정기모임')}</ThemedText>}
    <ThemedText style={styles.schedule}>{chillingSchedule(room, appLocale)}</ThemedText>
    <ThemedText type="small" style={styles.support} themeColor="textSecondary">{recommendedAgeLabel(room, appLocale)}{room.recommendedAgeMin != null ? ` · ${tr('나이가 달라도 신청할 수 있어요')}` : ''}</ThemedText>
    {once && room.timezone ? <ThemedText type="small" style={styles.support} themeColor="textSecondary">{tr("{0} 기준", chillingTimezoneLabel(room, appLocale))}</ThemedText> : null}
    {room.fee ? <MeetupFeeLine fee={room.fee} /> : null}
  </View>;
}

// language is app-side only: the server keeps category 'casual' and stores room.languageExchange (see meetupCategoryOf).
export const CHILLING_CATEGORY_LABELS = { casual: '가볍게', party: '파티', festival: '페스티벌', sports: '스포츠', hobby: '취미', travel: '여행', language: '언어교환' } as const;

export function SeatBar({ room, flush = false }: { room: Pick<RoomPreview, 'memberCount' | 'capacity'>; flush?: boolean }) {
  const theme = useTheme();
  if (!room.capacity) return null;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden
    style={[styles.seat, flush && styles.seatFlush, { backgroundColor: theme.backgroundElement }]}>
    <View style={[styles.seatFill, { width: `${Math.min(100, Math.round(((room.memberCount ?? 0) / room.capacity) * 100))}%`, backgroundColor: room.memberCount >= room.capacity ? theme.textSecondary : theme.navy }]} />
  </View>;
}

/** 이 모임 숨기기: the same hide as a post's ··· menu (내 화면에서만, 신고 없음), with 되돌리기 once the server saved it. */
export function useHideMeetup(postId: string) {
  const { tr, t } = useLanguage();
  const { me, isAuthed, promptLogin } = useAuth();
  const { play } = useInteractionFeedback();
  const hide = async (hidden = true) => {
    if (!isAuthed) return promptLogin(tr('글을 숨기려면 로그인이 필요해요'));
    try {
      await setPostHidden(supabase, me.id, postId, hidden);
      if (hidden) Alert.alert(tr('모임을 숨겼어요'), tr('이제 내 화면에 이 모임이 안 보여요.'), [
        { text: tr('되돌리기'), onPress: () => { play('selection'); void hide(false); } },
        { text: tr('확인'), onPress: () => play('selection') },
      ]);
    } catch { play('warning'); Alert.alert(tr(hidden ? '글을 숨기지 못했어요.' : '되돌리지 못했어요.'), t.detail.sendErrorBody); }
  };
  return hide;
}

/** ··· on someone else's meetup: hide it or report it (the report also reaches the host), never straight into a report. */
export function meetupMenuActions({ tr, onHide, onReport }: { tr: (key: string) => string; onHide: () => void; onReport: () => void }) {
  return [
    { key: 'hide', analyticsId: 'post.manage.hide', label: tr('이 모임 숨기기'), hint: tr('내 화면에서만 사라지고, 신고는 가지 않아요.'), onPress: onHide, icon: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' } as const },
    { key: 'report', analyticsId: 'components_post-card.pressable.5', label: tr('이 모임 신고하기'), danger: true, onPress: onReport, icon: { ios: 'flag', android: 'flag', web: 'flag' } as const },
  ];
}

export const ChillingEvent = memo(function ChillingEvent({ post, city, onOpen, onAuthor, requestStatus, translationVisible = true }: {
  post: Post; city: string; onOpen: () => void; onAuthor: () => void; requestStatus?: 'pending' | 'approved'; translationVisible?: boolean;
}) {
  const { tr, t, locale: appLocale } = useLanguage();
  const theme = useTheme(), clay = useClay();
  const { me, isAuthed, promptLogin } = useAuth();
  const { play } = useInteractionFeedback();
  const [report, setReport] = useState(false), [menu, setMenu] = useState(false);
  const hide = useHideMeetup(post.id);
  const [sharing, setSharing] = useState(false);
  const [failed, setFailed] = useState<string>();
  // Same source as the meetup's detail screen, so the card and the detail share one cached translation.
  const translationSource = useMemo(() => visibleTranslationSource('post', post.title, post.body, true), [post.title, post.body]);
  const translation = useContentTranslation('post', post.id, translationSource, translationVisible);
  const title = translation.display.title ?? post.title;
  const source = getPostImageSource(post, isAuthed ? me.id : 'guest');
  const photo = source && source.uri !== failed ? source : null;
  const group = chillingKind(post.room ?? {}) === 'group';
  const countdown = chillingCountdown(post.room ?? {}, undefined, appLocale);
  const room = post.room;
  const schedule = chillingSchedule(post.room ?? {}, appLocale);
  const category = meetupCategoryOf(room);
  const categoryLabel = category ? tr(CHILLING_CATEGORY_LABELS[category]) : null;
  const exchange = parseLanguageExchange(room);
  const seatsLeft = room?.capacity ? Math.max(0, room.capacity - room.memberCount) : null;
  const { labels, prefix } = useMeetupLabelPrefix(post);
  const requestLabel = requestStatus === 'pending' ? tr('승인 대기') : requestStatus === 'approved' ? tr('참여 승인') : '';
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }]}>
    <Pressable analyticsId="components_chilling-event.pressable.2" onPress={() => { play('selection'); onOpen(); }} accessibilityRole="button" accessibilityLabel={`${prefix}${title}, ${exchange ? `${languagePairLabel(exchange)}, ` : ''}${schedule}${room?.fee ? `, ${tr('회비 {0}', meetupFeeAmount(room.fee.amount))}` : ''}${room?.recruitingClosed ? `, ${tr('모집 마감')}` : ''}${requestLabel ? `, ${requestLabel}` : ''}`} style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>
      {/* No photo, no stand-in art: an empty poster read as a photo that failed to load (QA meetup-no-cover). */}
      {photo && <Image source={photo} transition={ControlMotion.settleMs} style={styles.photo} contentFit="cover" recyclingKey={post.id} onError={() => setFailed(photo.uri)} />}
      {photo && <MeetupLabelBadges labels={labels} />}
      <View style={styles.copy}>
      {!photo && <MeetupLabelBadges labels={labels} overlay={false} />}
      <View style={styles.meta}>
        {countdown && <View style={[styles.countdown, clay ? styles.clayLabel : { backgroundColor: theme.accent }]}>{clay && <ClayPillFill kind="on" />}<ThemedText type="smallBold" style={[styles.support, { color: theme.accentInk }]}>{countdown}</ThemedText></View>}
        {clay ? <View style={styles.clayLabel}><ClayPillFill kind="white" /><ThemedText type="smallBold" style={styles.support} themeColor="accent">{categoryLabel ? `${categoryLabel} · ` : ''}{group ? tr('정기모임') : tr('칠링')}</ThemedText></View>
          : <ThemedText type="smallBold" style={styles.support} themeColor="accent">{categoryLabel ? `${categoryLabel} · ` : ''}{group ? tr('정기모임') : tr('칠링')}</ThemedText>}
        {exchange && <View style={[styles.countdown, clay ? styles.clayLabel : { backgroundColor: theme.backgroundElement }]}>{clay && <ClayPillFill kind="white" />}<ThemedText type="smallBold" style={styles.support}>{languagePairLabel(exchange)}</ThemedText></View>}
        {!!requestLabel && <View style={[styles.countdown, clay ? styles.clayLabel : { backgroundColor: theme.backgroundSelected }]}>{clay && <ClayPillFill kind="white" />}<ThemedText type="smallBold" style={styles.support}>{requestLabel}</ThemedText></View>}
        {room?.recruitingClosed && <View style={[styles.countdown, clay ? styles.clayLabel : { backgroundColor: theme.backgroundElement }]}>{clay && <ClayPillFill kind="white" />}<ThemedText type="smallBold" style={styles.support} themeColor="textSecondary">{tr('모집 마감')}</ThemedText></View>}
      </View>
      <ThemedText accessibilityRole="header" style={styles.title}>{title}</ThemedText>
      <ThemedText style={styles.schedule}>{schedule}</ThemedText>
      <ThemedText type="small" style={styles.support} themeColor="textSecondary">{recommendedAgeLabel(post.room ?? {}, appLocale)}</ThemedText>
      {room?.fee ? <MeetupFeeLine fee={room.fee} /> : null}
      <View style={styles.footer}>
        <ThemedText type="small" style={styles.support} themeColor="textSecondary">{city}</ThemedText>
        <ThemedText type="small" style={styles.support} themeColor="textSecondary">{post.room?.capacity ? tr("{0} / {1}명", post.room.memberCount ?? 0, post.room.capacity) : t.feed.members(post.room?.memberCount ?? 0)}{seatsLeft !== null ? seatsLeft === 1 ? tr(" · 1자리 남음") : seatsLeft > 0 ? tr(" · {0}자리 남음", (seatsLeft)) : tr(" · 정원 마감") : ''}</ThemedText>
      </View>
      {/* 자리 현황은 숫자보다 막대가 먼저 읽힌다(정원이 있는 모임만). */}
      {room ? <SeatBar room={room} /> : null}
      </View>
    </Pressable>
    <View style={styles.partner}><TranslationControl translation={translation} /></View>
    {/* Outside the card's open button so screen readers reach the business link on its own. */}
    <MeetupPartnerLine partner={room?.partner} style={styles.partner} />
    <View style={[styles.footer, styles.cardActions, { borderTopColor: theme.line }]}>
      <Pressable analyticsId="components_chilling-event.pressable.3" onPress={() => { play('selection'); onAuthor(); }} accessibilityRole="button" accessibilityLabel={tr("{0} 프로필", (post.author.nickname))} style={styles.author}><TrustBadge verified={post.author.verified} trustLevel={post.author.trustLevel} /><ThemedText type="small" style={[styles.support, styles.flex]} themeColor="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tr("{0}님이 열었어요 ›", post.author.nickname)}</ThemedText></Pressable>
      <Pressable analyticsId="meetup.share.open" accessibilityRole="button" accessibilityLabel={post.author.id === me.id ? tr("내 모임에 초대하기") : tr("이 모임에 초대하기")} style={[styles.action, clay && styles.clayAction]}
        onPress={() => { play('selection'); if (isAuthed) setSharing(true); else promptLogin('모임을 공유하려면 로그인해주세요.'); }}>{clay && <ClayPillFill kind="white" />}<ThemedText style={styles.schedule} themeColor="accent">{tr("초대")}</ThemedText></Pressable>
      {post.author.id !== me.id && <Pressable analyticsId="components_chilling-event.pressable.4" accessibilityRole="button" accessibilityLabel={tr("모임 메뉴")} style={styles.action} onPress={() => { play('selection'); setMenu(true); }}><ThemedText style={{ color: theme.textSecondary }}>···</ThemedText></Pressable>}
    </View>
    {menu && <MeetupManageSheet visible title={tr('모임 메뉴')} onClose={() => setMenu(false)} actions={meetupMenuActions({ tr, onHide: () => void hide(),
      onReport: () => { if (isAuthed) setReport(true); else promptLogin('신고하려면 로그인해 주세요.'); } })} />}
    <ReportSheet visible={report} title={tr('이 모임 신고하기')} targetType="post" targetId={post.id} reportedUserId={post.business ? undefined : post.author.id} reportedBusinessId={post.business?.id} reportedNickname={post.business?.name ?? post.author.nickname} onClose={() => setReport(false)} />
    {sharing && <PostShareSheet post={post} visible={sharing} onClose={() => setSharing(false)} onShared={() => { void recordPostShare(supabase, post.id).catch(() => {}); }} />}
  </View>;
});

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: 12 },
  tab: { flex: 1, minHeight: 44, borderRadius: 9, padding: 4, alignItems: 'center', justifyContent: 'center' },
  card: { marginBottom: 24, borderWidth: 1, borderRadius: 20, overflow: 'hidden' }, photo: { width: '100%', height: 200 },
  copy: { padding: 16, gap: 8 }, cardActions: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 4 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  countdown: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  title: { fontSize: 20, fontWeight: '700', lineHeight: 28 },
  schedule: { fontSize: 16, lineHeight: 24 }, support: { fontSize: 14, lineHeight: 20 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  seat: { height: 6, borderRadius: 999, overflow: 'hidden', marginTop: 8 }, seatFlush: { marginTop: 0 }, seatFill: { height: '100%', borderRadius: 999 },
  partner: { paddingHorizontal: 16 },
  flex: { flex: 1, minWidth: 0 }, author: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }, clayLabel: { overflow: 'visible', paddingHorizontal: 13, paddingVertical: 2 }, clayAction: { overflow: 'visible', paddingHorizontal: 18 }, action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
