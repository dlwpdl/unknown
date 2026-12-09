import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLanguage } from '@/hooks/use-language';
import { GlingLoader } from '@/components/gling-loader';
import { Pressable } from '@/components/analytics-controls';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SymbolView } from '@/components/symbol-view';
import { DeviceEventEmitter, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PostDetail } from '@/components/post-detail';
import { SharedPreviewContent } from '@/components/shared-link-card';
import { ClayPillFill, useClay } from '@/components/clay';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { loadPublicPost } from '@/lib/feed-data';
import { supabase } from '@/lib/supabase';
import { PUBLIC_SITE } from '@/lib/public-seo';
import { loadSharedLinkPreview, type SharedLinkPreview } from '@/lib/shared-link-preview';
import { claimRememberedInvite, rememberInviteCode } from '@/lib/invites';
import { SHARED_POST_RETURN_KEY, buildSharedPostUrl } from '@/lib/sharing';
import { clearSharedPostReturn, rememberSharedPostReturn } from '@/lib/shared-post-return';
import { forgetHandedOffPost, handedOffPost, POST_CHANGED_EVENT, type PostChange } from '@/lib/post-open';
import type { Post } from '@/lib/types';

const BRAND_CARD = `${PUBLIC_SITE}/share-covers/post.png`;
// Module-level so PostDetail's view-count and meetup effects keep stable dependencies.
const announce = (change: PostChange) => DeviceEventEmitter.emit(POST_CHANGED_EVENT, change);
const announceViews = (id: string, views: number) => announce({ id, views });
const announceRemoved = (id: string) => announce({ id, removed: true });
const announceChanged = (post: Post) => announce({ id: post.id, post });
export default function SharedPostRoute() {
  const { tr, language } = useLanguage();
  const { id, commentId, invite, edit, code } = useLocalSearchParams<{ id: string; commentId?: string; invite?: string; edit?: string; code?: string }>();
  const postId = typeof id === 'string' ? id : Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.pathname.match(/^\/(?:post|share)\/([0-9a-f-]+)\/?$/i)?.[1] ?? '' : '';
  const targetCommentId = typeof commentId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(commentId) ? commentId.toLowerCase() : undefined;
  const { isAuthed, me, isAuthLoading, promptLogin } = useAuth();
  const viewer = me.id;
  const owner = isAuthed ? viewer : 'guest';
  const requestKey = `${postId}:${owner}`;
  const router = useRouter();
  const focused = useIsFocused();
  const { play } = useInteractionFeedback();
  const theme = useTheme(), clay = useClay();
  // A list card hands over the post it showed, so the zoom lands on the post instead of a loader (owner 2026-11-02).
  const [result, setResult] = useState<{ id: string; post: Post | null; failed: boolean } | null>(() => {
    const post = isAuthed ? handedOffPost(viewer, postId) : undefined;
    return post ? { id: requestKey, post, failed: false } : null;
  });
  const handedKey = useRef(result?.id);
  useEffect(() => { forgetHandedOffPost(postId); }, [postId]);
  // A meetup link can carry the sharer's invite code (owner 2026-11-13): kept like an invite link, linked once signed up.
  useEffect(() => {
    void rememberInviteCode(AsyncStorage, typeof code === 'string' ? code : null)
      .then(saved => saved && isAuthed ? claimRememberedInvite(supabase, AsyncStorage) : null).catch(() => {});
  }, [code, isAuthed]);
  const [preview, setPreview] = useState<{ key: string; value: SharedLinkPreview | null; failed: boolean } | null>(null);
  const [savingReturn, setSavingReturn] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  const loginScope = useRef({ active: false, key: requestKey, path: '', viewer });
  const loginWrite = useRef(false);
  const current = result?.id === requestKey ? result : null;
  const returnPath = `/post?id=${postId}${invite === '1' || (preview?.key === requestKey && preview.value?.kind === 'meetup') || current?.post?.room ? '&invite=1' : ''}`;
  const loading = isAuthed && Boolean(postId) && !current;
  // 스와이프·안드로이드 뒤로가기로 닫혀도 X와 같은 진동을 한 번만 낸다. 버튼으로 닫을 때는 이미 울렸으니 건너뛴다 (owner 2026-11-02).
  const closedInApp = useRef(false);
  const leave = () => { closedInApp.current = true; if (router.canGoBack()) router.back(); else router.replace('/'); };
  const goBack = () => { play('selection'); leave(); };
  const playOnLeave = useRef(play);
  useEffect(() => { playOnLeave.current = play; }, [play]);
  useEffect(() => () => { if (!closedInApp.current) playOnLeave.current('selection'); }, []);

  useLayoutEffect(() => {
    const scope = { active: focused && !isAuthLoading, key: requestKey, path: returnPath, viewer };
    loginScope.current = scope;
    return () => { scope.active = false; };
  }, [focused, requestKey, returnPath, viewer, isAuthLoading]);

  async function beginLogin() {
    const scope = loginScope.current;
    if (!scope.active || scope.key !== requestKey || scope.path !== returnPath || scope.viewer !== viewer || loginWrite.current || isAuthLoading) return;
    play('selection'); setReturnError(null);
    if (Platform.OS === 'web') {
      try { window.sessionStorage.setItem(SHARED_POST_RETURN_KEY, returnPath); } catch {}
      promptLogin('공유받은 내용을 확인해요.');
      return;
    }
    loginWrite.current = true; setSavingReturn(true);
    try {
      await rememberSharedPostReturn(AsyncStorage, returnPath);
      if (scope.active) promptLogin('공유받은 내용을 확인해요.');
    } catch {
      if (scope.active) setReturnError(requestKey);
    } finally { loginWrite.current = false; setSavingReturn(false); }
  }

  useEffect(() => {
    if (Platform.OS === 'web' || !focused || !isAuthed || isAuthLoading || !current?.post) return;
    // Google can finish in place; its original destination has already been reached.
    void clearSharedPostReturn(AsyncStorage, returnPath).catch(() => {});
  }, [focused, isAuthed, isAuthLoading, current?.post, returnPath]);

  useEffect(() => {
    // Like the old home sheet, a handed-over post is not reloaded; the detail loads its own comments and counts.
    if (!postId || !isAuthed || handedKey.current === requestKey) return;
    let active = true;
    void loadPublicPost(supabase, postId)
      .then((post) => { if (active) setResult({ id: requestKey, post, failed: false }); })
      .catch(() => { if (active) setResult({ id: requestKey, post: null, failed: true }); });
    return () => { active = false; };
  }, [postId, requestKey, isAuthed]);

  useEffect(() => {
    if (isAuthed || !postId) return;
    let active = true;
    void loadSharedLinkPreview(supabase, postId).then(value => { if (active) setPreview({ key: requestKey, value, failed: false }); })
      .catch(() => { if (active) setPreview({ key: requestKey, value: null, failed: true }); });
    return () => { active = false; };
  }, [postId, requestKey, isAuthed]);

  return (
    <ThemedView style={styles.container}>
      {Platform.OS === 'web' && <Head><title>{tr("{0} | 글링", (preview?.key === requestKey ? preview.value?.title ?? tr('글링 공유') : current?.post?.title ?? tr('글링 공유')))}</title>
        <meta name="robots" content="noindex, follow" />
        <meta property="og:site_name" content={tr("글링")} /><meta property="og:title" content={preview?.key === requestKey ? preview.value?.title ?? '글링 공유' : current?.post?.title ?? '글링 공유'} />
        <meta property="og:description" content={tr("Google·소셜 로그인 후 전체 내용과 모임을 확인해요.")} />
        {postId && <meta property="og:url" content={buildSharedPostUrl(postId)} />}
        {/* A photo-less post would otherwise scrape the cream wordmark onto a white link card. */}
        <meta property="og:image" content={preview?.key === requestKey ? preview.value?.imageUrl ?? BRAND_CARD : BRAND_CARD} />
        <meta property="og:image:alt" content={tr("글링")} />
      </Head>}
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        {isAuthed && current?.post ? (
          <PostDetail post={current.post} commentId={targetCommentId} editOnOpen={edit === '1'} onClose={leave} onViewCountChange={announceViews}
            onPostRemoved={announceRemoved} onPostChanged={announceChanged} onCommentCountChange={comments => announce({ id: postId, comments })} />
        ) : (
          <>
            <View style={styles.header}>
              <Pressable analyticsId="app_post_[id].pressable.1"
                onPress={goBack}
                accessibilityRole="button"
                accessibilityLabel={tr("뒤로가기")}
                style={({ pressed }) => [styles.backButton, { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
                <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={22} tintColor={theme.text} />
              </Pressable>
            </View>
            <View style={styles.center}>
              {!isAuthed && preview?.key === requestKey && preview.value ? <View style={styles.gate}>
                <SharedPreviewContent preview={preview.value} />
                <ThemedText type="small" themeColor="textSecondary">{tr("로그인하면 전체 내용을 볼 수 있어요. 모임 초대를 받아도 참여 신청하고 호스트 승인을 받아야 해요.")}</ThemedText>
                <Pressable analyticsId="shared.post.login" accessibilityRole="button" accessibilityLabel={tr("로그인하고 공유 내용 보기")}
                  disabled={savingReturn || isAuthLoading} accessibilityState={{ disabled: savingReturn || isAuthLoading, busy: savingReturn }}
                  onPress={() => void beginLogin()} style={[styles.login, clay && styles.clayLogin, { backgroundColor: clay ? 'transparent' : theme.accent, opacity: savingReturn || isAuthLoading ? 0.45 : 1 }]}>
                  {clay && <ClayPillFill kind="cta" />}
                  <ThemedText type="smallBold" style={{ color: theme.accentInk }}>{savingReturn ? language === 'ko' ? '로그인 준비 중…' : 'Preparing sign-in…' : tr("로그인하고 내용 보기")}</ThemedText>
                </Pressable>
                {returnError === requestKey && <ThemedText type="small" accessibilityRole="alert">{language === 'ko' ? '로그인을 준비하지 못했어요. 다시 시도해 주세요.' : 'Couldn’t get sign-in ready. Try again.'}</ThemedText>}
              </View> : loading || isAuthLoading || (!isAuthed && postId && preview?.key !== requestKey) ? (
                <GlingLoader color={theme.accent} accessibilityLabel={tr("공유 글 불러오는 중")} />
              ) : (
                <View style={styles.message}>
                  <ThemedText type="subtitle" style={styles.title}>
                    {current?.failed || preview?.failed ? tr("글을 불러오지 못했어요") : tr("글을 찾을 수 없어요")}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {current?.failed || preview?.failed ? tr("잠시 후 다시 시도해 주세요.") : tr("삭제되었거나 공개되지 않은 글이에요.")}
                  </ThemedText>
                </View>
              )}
            </View>
          </>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16 },
  backButton: { alignSelf: 'flex-start', minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  message: { alignItems: 'center', gap: 8, padding: 24 },
  gate: { width: '100%', maxWidth: 540, padding: 16, gap: 16 },
  clayLogin: { overflow: 'visible', paddingHorizontal: 24 },
  login: { minHeight: 44, borderRadius: 12, padding: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, lineHeight: 30 },
});
