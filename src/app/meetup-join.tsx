import { useLanguage } from '@/hooks/use-language';
import { GlingLoader } from '@/components/gling-loader';
import { Pressable, ScrollView } from '@/components/analytics-controls';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useFocusEffect, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { Alert, Animated, AppState, DeviceEventEmitter, Easing, Keyboard, KeyboardAvoidingView, Modal, Platform, RefreshControl, StyleSheet, TextInput, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { requestPushPrompt } from '@/lib/push-prompt';
import { SymbolView } from '@/components/symbol-view';
import { ClayCoinFill, ClayPillFill, useClay } from '@/components/clay';
import { Image } from 'expo-image';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChillingProfileCard } from '@/components/chilling-profile-card';
import { CityPicker } from '@/components/city-picker';
import { SelectionChip } from '@/components/selection-chip';
import { MeetupChips } from '@/components/chilling-host-profile';
import { MeetupFacts } from '@/components/post-detail';
import { MeetupInfoCells } from '@/components/meetup-info-cells';
import { Disclosure } from '@/components/disclosure';
import { DragSheet } from '@/components/drag-sheet';
import { InitialAvatar, ListCard, ListRow } from '@/components/list-card';
import { MeetupWaitlist } from '@/components/meetup-host-tools';
import { MeetupWhoSheet, useMeetupRoster } from '@/components/meetup-members';
import { MeetupLanguagePicker } from '@/components/meetup-language';
import { MEETUP_LANGUAGE_ENGLISH_NAMES, MEETUP_LANGUAGE_NAMES, loadMeetupLanguages, otherLanguage, parseLanguageExchange, sideOpen, type MeetupLanguage, type MeetupLanguages } from '@/lib/meetup-language';
import { StateCard } from '@/components/state-card';
import { RaisedActionButton } from '@/components/raised-action-button';
import { MeetupPolicyNotice } from '@/components/meetup-policy-notice';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ControlMotion, ControlStyles, Typography, controlPresentation } from '@/constants/design-system';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useContentVisibility } from '@/hooks/use-content-visibility';
import { chillingAvailability, recommendedAgeLabel } from '@/lib/chilling';
import { useAuth } from '@/lib/auth';
import { chillingProfilePreview, chillingProfileShown, getChillingError, getChillingErrorCode, loadChillingProfile, loadMeetupParticipation, requestChillingJoin, requestUnanswered, saveChillingProfile, type ChillingProfile, type MeetupParticipation } from '@/lib/chilling-data';
import { leaveMeetup, MEETUPS_CHANGED_EVENT, requestMeetupJoin } from '@/lib/community-data';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { loadPublicPost } from '@/lib/feed-data';
import { loadSharedLinkPost } from '@/lib/shared-link-preview';
import { SHARED_POST_RETURN_KEY } from '@/lib/sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MeetupJoinHandoff } from '@/components/meetup-join-handoff';
import { claimRememberedInvite, normalizeInviteCode, rememberInviteCode } from '@/lib/invites';
import { loadMeetupInviteCard } from '@/lib/meetup-invite';
import { loadMeetupFeePayments, meetupFeeAmount, meetupFeeDue } from '@/lib/meetup-host-tools';
import { CITIES } from '@/lib/mock';
import { supabase } from '@/lib/supabase';
import type { Post } from '@/lib/types';
import { useNewcomerStatus } from '@/components/newcomer';
import { newcomerLocked } from '@/lib/newcomer';

/** Each screen state settles in with a short rise. Reduced motion shows it straight away. */
function Rise({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => { if (!reduced) Animated.timing(progress, { toValue: 1, duration: ControlMotion.expandMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, [progress, reduced]);
  return <Animated.View style={[styles.stack, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>{children}</Animated.View>;
}

/** Where a request is: a vertical line of what's done, what's happening and what's next. */
function JoinSteps({ steps }: { steps: { label: string; state: 'done' | 'now' | 'next' }[] }) {
  const { tr } = useLanguage();
  const theme = useTheme();
  return <View style={styles.steps}>
    {steps.map((step, index) => <View key={step.label} accessible accessibilityLabel={`${step.label}, ${tr(step.state === 'done' ? '완료' : step.state === 'now' ? '진행 중' : '다음 단계')}`} style={styles.step}>
      <View style={styles.stepRail}>
        <View style={[styles.stepDot, step.state === 'done' ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: step.state === 'now' ? theme.accent : theme.line }]}>
          {step.state === 'done' && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} tintColor={theme.accentInk} />}
        </View>
        {index < steps.length - 1 && <View style={[styles.stepLine, { backgroundColor: step.state === 'done' ? theme.accent : theme.line }]} />}
      </View>
      <ThemedText themeColor={step.state === 'next' ? 'textSecondary' : undefined} style={[styles.support, styles.stepLabel, index < steps.length - 1 && styles.stepGap, step.state === 'now' && styles.stepNow]}>{step.label}</ThemedText>
    </View>)}
  </View>;
}

export default function MeetupJoinRoute() {

  const params = useLocalSearchParams<{ postId: string; code?: string }>(), postId = params.postId, code = normalizeInviteCode(params.code);
  const { me, isAuthed } = useAuth();
  // The sharer's code on a meetup link (owner 2026-11-13): kept for sign-up, and linked now when already signed in.
  useEffect(() => {
    void rememberInviteCode(AsyncStorage, code).then(saved => saved && isAuthed ? claimRememberedInvite(supabase, AsyncStorage) : null).catch(() => {});
  }, [code, isAuthed]);
  return <JoinForm key={`${postId}:${code}:${isAuthed ? me.id : 'guest'}`} postId={postId} code={code} />;
}
function JoinForm({ postId, code = null }: { postId: string; code?: string | null }) {
  const { fontScale, height } = useWindowDimensions();
  const [typing, setTyping] = useState(false);
  const { tr, t, language, locale: appLocale } = useLanguage();
  const theme = useTheme(), router = useRouter(), hidden = useContentVisibility(), clay = useClay();
  const copy = (ko: string, en: string) => language === 'en' ? en : ko;
  const { isAuthed, promptLogin, me } = useAuth();
  const { play } = useInteractionFeedback();
  const [post, setPost] = useState<Post | null>(null);
  const newcomer = useNewcomerStatus(isAuthed && post?.room?.newcomerOnly === true);
  const [profile, setProfile] = useState<ChillingProfile | null>(null);
  const [participation, setParticipation] = useState<MeetupParticipation | null>(null), [feePaid, setFeePaid] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const [languages, setLanguages] = useState<MeetupLanguages | null>(null), [speaks, setSpeaks] = useState<MeetupLanguage | null>(null);
  const [answer, setAnswer] = useState(''), [sending, setSending] = useState(false), [sent, setSent] = useState(false);
  // Without a meetup profile, this screen fills in the three required fields; photos and preferences can wait.
  const [draft, setDraft] = useState<{ name: string; cityId: string; intro: string } | null>(null), [cityOpen, setCityOpen] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const insets = useSafeAreaInsets(), reducedMotion = useReducedMotion();
  const [errorCode, setErrorCode] = useState<string | null>(null), [profileError, setProfileError] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false), [whoOpen, setWhoOpen] = useState(false), [rulesOpen, setRulesOpen] = useState(false);
  const editAfterSheet = useRef(false);
  // The answer field sits at the end of the form; once the keyboard has shrunk the form, it is scrolled back into view (QA I-meet-07).
  const scroll = useRef<ScrollViewInstance>(null), answerFocused = useRef(false);
  const showAnswer = () => requestAnimationFrame(() => requestAnimationFrame(() => { if (answerFocused.current) scroll.current?.scrollToEnd({ animated: !reducedMotion }); }));
  // The first time the form shows, the answer card is brought above the fixed bar instead of peeking out under it (QA I-meet-07).
  const revealed = useRef(false);
  // Where the scroll area and the meetup title sit, so the first scroll never stops in the middle of the title (QA apply-title-clipped).
  const frame = useRef({ viewport: 0, meetY: 0, titleY: 0, titleHeight: 0 });
  const revealAnswer = (_width?: number, contentHeight?: number) => {
    if (revealed.current || (view !== 'form' && view !== 'noprofile')) return;
    revealed.current = true;
    const { viewport, meetY, titleY, titleHeight } = frame.current, top = Spacing.one + meetY + titleY, end = (contentHeight ?? 0) - viewport;
    // Ending inside the title would hide its first line under the bar: start at the title instead, the answer card is still on screen.
    if (viewport > 0 && contentHeight && end > top && end < top + titleHeight) scroll.current?.scrollTo({ y: top, animated: false });
    else scroll.current?.scrollToEnd({ animated: false });
  };
  useEffect(() => {
    // iOS announces the keyboard before it rises; Android only once it is up.
    const [show, hide] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] as const : ['keyboardDidShow', 'keyboardDidHide'] as const;
    const shown = Keyboard.addListener(show, () => setTyping(true)), gone = Keyboard.addListener(hide, () => setTyping(false));
    // The form's own layout callback can run before the keyboard has finished shrinking it, so the field stayed under the fixed bar on iOS; once the keyboard has landed it is scrolled up again.
    const landed = Keyboard.addListener('keyboardDidShow', showAnswer);
    return () => { shown.remove(); gone.remove(); landed.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- showAnswer only reads refs and the reduced-motion flag
  }, []);
  // Invite meetups never list members; public ones show who's coming once the server switched them on.
  const invite = post?.room?.access === 'invite';
  const who = useMeetupRoster(postId, isAuthed && post?.room?.membersVisible === true && !invite);
  const [now, setNow] = useState(() => Date.now());
  // Who shared the link, from the same narrow card the web invitation reads; nothing shows without a valid code.
  const [inviter, setInviter] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    void loadMeetupInviteCard(supabase, postId, code).then(card => { if (live) setInviter(card?.inviter ?? null); }, () => {});
    return () => { live = false; };
  }, [postId, code]);
  const busy = useRef(false);
  const focusedScope = useRef<object | null>(null);
  // Invalidate retained native Alert actions during commit, before passive focus cleanup.
  useLayoutEffect(() => () => { focusedScope.current = null; }, [isAuthed, me.id, postId]);
  // 자리(등급) 문제는 멤버십 화면에서 바로 확인할 수 있게 안내한다.
  const membershipError = !!errorCode && !!t.actionErrors[errorCode as keyof typeof t.actionErrors]?.membership;
  useFocusEffect(useCallback(() => {
    let active = true;
    const scope = {};
    focusedScope.current = scope;
    busy.current = false; setSending(false);
    setNow(Date.now());
    setLoading(true); setError(''); setErrorCode(null); setProfileError(''); setPost(null); setProfile(null); setParticipation(null); setFeePaid(null); setLanguages(null); setSpeaks(null);
    // Logged out, loadPublicPost fails (it also reads comments); the guest read gives the first photo and the public meetup fields.
    const read = !isAuthed ? loadSharedLinkPost(supabase, postId).then(value => { if (active) setPost(value); }) : loadPublicPost(supabase, postId).then(async value => {
      if (!active) return;
      const [ownProfile, request, sides] = await Promise.all([
        // A profile failure (e.g. unavailable photos) only blocks submit; the meetup and request status still load.
        value?.room?.eventKind ? loadChillingProfile(supabase, 'application').catch(e => { if (active) setProfileError(getChillingError(e)); return null; }) : null,
        value?.room && value.author.id !== me.id ? loadMeetupParticipation(supabase, postId, me.id) : null,
        // Unreadable counts leave the choice open; the server still refuses a full side.
        parseLanguageExchange(value?.room) && value!.author.id !== me.id ? loadMeetupLanguages(supabase, postId).catch(() => null) : null,
      ]);
      // An unverified payment read shows the fee without a status rather than guessing.
      const payments = value?.room?.fee && request?.status === 'approved' ? await loadMeetupFeePayments(supabase, postId).catch(() => null) : null;
      if (active) { setPost(value); setProfile(ownProfile); setDraft(current => current ?? { name: (ownProfile?.displayName || me.nickname || '').slice(0, 30), cityId: ownProfile?.cityId || me.cityId || value?.cityId || '', intro: ownProfile?.intro ?? '' }); setParticipation(request); setFeePaid(payments && payments.some(row => row.user_id === me.id)); setSent(false); setLanguages(sides); setSpeaks(sides?.mine?.speaks ?? null); }
    });
    void read.catch(e => { if (active) { setError(getChillingError(e)); setErrorCode(getChillingErrorCode(e)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; if (focusedScope.current === scope) focusedScope.current = null; };
  // retry deliberately re-runs the focused screen's load after an explicit retry.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthed, me.id, postId, retry]));
  const back = () => router.canGoBack() ? router.back() : router.replace(Platform.OS === 'web' ? '/?tag=meetup' : '/(tabs)/meetups');
  const unavailable = !post?.room || hidden('post', post.id, post.author.id);
  const availability = errorCode === 'MEETUP_FULL' || errorCode === 'MEETUP_HOST_CAPACITY_LIMIT' ? 'full' : errorCode === 'MEETUP_EXPIRED' ? 'ended'
    : errorCode === 'MEETUP_CLOSED' ? 'closed' : chillingAvailability(post?.room ?? {}, now);
  const inactive = availability === 'ended' || availability === 'closed';
  // Host paused new requests: the meetup stays live, existing requests and members are unaffected.
  const paused = !inactive && (post?.room?.recruitingClosed === true || errorCode === 'MEETUP_RECRUITING_CLOSED');
  // Newcomer-only meetups: the server rejects others too; this only replaces the form with a note.
  const locked = !inactive && !paused && ((!!newcomer.status && newcomerLocked(post?.room, newcomer.status)) || errorCode === 'MEETUP_NEWCOMERS_ONLY');
  const own = post?.author.id === me.id;
  const modern = !!post?.room?.eventKind;
  const status = participation?.status;
  const result = status === 'pending' || status === 'approved' || (sent && !status);
  const reapplyAt = (status === 'rejected' || status === 'cancelled') && participation ? Date.parse(participation.responded_at ?? participation.created_at) + 86400000 : 0;
  const coolingDown = reapplyAt > now;
  const exchange = parseLanguageExchange(post?.room);
  const choice = exchange && speaks ? { speaks, learns: otherLanguage(exchange, speaks) } : null;
  const sideFull = !!choice && (!sideOpen(languages, choice.speaks) || errorCode === 'LANGUAGE_SIDE_FULL');
  useFocusEffect(useCallback(() => {
    const deadlines = [post?.room?.eventKind === 'once' ? Date.parse(post.room.endsAt ?? '') : NaN, reapplyAt];
    let timer: ReturnType<typeof setTimeout>;
    const updateTime = () => {
      clearTimeout(timer);
      const current = Date.now(); setNow(current);
      const next = Math.min(...deadlines.filter(time => time > current));
      if (Number.isFinite(next)) timer = setTimeout(updateTime, Math.min(next - current + 20, 2147483647));
    };
    updateTime();
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') updateTime(); });
    return () => { clearTimeout(timer); foreground.remove(); };
  }, [post?.room?.eventKind, post?.room?.endsAt, reapplyAt]));
  const profileRoute = () => router.push({ pathname: '/meetup-profile', params: { returnPostId: postId } });
  const cancelRequest = async (scope: object | null) => {
    if (!scope || focusedScope.current !== scope || busy.current || status !== 'pending') return;
    busy.current = true; setSending(true); setError('');
    try { await leaveMeetup(supabase, postId); if (focusedScope.current !== scope) return; play('success'); DeviceEventEmitter.emit(MEETUPS_CHANGED_EVENT); setSent(false); setRetry(v => v + 1); }
    catch (e) { if (focusedScope.current === scope) { play('warning'); setError(getChillingError(e)); } }
    finally { if (focusedScope.current === scope) { busy.current = false; setSending(false); } }
  };
  const confirmCancel = () => {
    const scope = focusedScope.current;
    if (!scope) return;
    play('selection');
    if (Platform.OS === 'web') { if (globalThis.confirm(tr('이 모임의 참여 신청을 취소할까요?'))) void cancelRequest(scope); }
    else Alert.alert(tr("참여 신청 취소"), tr("호스트가 더 이상 신청 프로필을 볼 수 없어요."), [{ text: tr("돌아가기"), style: 'cancel' }, { text: tr("신청 취소"), style: 'destructive', onPress: () => void cancelRequest(scope) }]);
  };
  const creating = modern && profile?.version !== 2;
  const nameReady = !!draft?.name.trim(), introReady = !!draft?.intro.trim(), draftReady = nameReady && introReady;
  const submit = async () => {
    const scope = focusedScope.current;
    if (!scope || !isAuthed || busy.current || unavailable || availability !== 'open' || paused || locked || coolingDown || own || !post || result || !answer.trim() || (creating && (!!profileError || !draftReady)) || (exchange && (!choice || sideFull))) return;
    busy.current = true; setSending(true); setError(''); setErrorCode(null);
    let submitted = false;
    try {
      if (modern) {
        let revision = profile?.revision ?? '';
        if (creating) {
          // A fresh read keeps whatever an older profile already holds; this screen only fills what it asks for.
          const current = await loadChillingProfile(supabase);
          await saveChillingProfile(supabase, { version: 2, displayName: draft!.name, cityId: draft!.cityId, intro: draft!.intro, interests: current?.interests ?? [], promptOne: current?.promptOne ?? '', promptTwo: current?.promptTwo ?? '',
            photoPaths: current?.photoPaths ?? [], publicPhotoPath: current?.publicPhotoPath ?? null, promptOneId: current?.promptOneId ?? 'meet', promptTwoId: current?.promptTwoId ?? 'join', shareWithMembers: current?.shareWithMembers === true,
            preferences: current?.preferences ?? { activities: [], availability: '', pace: 'any' } });
          const saved = await loadChillingProfile(supabase, 'application');
          if (focusedScope.current !== scope) return;
          setProfile(saved); setSavedOnly(true); revision = saved?.revision ?? '';
        }
        await requestChillingJoin(supabase, post.id, answer, true, revision, choice);
      } else await requestMeetupJoin(supabase, post.id, answer);
      if (focusedScope.current !== scope) return;
      submitted = true; setSavedOnly(false); setAnswer(''); setSent(true); play('meetupRequested'); DeviceEventEmitter.emit(MEETUPS_CHANGED_EVENT); requestPushPrompt('meetup_request');
      const next = await loadMeetupParticipation(supabase, post.id, me.id);
      if (focusedScope.current === scope) setParticipation(next);
    } catch (e) { if (focusedScope.current === scope) { play('warning'); setError(submitted ? "신청은 접수됐어요. 현재 상태를 다시 불러와 주세요." : getChillingError(e)); setErrorCode(submitted ? null : getChillingErrorCode(e)); if (!submitted && getChillingErrorCode(e) === 'CHILLING_PROFILE_CHANGED') setRetry(value => value + 1); } }
    finally { if (focusedScope.current === scope) { busy.current = false; setSending(false); } }
  };
  const view = loading ? 'loading' : error && !post ? 'failed' : unavailable ? 'unavailable' : !isAuthed ? 'guest' : own ? 'own' : inactive ? 'inactive' : result ? 'result'
    : paused ? 'paused' : locked ? 'locked' : availability === 'full' ? 'full' : coolingDown ? 'cooling' : modern && profile?.version !== 2 ? 'noprofile' : 'form';
  const writing = (view === 'form' || view === 'noprofile') && !sending && (!!answer.trim() || (view === 'noprofile' && !profileError && !!draft?.intro.trim()));
  usePreventRemove(writing, ({ repeat }) => {
    const answerOnly = !!answer.trim() && view === 'form';
    const heading = answerOnly ? tr('쓰던 답변이 사라져요') : tr('쓰던 내용이 사라져요'), message = answerOnly ? tr('나가면 지금 쓴 답변은 남지 않아요.') : tr('나가면 지금 쓴 내용은 남지 않아요.');
    if (Platform.OS === 'web') { if (globalThis.confirm(`${heading}\n${message}`)) repeat(); return; }
    Alert.alert(heading, message, [{ text: tr('계속 쓰기'), style: 'cancel' }, { text: tr('나가기'), style: 'destructive', onPress: repeat }]);
  });
  const browse = () => { play('selection'); router.replace(Platform.OS === 'web' ? '/?tag=meetup' : '/(tabs)/meetups'); };
  const reload = () => setRetry(value => value + 1);
  const browseButton = <RaisedActionButton analyticsId="app_meetup-join.pressable.3" tone="secondary" onPress={browse} label={tr('다른 모임 찾기')} />;
  const answered = !!answer.trim();
  // Plain functions, not components, so the one screen keeps one set of guards.
  // The web invite's shape (owner 2026-11-13): chips, title, host, then the four 언제·어디·인원·나이 cells, before and after login.
  const meetCard = () => {
    const room = post!.room!, host = post!.author.nickname;
    // With a fee the fourth cell shows it (and its due date over the fee note) instead of the age; those lines stay under the cells.
    const notes = room.fee ? [room.fee.dueOn ? room.fee.note : '', `${recommendedAgeLabel(room, appLocale)}${room.recommendedAgeMin != null ? ` · ${tr('나이가 달라도 신청할 수 있어요')}` : ''}`].filter(Boolean) : [];
    return <View style={styles.meet} onLayout={event => { frame.current.meetY = event.nativeEvent.layout.y; }}>
      <MeetupChips post={post!} hideOpen />
      <ThemedText accessibilityRole="header" style={Typography.sheetTitle} onLayout={event => { frame.current.titleY = event.nativeEvent.layout.y; frame.current.titleHeight = event.nativeEvent.layout.height; }}>{post!.title}</ThemedText>
      <View style={styles.host}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.hostAvatar, !clay && { backgroundColor: theme.backgroundSelected }]}>{clay && <ClayCoinFill />}<ThemedText type="smallBold">{[...host][0]}</ThemedText></View>
        <ThemedText type="smallBold" style={styles.flexShrink}>{host}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{tr('호스트')}</ThemedText>
      </View>
      <MeetupFacts post={post!} canEnterChat={status === 'approved' && (availability === 'open' || availability === 'full')} own={own} zone />
      <MeetupInfoCells body={post!.body} />
      {notes.map(note => <ThemedText key={note} style={Typography.supporting} themeColor="textSecondary">{note}</ThemedText>)}
      {!!who.roster?.length && <View style={styles.whoLine}>
        <View style={styles.coins} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {who.roster.slice(0, 3).map(person => <InitialAvatar key={person.userId} name={person.displayName || tr('모임 멤버')} />)}
        </View>
        <ThemedText style={[Typography.supporting, styles.flex]} numberOfLines={2}>{who.roster.length > 2
          ? tr('{0} 외 {1}명', who.roster.slice(0, 2).map(person => person.displayName || tr('모임 멤버')).join(', '), who.roster.length - 2)
          : who.roster.map(person => person.displayName || tr('모임 멤버')).join(', ')}</ThemedText>
        <Pressable analyticsId="meetup.join.who" accessibilityRole="button" onPress={() => { play('selection'); setWhoOpen(true); }} style={styles.button}>
          <ThemedText type="smallBold" themeColor="accent">{tr('누가 와요')}</ThemedText>
        </Pressable>
      </View>}
    </View>;
  };
  const question = () => <View style={[styles.card, styles.questionCard, { backgroundColor: theme.card, borderColor: theme.line }]}>
    <ThemedText style={Typography.label} themeColor="accent">{tr("{0}님이 궁금해요", post!.author.nickname)}</ThemedText>
    <ThemedText style={Typography.section}>{post!.room!.applicationQuestion || tr("함께하고 싶은 이유를 알려주세요")}</ThemedText>
    <TextInput value={answer} onChangeText={setAnswer} onFocus={() => { answerFocused.current = true; showAnswer(); }} onBlur={() => { answerFocused.current = false; }} accessibilityLabel={tr("신청 답변")} multiline maxLength={300} editable={!sending} placeholder={tr("나답게 편하게 답해주세요.")} placeholderTextColor={theme.textSecondary} style={[styles.input, { borderColor: theme.line, color: theme.text, backgroundColor: theme.background }]} />
    <ThemedText themeColor="textSecondary" style={[Typography.caption, styles.count, styles.tabular]}>{answer.length}/300</ThemedText>
  </View>;
  const languagePicker = () => exchange && <>
    <MeetupLanguagePicker exchange={exchange} state={languages} value={speaks} disabled={sending} onChange={value => { setSpeaks(value); if (errorCode === 'LANGUAGE_SIDE_FULL') { setError(''); setErrorCode(null); } }} />
    {sideFull && <StateCard layout="start" kind="blocked" title={copy(`${MEETUP_LANGUAGE_NAMES[choice!.speaks]} 쪽은 자리가 다 찼어요`, `${MEETUP_LANGUAGE_ENGLISH_NAMES[choice!.speaks]} spots are full`)} body={copy('이쪽 멤버가 빠지면 자리가 다시 열려요. 쓴 답변은 그대로 남아 있어요.', 'A seat opens again when someone on this side leaves. Your answer stays here.')}>
      <MeetupWaitlist postId={postId} language={choice} cta="secondary" />
    </StateCard>}
  </>;
  const INTRO_EXAMPLES = [tr("처음엔 조용하지만 금방 편해져요"), tr("먼저 말을 거는 편이에요"), tr("함께 활동하는 걸 좋아해요")];
  const draftCity = CITIES.find(city => city.id === draft?.cityId) ?? CITIES[0];
  const introCard = () => <View style={[styles.card, styles.questionCard, { backgroundColor: theme.card, borderColor: theme.line }]}>
    <ThemedText accessibilityRole="header" style={Typography.section}>{tr('호스트에게 보낼 내 소개')}</ThemedText>
    <View style={styles.pair}>
      <View style={[styles.pairItem, { flexBasis: 140 * fontScale }]}>
        <ThemedText style={Typography.label}>{tr("모임에서 쓸 이름")}</ThemedText>
        <TextInput value={draft?.name ?? ''} onChangeText={name => setDraft(current => current && { ...current, name })} accessibilityLabel={tr("모임에서 쓸 이름")} maxLength={30} editable={!sending} placeholder={tr("모임에서 불리고 싶은 이름")} placeholderTextColor={theme.textSecondary} style={[ControlStyles.field, styles.field, { borderColor: theme.line, color: theme.text, backgroundColor: theme.background }]} />
      </View>
      <View style={[styles.pairItem, { flexBasis: 140 * fontScale }]}>
        <ThemedText style={Typography.label}>{tr("활동 지역")}</ThemedText>
        <Pressable analyticsId="meetup.join.city" accessibilityRole="button" accessibilityLabel={`${tr("활동 지역")}, ${language === 'en' ? draftCity.englishName : draftCity.name}`} disabled={sending} onPress={() => { play('selection'); setCityOpen(true); }} style={({ pressed }) => [ControlStyles.field, styles.city, clay ? styles.clayCity : { borderColor: theme.line, backgroundColor: theme.background }, { opacity: pressed ? 0.7 : 1 }]}>
          {clay && <ClayPillFill kind="white" />}
          <ThemedText numberOfLines={1} style={styles.flex}>{language === 'en' ? draftCity.englishName : draftCity.name}</ThemedText>
          <SymbolView name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={14} tintColor={theme.textSecondary} />
        </Pressable>
      </View>
    </View>
    <ThemedText style={Typography.label}>{tr("한 줄 소개")}</ThemedText>
    <TextInput value={draft?.intro ?? ''} onChangeText={intro => setDraft(current => current && { ...current, intro })} accessibilityLabel={tr("한 줄 소개")} maxLength={160} editable={!sending} placeholder={tr('직접 쓰거나 아래에서 골라요')} placeholderTextColor={theme.textSecondary} style={[ControlStyles.field, styles.field, { borderColor: theme.line, color: theme.text, backgroundColor: theme.background }]} />
    <ScrollView analyticsId="meetup.join.intro-examples" horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.examples} style={styles.examplesRow}>
      {INTRO_EXAMPLES.map(example => <SelectionChip key={example} analyticsId="meetup.join.intro-example" label={example} selected={draft?.intro === example} disabled={sending} accessibilityState={{ selected: draft?.intro === example, disabled: sending }} onPress={() => { play('selection'); setDraft(current => current && { ...current, intro: current.intro === example ? '' : example }); }} />)}
    </ScrollView>
  </View>;
  // What sending agrees to stays above the button; the full table opens in a sheet so it never covers the answer field.
  const whoSeesLink = <Pressable analyticsId="meetup.join.policy" accessibilityRole="button" accessibilityLabel={copy('누가 무엇을 보나요', 'Who sees what')} onPress={() => { play('selection'); Keyboard.dismiss(); setRulesOpen(true); }} style={styles.rulesLink}>
    <ThemedText type="smallBold" themeColor="accent">{copy('누가 무엇을 보나요 ›', 'Who sees what ›')}</ThemedText>
  </Pressable>;
  const whoSees = (lead: string) => <>
    <ThemedText style={Typography.supporting} themeColor="textSecondary">{lead}</ThemedText>
    {whoSeesLink}
  </>;
  const whoSeesDetails = () => <>
      <View style={styles.who}>
        {([[tr('신청받는 호스트'), tr('모임 이름 · 사진 · 소개 · 신청 답변')], [tr('승인된 멤버'), profile?.shareWithMembers ? tr('모임 이름 · 한 줄 소개 · 관심사, 그리고 사진') : tr('모임 이름 · 한 줄 소개 · 관심사')], ...invite ? [] : [[tr('신청하려는 사람'), tr('승인된 뒤 이름 · 한 줄 소개 · 관심사')]], [tr('승인 전'), tr('호스트만 봐요')]] as [string, string][])
          .map(([viewer, what]) => <ThemedText key={viewer} style={Typography.supporting} themeColor="textSecondary"><ThemedText style={Typography.supporting}>{viewer}</ThemedText>{` ${what}`}</ThemedText>)}
        <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr("프로필을 고쳐도 이미 보낸 신청은 그대로예요.")}</ThemedText>
        {/* '승인 전 · 호스트만 봐요' is the row above, so this line only adds what happens after. */}
        <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('모임에서 나가거나 차단하면 그 뒤로는 안 보이지만, 이미 본 내용은 되돌릴 수 없어요.')}</ThemedText>
      </View>
      {/* Operator review is one more "who sees", so it sits in here and keeps the fixed bar short. */}
      <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('안전을 지키려고 자동 분석을 하고, 권한 있는 운영자가 검토해요.')}</ThemedText>
      <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('모임에서 일어난 일은 호스트와 멤버가 각자 책임져요. 문제가 생겨 신고해 주시면 글링이 기록을 확인하고 최대한 도울게요. 위급하면 911에 먼저 연락해 주세요.')}</ThemedText>
      <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('승인 전까지는 자리가 잡히지 않아요. 신청은 호스트가 답하기 전까지 이 화면에서 취소할 수 있어요. 취소하거나 거절되면 24시간 뒤에 다시 신청할 수 있어요.')}</ThemedText>
      <MeetupPolicyNotice mode="join" />
  </>;
  const sentRow = (detail?: string) => <ListRow analyticsId="app_meetup-join.pressable.11" title={tr('보낸 프로필과 답변')} detail={detail} onPress={() => router.push({ pathname: '/meetup-application', params: { requestId: participation!.id } })} />;
  const footerError = !!error && !!post && <>
    {errorCode !== 'MEETUP_FULL' && errorCode !== 'MEETUP_RECRUITING_CLOSED' && errorCode !== 'LANGUAGE_SIDE_FULL' && <ThemedText style={[Typography.supporting, styles.center]} accessibilityRole="alert" themeColor="danger">{tr(error)}</ThemedText>}
    {membershipError && <Pressable analyticsId="app_meetup-join.pressable.10" accessibilityRole="button" onPress={() => { play('selection'); router.push('/profile/membership'); }} style={styles.button}><ThemedText type="smallBold" style={[styles.support, styles.center]} themeColor="accent">{tr("멤버십과 모임 자리 보기 ›")}</ThemedText></Pressable>}
    <RaisedActionButton analyticsId="app_meetup-join.pressable.9" tone="secondary" onPress={() => { play('selection'); reload(); }} label={tr("다시 불러오기")} />
  </>;
  // 로그인 전 (시안 A): 모임 상세와 같은 머리와 아래 고정 막대. 회비·모집 멈춤·질문은 로그인 전에 읽을 수 없어 넣지 않는다.
  const login = () => {
    play('selection');
    // Web sign-in can finish on /auth/callback; bring it back to this meetup instead of home.
    if (Platform.OS === 'web') { try { window.sessionStorage.setItem(SHARED_POST_RETURN_KEY, `/meetup-join?postId=${postId}${code ? `&code=${code}` : ''}`); } catch {} }
    promptLogin('참여하려면 로그인해 주세요.');
  };
  const guestHead = () => {
    const host = post!.author.nickname;
    return <>
      {!!post!.imageUris?.[0] && <Image source={{ uri: post!.imageUris[0] }} style={styles.photo} contentFit="cover" transition={ControlMotion.settleMs} accessible accessibilityRole="image" accessibilityLabel={tr('{0} 사진', post!.title)} />}
      {meetCard()}
      {availability === 'open' && <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('로그인하면 {0}님이 남긴 질문에 답하고 신청을 보낼 수 있어요.', host)}</ThemedText>}
    </>;
  };
  const guestBar = () => {
    const room = post!.room!;
    const [title, detail] = availability === 'open' ? [room.capacity ? tr('{0}자리 남음', Math.max(0, room.capacity - room.memberCount)) : tr('{0}명 참여 중', room.memberCount), tr('승인 후 참여')]
      : availability === 'full' ? [tr('정원이 모두 찼어요'), tr('자리가 나면 순서대로 알려 드려요.')]
      : [availability === 'ended' ? tr('종료된 모임이에요') : tr('모집이 마감됐어요'), tr('새 참여 신청과 승인을 할 수 없어요.')];
    return <View style={[styles.guestBar, { backgroundColor: theme.card, borderColor: theme.line }]}>
      <View style={styles.guestMeta} accessibilityLiveRegion="polite">
        <ThemedText style={Typography.menu}>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{detail}</ThemedText>
      </View>
      {availability === 'open' ? <RaisedActionButton compact analyticsId="app_meetup-join.pressable.2" onPress={login} label={tr('로그인하고 신청하기')} />
        : availability === 'full' ? <RaisedActionButton analyticsId="app_meetup-join.pressable.2" onPress={login} label={tr('로그인하고 빈자리 알림 받기')} />
        : browseButton}
    </View>;
  };
  const askingProfile = view === 'noprofile' && !profileError;
  // The sent-profile and profile screens are app-only; on the web the result hands off to the app instead (MeetupJoinHandoff).
  const appRows = modern && !!participation && Platform.OS !== 'web';
  const sendHint = askingProfile && !introReady && !answered ? tr('한 줄 소개와 답변을 쓰면 보낼 수 있어요') : askingProfile && !introReady ? tr('한 줄 소개를 쓰면 보낼 수 있어요') : !answered ? tr('답변을 쓰면 보낼 수 있어요') : askingProfile && !nameReady ? tr('이름을 쓰면 보낼 수 있어요') : modern ? tr('답변은 호스트만 봐요.') : tr('호스트에게만 보내요');
  const pullable = view === 'result' || view === 'paused' || view === 'locked' || view === 'full' || view === 'cooling' || view === 'inactive';
  return <ThemedView style={styles.fill}><SafeAreaView style={styles.fill}>
    <View style={[styles.head, { backgroundColor: theme.background }]}>
      <Pressable analyticsId="app_meetup-join.pressable.1" onPress={() => { play('selection'); back(); }} accessibilityRole="button" accessibilityLabel={tr("뒤로가기")} style={({ pressed }) => [ControlStyles.icon, controlPresentation(theme, { tone: 'ghost', pressed }).container]}><SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={22} tintColor={theme.text} /></Pressable>
      <ThemedText accessibilityRole="header" style={[Typography.menu, styles.headTitle]}>{tr("참여 신청")}</ThemedText><View style={styles.headSide} />
    </View>
    <KeyboardAvoidingView style={styles.fill} behavior="padding">
      <ScrollView ref={scroll} onLayout={event => { frame.current.viewport = event.nativeEvent.layout.height; showAnswer(); }} onContentSizeChange={revealAnswer} analyticsId="app_meetup-join.scrollview.1" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, view === 'loading' && styles.loading]}
        refreshControl={pullable ? <RefreshControl refreshing={false} tintColor={theme.accent} onRefresh={() => { play('selection'); reload(); }} /> : undefined}>
        {view === 'loading' ? <GlingLoader color={theme.accent} accessibilityLabel={tr("신청 정보 불러오는 중")} />
            : view === 'failed' ? <StateCard kind="error" title={tr("신청 정보를 불러오지 못했어요")} body={tr(error)} actionLabel={tr("다시 불러오기")} onAction={reload} />
            : view === 'unavailable' ? <StateCard kind={error ? 'error' : 'blocked'} title={error ? tr('모임 정보를 불러오지 못했어요') : tr("이 모임을 볼 수 없어요")} body={tr(error || "삭제됐거나 지금 볼 수 없는 모임이에요.")} actionLabel={error ? tr('다시 불러오기') : undefined} onAction={error ? reload : undefined} />
              : <Rise key={view}>
                {!!inviter && (view === 'form' || view === 'noprofile') && <View style={[styles.invited, { backgroundColor: theme.backgroundSelected }]}>
                  <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={18} tintColor={theme.accent} />
                  <ThemedText type="smallBold" themeColor="accent" style={styles.flexShrink}>{tr('{0}님 초대 링크로 들어왔어요', inviter)}</ThemedText>
                </View>}
                {view === 'guest' && guestHead()}
                {view === 'own' && <>
                  {meetCard()}
                  <ThemedText style={styles.body}>{tr("내가 연 모임이에요. 채팅 탭에서 신청자를 볼 수 있어요.")}</ThemedText>
                </>}
                {view === 'inactive' && <>
                  <StateCard layout="start" kind="blocked" mark="minus" title={availability === 'ended' ? tr("종료된 모임이에요") : tr("모집이 마감됐어요")} body={`${status ? tr('내 신청 · {0}. ', tr({ pending: '승인 대기', approved: '이전에 승인됨', rejected: '거절됨', cancelled: requestUnanswered(participation) ? '호스트 답 없음' : '취소됨' }[status])) : ''}${tr('새 참여 신청과 승인을 할 수 없어요.')}${status === 'approved' ? tr('승인받았더라도 끝난 모임 대화방에는 들어갈 수 없어요.') : ''}`} />
                  {meetCard()}
                </>}
                {view === 'result' && <>
                  <StateCard layout="start" kind={status === 'approved' ? 'success' : 'pending'} mark={status === 'approved' ? 'check' : undefined} title={status === 'approved' ? tr("참여가 승인됐어요") : status === 'pending' ? tr("승인 대기 중이에요") : tr("신청을 접수했어요")}
                    body={tr(status === 'approved' ? '모임 대화에서 만날 장소 안내를 확인해 주세요.' : status === 'pending' ? availability === 'full' ? '내 신청은 대기 중이에요. 지금은 정원이 차서 호스트가 승인할 수 없어요. 신청만으로 자리가 잡히지는 않아요.' : '아직 참여가 확정되지 않았어요. 호스트가 승인하면 모임 대화에 들어갈 수 있어요.' : '현재 신청 상태를 다시 불러와 주세요.')}>
                    <JoinSteps steps={[{ label: tr('신청 보냄'), state: 'done' }, status === 'approved' ? { label: tr('호스트 승인'), state: 'done' } : { label: tr('호스트가 확인하는 중'), state: 'now' }, { label: tr('모임 대화 입장'), state: status === 'approved' ? 'now' : 'next' }]} />
                  </StateCard>
                  {/* Web only (null in the app): the next step sits right under the status, above 신청 취소. */}
                  <MeetupJoinHandoff postId={postId} host={post!.author.nickname} approved={status === 'approved'} />
                  {status === 'pending' && modern && !invite && <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr("승인되면 '누가 와요'에 내 이름, 한 줄 소개, 관심사가 나와요.")}</ThemedText>}
                  {meetCard()}
                  {status === 'approved' ? (!!post!.room!.fee || appRows) && <ListCard>
                    {!!post!.room!.fee && <ListRow title={tr('회비 {0}', meetupFeeAmount(post!.room!.fee.amount))} detail={[post!.room!.fee.note, post!.room!.fee.dueOn && tr('{0}까지', meetupFeeDue(post!.room!.fee.dueOn, appLocale)), feePaid == null ? '' : feePaid ? tr('냈어요') : tr('아직 안 냈어요')].filter(Boolean).join(' · ') || undefined} />}
                    {appRows && sentRow()}
                  </ListCard> : appRows && <ListCard>
                    {sentRow(tr('호스트가 보는 그대로예요'))}
                    {!profile?.photoPaths?.length && !profile?.interests?.length && <ListRow analyticsId="meetup.join.fill-profile" title={tr('프로필 더 채우기')} detail={tr('사진과 취향은 나중에 넣어도 돼요')} onPress={() => { play('selection'); router.push('/meetup-profile'); }} />}
                  </ListCard>}
                  {status === 'pending' && <Pressable analyticsId="app_meetup-join.pressable.12" accessibilityRole="button" disabled={sending} accessibilityState={{ disabled: sending, busy: sending }} onPress={confirmCancel} style={styles.button}><ThemedText style={[styles.support, styles.center]} themeColor="danger">{sending ? tr("취소 중…") : tr("신청 취소")}</ThemedText></Pressable>}
                  {!status && <RaisedActionButton analyticsId="app_meetup-join.pressable.9" tone="secondary" disabled={sending} onPress={() => { play('selection'); reload(); }} label={tr("다시 불러오기")} />}
                </>}
                {view === 'paused' && <>
                  <StateCard layout="start" kind="blocked" mark="minus" title={tr("지금은 새 신청을 받지 않아요")} body={tr("호스트가 모집을 다시 열면 신청할 수 있어요.")} />
                  {meetCard()}
                </>}
                {view === 'locked' && <>
                  <StateCard layout="start" kind="blocked" mark="minus" title={tr('새 멤버만 신청할 수 있는 모임이에요')} body={tr('가입한 지 얼마 안 된 분만 받는 모임이에요. 다른 모임을 둘러봐 주세요.')} />
                  {meetCard()}
                </>}
                {view === 'full' && <>
                  <StateCard layout="start" kind="blocked" mark="alert" title={tr("정원이 모두 찼어요")} body={tr("지금은 신청을 보낼 수 없어요. 대기 명단에 있으면 자리가 났을 때 순서대로 알려 드려요. 초대가 와도 참여 신청과 호스트 승인은 필요해요.")} />
                  {meetCard()}
                  {answered && <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('쓴 답변은 남아 있어요. 신청할 수 있게 되면 이어서 쓸 수 있어요.')}</ThemedText>}
                </>}
                {view === 'cooling' && <>
                  <StateCard layout="start" kind={status === 'rejected' ? 'blocked' : 'empty'} mark="minus" title={status === 'rejected' ? tr("이전 신청이 거절됐어요") : tr("이전 신청은 취소된 상태예요")} body={tr('{0}부터 이 화면에서 다시 신청할 수 있어요.', new Intl.DateTimeFormat(appLocale, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(reapplyAt)))} />
                  {meetCard()}
                </>}
                {view === 'noprofile' && <>
                  {meetCard()}
                  {profileError ? <StateCard layout="start" kind="error" title={tr('모임 프로필을 불러오지 못했어요')} body={tr(profileError)} /> : introCard()}
                  {languagePicker()}
                  {question()}
                </>}
                {view === 'form' && <>
                  {meetCard()}
                  {status && <StateCard layout="start" kind={status === 'rejected' ? 'blocked' : 'empty'} title={status === 'rejected' ? tr("이전 신청이 거절됐어요") : requestUnanswered(participation) ? tr("호스트 답이 없어 신청이 닫혔어요") : tr("이전 신청은 취소된 상태예요")} body={tr('현재 참여가 확정되지 않았어요. 답변과 공유 동의를 확인하고 다시 신청할 수 있어요.')} />}
                  {languagePicker()}
                  {modern && !!profile && <ListCard>
                    <ListRow analyticsId="app_meetup-join.pressable.13" title={profile.displayName || tr('모임 멤버')} detail={tr('호스트에게 보낼 모임 프로필')} leading={<InitialAvatar name={profile.displayName || tr('모임 멤버')} />} onPress={() => setSheetOpen(true)} />
                  </ListCard>}
                  {question()}
                  {/* The send button is fixed and the form is scrolled to it, so this sits beside the answer. */}
                  {savedOnly && <StateCard layout="start" kind="pending" title={tr('프로필은 저장했어요')} body={tr('신청은 아직 안 갔어요. 쓴 답변은 그대로 있으니 다시 보내 주세요.')} />}
                  {!modern && <>
                    <Disclosure analyticsId="meetup.join.policy" title={copy('신청·취소 안내', 'Application and cancellation details')}>
                      <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('승인 전까지는 자리가 잡히지 않아요. 신청은 호스트가 답하기 전까지 이 화면에서 취소할 수 있어요. 취소하거나 거절되면 24시간 뒤에 다시 신청할 수 있어요.')}</ThemedText>
                      <MeetupPolicyNotice mode="join" />
                    </Disclosure>
                    <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('안전을 지키려고 자동 분석을 하고, 권한 있는 운영자가 검토해요.')}</ThemedText>
                    <ThemedText style={Typography.supporting} themeColor="textSecondary">{tr('모임에서 일어난 일은 호스트와 멤버가 각자 책임져요. 문제가 생겨 신고해 주시면 글링이 기록을 확인하고 최대한 도울게요. 위급하면 911에 먼저 연락해 주세요.')}</ThemedText>
                  </>}
                </>}
              </Rise>}
        {!!error && !!post && (own || inactive || result) && <><ThemedText style={styles.body} accessibilityRole="alert" themeColor="danger">{tr(error)}</ThemedText>
          {membershipError && <Pressable analyticsId="app_meetup-join.pressable.10" accessibilityRole="button" onPress={() => { play('selection'); router.push('/profile/membership'); }} style={styles.button}><ThemedText type="smallBold" style={styles.support} themeColor="accent">{tr("멤버십과 모임 자리 보기 ›")}</ThemedText></Pressable>}
          <Pressable analyticsId="app_meetup-join.pressable.9" onPress={() => { play('selection'); reload(); }} accessibilityRole="button" style={styles.button}><ThemedText style={styles.body}>{tr("다시 불러오기")}</ThemedText></Pressable></>}
      </ScrollView>
      {view === 'guest' && guestBar()}
      {view !== 'guest' && view !== 'loading' && view !== 'failed' && view !== 'unavailable' && !(view === 'result' && Platform.OS === 'web') && <View style={[styles.footer, { backgroundColor: theme.background, borderColor: theme.line }]}>
        {view !== 'own' && view !== 'inactive' && view !== 'result' && footerError}
        {view === 'own' && <RaisedActionButton analyticsId="app_meetup-join.pressable.3" onPress={() => { play('selection'); router.push({ pathname: '/chat', params: { view: 'requests' } }); }} label={tr("참여 신청자 검토하기")} />}
        {view === 'result' && <RaisedActionButton analyticsId="app_meetup-join.pressable.3" onPress={() => { play('selection'); if (status === 'approved') router.replace({ pathname: '/chat', params: { view: 'group' } }); else router.replace({ pathname: '/(tabs)/meetups', params: { view: 'mine' } }); }} label={status === 'approved' ? tr("모임 대화 보기") : tr("내 모임에서 보기")} />}
        {(view === 'inactive' || view === 'paused' || view === 'locked' || view === 'cooling') && browseButton}
        {view === 'full' && <MeetupWaitlist postId={postId} language={choice} cta="primary" fallback={browseButton} />}
        {view === 'noprofile' && !!profileError && <RaisedActionButton analyticsId="app_meetup-join.pressable.5" onPress={() => { play('selection'); profileRoute(); }} label={tr("모임 프로필 열기")} />}
        {(view === 'form' || askingProfile) && <>
          {/* What 동의하고 agrees to sits right above the button that sends it (owner 2026-11-13); opened details scroll here so the button stays on screen.
            While the keyboard is up, or before there is an answer to send, only the 누가 무엇을 보나요 link stays: it can still be opened, and the answer field is not
            pushed under a three-line bar on first sight (QA I-meet-07). */}
          {modern && (typing || !answered) && whoSeesLink}
          {modern && !typing && answered && <ScrollView analyticsId="app_meetup-join.scrollview.1" style={{ maxHeight: height * 0.3 }} contentContainerStyle={styles.consent} keyboardShouldPersistTaps="handled">{whoSees(profile
            // An older profile keeps its interests, prompts and photos, and those reach the host too.
            ? invite ? tr('초대용 모임이라 모임 밖에서는 내가 있는지 안 보여요. 신청을 보내면 호스트가 내 모임 프로필과 답변을 봐요.')
              : tr('신청을 보내면 호스트가 내 모임 프로필과 답변을 봐요. 승인되고 나면 이 모임에 신청하려는 사람에게도 이름, 한 줄 소개, 관심사가 보여요. 사진과 답변은 안 보여요.')
            : invite ? tr('초대용 모임이라 모임 밖에서는 내가 있는지 안 보여요. 신청을 보내면 호스트가 내 이름, 지역, 소개, 답변을 봐요.')
              : tr('신청을 보내면 호스트가 내 이름, 지역, 소개, 답변을 봐요. 승인되고 나면 이 모임에 신청하려는 사람에게도 이름, 한 줄 소개, 관심사가 보여요. 사진과 답변은 안 보여요.'))}</ScrollView>}
          <ThemedText style={[Typography.supporting, styles.center]} themeColor="textSecondary" accessibilityLiveRegion="polite">{sendHint}</ThemedText>
          <RaisedActionButton analyticsId="app_meetup-join.pressable.8" onPress={() => { play('selection'); void submit(); }} disabled={sending || !answered || (askingProfile && !draftReady) || (!!exchange && (!choice || sideFull))} busy={sending} label={sending ? tr("보내는 중…") : sideFull ? copy('고른 언어 쪽은 자리가 다 찼어요', 'This language side is full') : exchange && !choice ? copy('할 줄 아는 말을 골라 주세요', 'Choose the language you speak') : status ? modern ? tr('동의하고 다시 신청하기') : tr("다시 신청하기") : modern ? tr('동의하고 신청 보내기') : tr("신청 답변 보내기")} />
        </>}
      </View>}
    </KeyboardAvoidingView>
    <Modal visible={cityOpen} animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => { play('selection'); setCityOpen(false); }}>
      <SafeAreaProvider style={[styles.fill, { backgroundColor: theme.background }]}>
        <View style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom }]}><CityPicker title={tr("활동 지역")} onClose={() => setCityOpen(false)} draft={{ city: draftCity, onSelect: city => { setDraft(current => current && { ...current, cityId: city.id }); setCityOpen(false); } }} /></View>
      </SafeAreaProvider>
    </Modal>
    {!!who.roster?.length && <MeetupWhoSheet people={who.roster} visible={whoOpen} onClose={() => setWhoOpen(false)} />}
    <DragSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title={tr('호스트에게 이렇게 보여요')}
      onDismissed={() => { if (editAfterSheet.current) { editAfterSheet.current = false; profileRoute(); } }}>
      {!!profile && <ScrollView analyticsId="app_meetup-join.scrollview.1" contentContainerStyle={styles.sheetBody}>
        <ChillingProfileCard profile={chillingProfileShown(chillingProfilePreview(profile, 'host'), tr)} />
        <RaisedActionButton analyticsId="app_meetup-join.pressable.6" tone="secondary" onPress={() => { play('selection'); editAfterSheet.current = true; setSheetOpen(false); }} label={tr("프로필 수정")} />
      </ScrollView>}
    </DragSheet>
    <DragSheet visible={rulesOpen} onClose={() => setRulesOpen(false)} title={copy('누가 무엇을 보나요', 'Who sees what')}>
      <ScrollView analyticsId="app_meetup-join.scrollview.1" contentContainerStyle={styles.sheetBody}>{whoSeesDetails()}</ScrollView>
    </DragSheet>
  </SafeAreaView></ThemedView>;
}
const styles = StyleSheet.create({
  fill: { flex: 1 }, flex: { flex: 1, minWidth: 0 }, stack: { gap: Spacing.three }, rulesLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  // The first load sits in the middle of the screen, like the other loading screens.
  loading: { flexGrow: 1, justifyContent: 'center' },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: Spacing.three, paddingTop: Spacing.one, paddingBottom: Spacing.four, gap: Spacing.three },
  head: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.two }, headSide: { width: 44 }, headTitle: { flex: 1, textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 24 }, support: { fontSize: 14, lineHeight: 20 }, center: { textAlign: 'center' }, tabular: { fontVariant: ['tabular-nums'] },
  button: { minHeight: 44, justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 16 },
  meet: { gap: Spacing.two },
  questionCard: { padding: Spacing.three, gap: Spacing.two },
  input: { minHeight: 104, borderWidth: 1, borderRadius: 12, padding: Spacing.three, fontSize: 16, textAlignVertical: 'top' }, count: { textAlign: 'right' },
  // Name and area sit side by side and stack on narrow screens or large text.
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }, pairItem: { flexGrow: 1, minWidth: 0, gap: Spacing.one },
  field: { borderWidth: 1, paddingHorizontal: Spacing.three, fontSize: 16 },
  city: { borderWidth: 1, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  clayCity: { overflow: 'visible', borderWidth: 0, backgroundColor: 'transparent' },
  examples: { gap: Spacing.one, paddingHorizontal: Spacing.three }, examplesRow: { marginHorizontal: -Spacing.three },
  who: { gap: Spacing.half }, consent: { gap: Spacing.one + Spacing.half },
  whoLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.two, marginTop: Spacing.one },
  coins: { flexDirection: 'row', gap: Spacing.half },
  steps: { marginTop: Spacing.two },
  step: { flexDirection: 'row', gap: Spacing.two + Spacing.half }, stepRail: { width: 22, alignItems: 'center' },
  stepDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' }, stepLine: { width: 2, flex: 1, minHeight: 14 },
  stepLabel: { flex: 1, paddingTop: 1 }, stepGap: { paddingBottom: Spacing.three }, stepNow: { fontWeight: '600' },
  footer: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', borderTopWidth: 1, paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.two, gap: Spacing.one + Spacing.half },
  sheetBody: { gap: Spacing.three, paddingBottom: Spacing.two },
  // 로그인 전 머리·막대: post-detail.tsx의 host·meetupBar 값과 같다.
  photo: { width: '100%', aspectRatio: 16 / 9, borderRadius: 16 },
  host: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  invited: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: 12 }, flexShrink: { flexShrink: 1 },
  hostAvatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  guestBar: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderTopWidth: 1 },
  guestMeta: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0 },
});
