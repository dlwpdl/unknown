import { t as sourceCopy } from '@/i18n/ko';
import { useLanguage } from '@/hooks/use-language';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAuthApiError, isAuthSessionMissingError, type AuthError, type Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, DeviceEventEmitter, Modal, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FlatPressable } from '@/components/flat-pressable';
import { LoginPanel, ProfileOnboarding } from '@/components/auth-panels';
import type { CompletedProfile } from '@/components/profile-onboarding';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { isAdminRole } from '@/lib/admin';
import { registerSecurityDevice } from '@/lib/account-security-device';
import { claimRememberedInvite } from '@/lib/invites';
import { clearLinkedSessions } from '@/lib/linked-accounts';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { canUseDevPasswordLogin, getKakaoAuthSessionUrl, getOAuthCallbackPath, getOAuthCode } from '@/lib/kakao-auth';
import { CONTACT_EMAIL } from '@/lib/contact';
import { CommunityLocationProvider } from '@/lib/location-provider';
import { CITIES } from '@/lib/mock';
import { AUTH_EXPIRED_EVENT, signInAdminAccount, signInReviewAccount, supabase } from '@/lib/supabase';
import { unregisterPushDevice } from '@/lib/push-notifications';
import { shouldCelebrateVerificationUpgrade, type TrustLevel } from '@/lib/trust';
import { changeProfileNickname } from '@/lib/nickname';
import { setBusinessImageSession } from '@/lib/feed-data';
import { resetChatIdentity } from '@/lib/chat-identity';

type Level = 0 | 1;
type OAuthProvider = 'kakao' | 'google';

type Me = { id: string; nickname: string; photoUri: string | null; cityId?: string };

type ProfileRecord = Pick<CompletedProfile, 'id' | 'nickname' | 'city_id' | 'avatar_path'> & {
  verification_level?: TrustLevel;
  account_status?: 'active' | 'suspended' | 'deleted' | 'reactivation_pending';
  account_status_note?: string | null;
  ai_safety_consent_at?: string | null;
};

type AuthValue = {
  level: Level;
  me: Me; // 내 부캐 (mock — 온보딩 구현 시 설정값으로 교체)
  isAuthed: boolean; // L0+ (로그인됨)
  isVerified: boolean;
  trustLevel: TrustLevel;
  isAdmin: boolean;
  isAuthLoading: boolean;
  authError: string | null;
  signInApple: () => Promise<void>;
  prepareAppleAccountDeletion: () => Promise<string | null>;
  signInKakao: () => Promise<void>;
  signInGoogle: () => Promise<void>;
  signInDev: (email: string, password: string) => Promise<void>;
  signInReview: (email: string, password: string) => Promise<void>;
  signInAdmin: (email: string, password: string) => Promise<void>;
  signOut: (scope?: 'local' | 'global') => Promise<boolean>; // 기본은 이 기기만, 'global'은 계정의 모든 기기. 실패하면 false
  expectSignOut: (expected: boolean) => void; // 탈퇴처럼 곧 스스로 나가는 동안: 실패한 요청을 세션 끊김으로 안내하지 않는다
  setProfilePhoto: (uri: string | null, base64?: string) => Promise<void>;
  setProfileCity: (cityId: string) => Promise<void>;
  setProfileNickname: (nickname: string, expectedNickname: string) => Promise<void>;
  promptLogin: (reason?: string) => void; // L0 게이트
};

WebBrowser.maybeCompleteAuthSession();
const LAST_ACTIVE_KEY = 'gling.lastActiveAt';
const SESSION_INACTIVITY_MS = 30 * 24 * 60 * 60 * 1000;
// iOS signs in with the native Google SDK: Safari never has to reach supabase.co, which failed
// with "네트워크 연결이 유실" on retry. The ID token is issued for the web client Supabase trusts.
const GOOGLE_WEB_CLIENT_ID = '326642098269-tf80dl3hqk0sosr42gphrtc7bu7gucb8.apps.googleusercontent.com';
const GOOGLE_IOS_CLIENT_ID = '326642098269-oa2a97trifhohih9d9tk8lotse14qnn4.apps.googleusercontent.com';
const usesNativeGoogleSignIn = Platform.OS === 'ios';
if (usesNativeGoogleSignIn) GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID });

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

// Only the auth server rejecting the refresh token (or the session already being gone) ends a login. Network drops
// (AuthRetryableFetchError), rate limits, non-JSON replies and a refresh raced by another sign-in/out (AuthRefreshDiscardedError) keep it.
export function isDeadSession(error: AuthError) {
  return isAuthSessionMissingError(error) || (isAuthApiError(error) && [400, 401, 403].includes(error.status ?? 0));
}

export function AuthProvider({ children, publicPage = false }: { children: ReactNode; publicPage?: boolean }) {
  const { tr } = useLanguage();
  const { play } = useInteractionFeedback();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [loginKey, setLoginKey] = useState<string | null>(null);
  const observedLogin = useRef<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const signInInFlight = useRef(false);
  const [authError, setAuthError] = useState<string | null>(null);
  // A failed sign-in is felt as well as read on the login panel.
  useEffect(() => { if (authError) play('warning'); }, [authError, play]);
  const [reason, setReason] = useState<string | undefined>();
  const [visible, setVisible] = useState(false);
  // True only while a member's session could be lost without them asking: guests and people who just signed out never see "로그인이 풀렸어요".
  const memberSession = useRef(false);
  const [profilePhotoUri, setProfilePhotoUri] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [missingProfileUserId, setMissingProfileUserId] = useState<string | null>(null);
  const [profileCheckedUserId, setProfileCheckedUserId] = useState<string | null>(null);

  useEffect(() => { resetChatIdentity(); }, [session?.user.id]);

  // The photo link lasts an hour; resuming the app reuses it for 50 minutes instead of signing a new one each time.
  const signedAvatar = useRef<{ path: string; at: number } | null>(null);
  const userId = session?.user.id;
  // Keyed on the user, not the session object: a token refresh hands over a new session for the same person.
  useEffect(() => {
    let active = true;
    signedAvatar.current = null;
    if (!userId) return;
    const refreshProfile = () => {
      void Promise.resolve(supabase.from('profiles')
        .select('id,nickname,city_id,avatar_path,verification_level,account_status,account_status_note,ai_safety_consent_at')
        .eq('id', userId)
        .maybeSingle())
        .then(async ({ data, error }) => {
          if (!active) return;
          setProfileCheckedUserId(userId);
          if (error) { setAuthError(sourceCopy.auth.loginError); return; }
          setProfile(data);
          setMissingProfileUserId(
            data == null
              || data.account_status === 'reactivation_pending'
              || (data.account_status === 'active' && !data.ai_safety_consent_at)
              ? userId
              : null,
          );
          const kept = signedAvatar.current;
          if (data?.avatar_path && (kept?.path !== data.avatar_path || Date.now() - (kept?.at ?? 0) > 50 * 60_000)) {
            const signed = await supabase.storage.from('avatars').createSignedUrl(data.avatar_path, 3600);
            if (active && signed.data?.signedUrl) { signedAvatar.current = { path: data.avatar_path, at: Date.now() }; setProfilePhotoUri(signed.data.signedUrl); }
          }
        }).catch(() => {
          if (active) { setProfileCheckedUserId(userId); setAuthError(sourceCopy.auth.loginError); }
        });
    };
    refreshProfile();
    const appState = AppState.addEventListener('change', (state) => { if (state === 'active') refreshProfile(); });
    return () => { active = false; appState.remove(); };
  }, [userId]);

  useEffect(() => {
    let active = true;
    // Mobile session policy (server-side inactivity timeout needs the Pro plan): stay signed in as
    // long as the app is opened within 30 days; after that, drop the local session so the login
    // sheet appears instead of a stale "logged in" state. Foreground/background toggles token refresh.
    void AsyncStorage.getItem(LAST_ACTIVE_KEY).then(async (raw) => {
      const lastActive = raw ? Number(raw) : null;
      const expired = lastActive != null && Date.now() - lastActive > SESSION_INACTIVITY_MS;
      // shortcut: a stored session whose refresh also fails here gets the normal login instead of the notice; rare, and the login still opens on the next request.
      const lapsed = expired && (await supabase.auth.getSession()).data.session != null;
      if (expired) await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      await AsyncStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setBusinessImageSession(data.session?.user.id ?? null, data.session?.access_token ?? null);
      setSession(data.session);
      setSessionReady(true);
      if (data.session) memberSession.current = true;
      if (lapsed) { setReason(sourceCopy.auth.sessionExpired); setVisible(true); }
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        supabase.auth.startAutoRefresh();
        void AsyncStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
      } else {
        supabase.auth.stopAutoRefresh();
      }
    });
    supabase.auth.startAutoRefresh();
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (nextSession && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) memberSession.current = true;
      const nextLogin = nextSession?.user.last_sign_in_at ?? null;
      if (event === 'SIGNED_IN' && nextLogin && nextLogin !== observedLogin.current) setLoginKey(nextLogin);
      // Any sign-out (button, expiry, inactivity) drops kept linked-account logins so the next person cannot use them.
      if (!nextSession) { setLoginKey(null); setProfileCheckedUserId(null); void clearLinkedSessions().catch(() => {}); }
      observedLogin.current = nextLogin;
      setBusinessImageSession(nextSession?.user.id ?? null, nextSession?.access_token ?? null);
      setSession(nextSession);
      setSessionReady(true);
    });
    return () => {
      active = false;
      setBusinessImageSession(null, null);
      appState.remove();
      supabase.auth.stopAutoRefresh();
      data.subscription.unsubscribe();
    };
  }, []);

  // A request that came back unauthenticated may only carry a stale token, e.g. when the app returns from the background
  // on a flaky network and the token refresh has not gone through yet. Refresh once before treating the session as dead:
  // a new token or a network failure keeps the login; only a rejected refresh token clears it and opens the login sheet.
  const authCheck = useRef(false);
  useEffect(() => {
    const listener = DeviceEventEmitter.addListener(AUTH_EXPIRED_EVENT, () => {
      // Several failed requests can land together; one check answers them all.
      if (authCheck.current) return;
      authCheck.current = true;
      void (async () => {
        if ((await supabase.auth.getSession()).data.session) {
          const { error } = await supabase.auth.refreshSession();
          if (!error || !isDeadSession(error)) return;
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        }
        setAuthError(null);
        // A guest just gets the login; only a session that really dropped says so. Keep the notice once it is up.
        if (memberSession.current) setReason(sourceCopy.auth.sessionExpired);
        else setReason(current => current === sourceCopy.auth.sessionExpired ? current : undefined);
        memberSession.current = false;
        setVisible(true);
      })().catch(() => {}).finally(() => { authCheck.current = false; });
    });
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscription = AppleAuthentication.addRevokeListener(() => void supabase.auth.signOut());
    return () => subscription.remove();
  }, []);

  const beginSignIn = useCallback(() => {
    if (signInInFlight.current) return false;
    signInInFlight.current = true;
    setAuthError(null);
    setSigningIn(true);
    return true;
  }, []);
  const signInOAuth = useCallback(async (provider: OAuthProvider) => {
    if (!beginSignIn()) return;
    try {
      const redirectTo = Linking.createURL(getOAuthCallbackPath(Platform.OS, process.env.EXPO_BASE_URL));
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          // Override Supabase's default account_email scope; Kakao has not approved it for this app.
          queryParams: provider === 'kakao' ? { scope: 'profile_nickname profile_image' } : undefined,
        },
      });
      if (error || !data.url) throw new Error('OAUTH_START_FAILED');

      const result = await WebBrowser.openAuthSessionAsync(getKakaoAuthSessionUrl(data.url, Platform.OS), redirectTo);
      if (result.type !== 'success') return;

      const code = getOAuthCode(result.url, redirectTo);
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw new Error('OAUTH_EXCHANGE_FAILED');
      setVisible(false);
    } catch {
      setAuthError(sourceCopy.auth.loginError);
    } finally {
      signInInFlight.current = false;
      setSigningIn(false);
    }
  }, [beginSignIn]);
  const signInKakao = useCallback(() => signInOAuth('kakao'), [signInOAuth]);
  const signInGoogleNative = useCallback(async () => {
    if (!beginSignIn()) return;
    try {
      const response = await GoogleSignin.signIn();
      if (!isSuccessResponse(response)) return;
      if (!response.data.idToken) throw new Error('GOOGLE_ID_TOKEN_MISSING');
      // GoogleSignIn 9 mints a nonce we cannot read the pre-image of; the Supabase Google
      // provider must have "Skip nonce checks" enabled for this token to be accepted.
      const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: response.data.idToken });
      if (error) throw error;
      setVisible(false);
    } catch (error) {
      if (!(isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED)) setAuthError(sourceCopy.auth.loginError);
    } finally {
      signInInFlight.current = false;
      setSigningIn(false);
    }
  }, [beginSignIn]);
  const signInGoogle = useCallback(
    () => (usesNativeGoogleSignIn ? signInGoogleNative() : signInOAuth('google')),
    [signInGoogleNative, signInOAuth],
  );
  const signInApple = useCallback(async () => {
    if (!beginSignIn()) return;
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken || !credential.authorizationCode) throw new Error('APPLE_CREDENTIAL_MISSING');
      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: credential.identityToken,
        access_token: credential.authorizationCode,
      });
      if (error) throw error;
      setVisible(false);
      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(' ');
      const metadata = { apple_user_id: credential.user, ...(fullName ? { full_name: fullName } : {}) };
      const updated = await supabase.auth.updateUser({ data: metadata });
      if (updated.error) throw updated.error;
    } catch (error) {
      if ((error as { code?: string }).code !== 'ERR_REQUEST_CANCELED') setAuthError(sourceCopy.auth.loginError);
    } finally {
      signInInFlight.current = false;
      setSigningIn(false);
    }
  }, [beginSignIn]);
  const prepareAppleAccountDeletion = useCallback(async () => {
    const usesApple = session?.user.identities?.some((identity) => identity.provider === 'apple')
      || session?.user.app_metadata?.provider === 'apple';
    if (!usesApple) return null;
    const appleUserId = session?.user.user_metadata?.apple_user_id;
    if (typeof appleUserId !== 'string' || !appleUserId) throw new Error('APPLE_USER_ID_MISSING');
    const credential = await AppleAuthentication.refreshAsync({ user: appleUserId });
    if (!credential.authorizationCode) throw new Error('APPLE_AUTHORIZATION_CODE_MISSING');
    return credential.authorizationCode;
  }, [session]);
  const signInDev = useCallback(async (email: string, password: string) => {
    if (!canUseDevPasswordLogin(__DEV__) || !beginSignIn()) return;
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      setVisible(false);
    } catch {
      setAuthError(sourceCopy.auth.devLoginError);
    } finally {
      signInInFlight.current = false;
      setSigningIn(false);
    }
  }, [beginSignIn]);
  const signInReview = useCallback(async (email: string, password: string) => {
    if (!beginSignIn()) return;
    try {
      await signInReviewAccount(email, password);
      setVisible(false);
    } catch {
      setAuthError(sourceCopy.auth.reviewLoginError);
    } finally {
      signInInFlight.current = false;
      setSigningIn(false);
    }
  }, [beginSignIn]);
  const expectSignOut = useCallback((expected: boolean) => { memberSession.current = !expected; }, []);
  const signOut = useCallback(async (scope: 'local' | 'global' = 'local') => {
    setAuthError(null);
    setReason(undefined);
    const wasMember = memberSession.current;
    memberSession.current = false;
    const { data: { session: currentSession } } = await supabase.auth.getSession();
    // Supabase may clear the local session even when remote logout fails.
    // Revoke push first so an offline logout cannot leave an active device binding.
    try {
      if (currentSession) await unregisterPushDevice(supabase, currentSession.user.id);
    } catch {
      memberSession.current = wasMember;
      setAuthError(sourceCopy.auth.signOutError);
      return false;
    }
    // Members sign out this device only; admin, business web and "sign out everywhere" revoke every session.
    const { error } = await supabase.auth.signOut({ scope });
    if (error) {
      memberSession.current = wasMember;
      setAuthError(sourceCopy.auth.signOutError);
      return false;
    }
    setProfilePhotoUri(null);
    setProfile(null);
    setMissingProfileUserId(null);
    setProfileCheckedUserId(null);
    return true;
  }, []);
  const signInAdmin = useCallback(async (email: string, password: string) => {
    if (!beginSignIn()) return;
    try { await signInAdminAccount(email, password); setVisible(false); }
    catch (error) {
      // 현장(휴대폰)에서 원인을 구분할 수 있도록 실패 종류를 나눠 보여준다.
      const code = error instanceof Error ? error.message : '';
      setAuthError(
        code === 'ADMIN_ACCESS_DENIED' ? '이 계정은 관리자 권한이 없어요.'
          : code.startsWith('SESSION_SAVE_FAILED') ? '브라우저에 로그인 정보가 저장되지 않았어요. 시크릿 모드나 쿠키 차단을 끄고 다시 시도해 주세요.'
          : /invalid|credential/i.test(code) ? '이메일이나 비밀번호가 맞지 않아요.'
          : tr('로그인하지 못했어요 ({0}).', code.slice(0, 80) || 'unknown'),
      );
    }
    finally { signInInFlight.current = false; setSigningIn(false); }
  }, [beginSignIn, tr]);
  const setProfilePhoto = useCallback(async (uri: string | null, base64?: string) => {
    if (!session) return;
    let avatarPath: string | null = null;
    if (uri && base64) {
      avatarPath = `${session.user.id}/avatar.jpg`;
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)).buffer;
      const upload = await supabase.storage.from('avatars').upload(
        avatarPath,
        bytes,
        { contentType: 'image/jpeg', upsert: true },
      );
      if (upload.error) throw upload.error;
    }
    const updated = await supabase.from('profiles').update({ avatar_path: avatarPath }).eq('id', session.user.id);
    if (updated.error) throw updated.error;
    if (!uri && profile?.avatar_path) void supabase.storage.from('avatars').remove([profile.avatar_path]);
    setProfile((current) => current?.id === session.user.id ? { ...current, avatar_path: avatarPath } : current);
    setProfilePhotoUri(uri);
  }, [profile, session]);
  const promptLogin = useCallback((r?: string) => {
    setAuthError(null);
    setReason(r);
    setVisible(true);
  }, []);

  const setProfileCity = useCallback(async (cityId: string) => {
    if (!session || !CITIES.some((city) => city.id === cityId)) throw new Error('INVALID_PROFILE_CITY');
    const { data, error } = await supabase.from('profiles')
      .update({ city_id: cityId, neighborhood: null })
      .eq('id', session.user.id).select('id,city_id').single();
    if (error || data?.id !== session.user.id || data.city_id !== cityId) throw error ?? new Error('CITY_UPDATE_FAILED');
    setProfile((current) => current?.id === session.user.id ? { ...current, city_id: cityId } : current);
  }, [session]);

  const setProfileNickname = useCallback(async (nickname: string, expectedNickname: string) => {
    if (!session) throw new Error('AUTH_REQUIRED');
    const current = await supabase.auth.getSession();
    if (current.data.session?.user.id !== session.user.id) throw new Error('AUTH_REQUIRED');
    const saved = await changeProfileNickname(supabase, session.user.id, nickname, expectedNickname);
    setProfile(value => value?.id === session.user.id ? { ...value, nickname: saved } : value);
  }, [session]);

  const metadata = session?.user.user_metadata;
  const isAdmin = isAdminRole(session?.user.app_metadata);
  const socialNickname = [metadata?.user_name, metadata?.nickname, metadata?.name, metadata?.full_name].find(
    (value): value is string => typeof value === 'string' && value.trim().length > 0,
  );
  const socialPhoto = [metadata?.avatar_url, metadata?.picture, metadata?.profile_image_url].find(
    (value): value is string => typeof value === 'string' && value.startsWith('http'),
  ) ?? null;
  const appleSignIn = session?.user.app_metadata?.provider === 'apple' || !!session?.user.identities?.some((identity) => identity.provider === 'apple');

  const completeProfile = useCallback((created: CompletedProfile) => {
    setProfile({ ...created, account_status: 'active' });
    setProfilePhotoUri(created.photoUri);
    setMissingProfileUserId(null);
  }, []);

  const activeProfile = profile?.id === session?.user.id ? profile : null;
  const lockedStatus = activeProfile?.account_status === 'deleted' || activeProfile?.account_status === 'suspended'
    ? activeProfile.account_status
    : null;
  const trustLevel: TrustLevel = activeProfile?.verification_level ?? 1;
  const level: Level = session && !signingIn && activeProfile?.account_status === 'active' && activeProfile.ai_safety_consent_at ? 1 : 0;

  const securityLogin = level === 1 && session ? `${session.user.id}:${session.user.last_sign_in_at ?? ''}` : null;
  const registeredSecurityLogin = useRef<string | null>(null);
  useEffect(() => {
    if (!securityLogin || !activeProfile?.id || registeredSecurityLogin.current === securityLogin) return;
    registeredSecurityLogin.current = securityLogin;
    // Registration must not prevent login; the existing worker handles unregistered sessions.
    void registerSecurityDevice(supabase, activeProfile.id, AsyncStorage).catch(() => {
      if (registeredSecurityLogin.current === securityLogin) registeredSecurityLogin.current = null;
    });
    // An invite code kept from a deep link links once the member has signed up; network errors keep it for next time.
    // 'linked' comes back once per account (the server refuses a second invite), so the celebration shows once.
    void claimRememberedInvite(supabase, AsyncStorage).then(result => { if (result === 'linked') play('inviteConnected'); }).catch(() => {});
  }, [activeProfile?.id, play, securityLogin]);

  useEffect(() => {
    if (!activeProfile?.id || level === 0) return;
    let active = true;
    const key = `gling.verification-level.${activeProfile.id}`;
    void AsyncStorage.getItem(key).then(async (previous) => {
      if (!active) return;
      await AsyncStorage.setItem(key, String(trustLevel));
      if (active && shouldCelebrateVerificationUpgrade(previous, trustLevel)) {
        play(trustLevel === 3 ? 'verification3' : 'verification2');
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [activeProfile?.id, level, play, trustLevel]);

  const value = useMemo<AuthValue>(
    () => ({
      level,
      me: { id: session?.user.id ?? 'me', nickname: activeProfile?.nickname ?? socialNickname ?? tr('밴쿠버뉴비'), photoUri: profilePhotoUri, cityId: activeProfile?.city_id },
      isAuthed: level >= 1,
      isVerified: trustLevel >= 2,
      trustLevel,
      isAdmin,
      isAuthLoading: !sessionReady || signingIn || (session != null && (
        (!activeProfile && profileCheckedUserId !== session.user.id) || missingProfileUserId === session.user.id
      )),
      authError: authError ? tr(authError) : null,
      signInApple,
      prepareAppleAccountDeletion,
      signInKakao,
      signInGoogle,
      signInDev,
      signInReview,
      signInAdmin,
      signOut,
      expectSignOut,
      setProfilePhoto,
      setProfileCity,
      setProfileNickname,
      promptLogin,
    }),
    [
      level,
      trustLevel,
      session,
      activeProfile,
      socialNickname,
      socialPhoto,
      profilePhotoUri,
      sessionReady,
      profileCheckedUserId,
      missingProfileUserId,
      signingIn,
      authError,
      tr,
      isAdmin,
      signInApple,
      prepareAppleAccountDeletion,
      signInKakao,
      signInGoogle,
      signInDev,
      signInReview,
      signInAdmin,
      signOut,
      expectSignOut,
      setProfilePhoto,
      setProfileCity,
      setProfileNickname,
      promptLogin,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      <CommunityLocationProvider userId={!publicPage && level === 1 ? session?.user.id ?? null : null} loginKey={loginKey}>
      {children}
      <Modal visible={!publicPage && visible} animationType="slide" onRequestClose={() => { play('selection'); setVisible(false); }}>
        <SafeAreaProvider>
        {visible && <LoginPanel
          reason={reason}
          onApple={signInApple}
          onKakao={signInKakao}
          onGoogle={signInGoogle}
          onDevLogin={signInDev}
          loading={signingIn}
          error={authError}
          onClose={() => setVisible(false)}
        />}
        </SafeAreaProvider>
      </Modal>
      <Modal visible={!publicPage && lockedStatus != null} animationType="fade" onRequestClose={() => {}}>
        {lockedStatus && (
          <AccountLockedPanel
            status={lockedStatus}
            note={activeProfile?.account_status_note}
            onSignOut={async () => { await signOut(); }}
          />
        )}
      </Modal>
      {session && (
        <ProfileOnboarding
          key={`${session.user.id}:${activeProfile?.account_status ?? 'new'}:${activeProfile?.ai_safety_consent_at ?? 'missing'}`}
          visible={!publicPage && !signingIn && missingProfileUserId === session.user.id}
          userId={session.user.id}
          socialNickname={socialNickname}
          socialPhoto={socialPhoto}
          appleSignIn={appleSignIn}
          existingProfile={activeProfile?.account_status === 'active' ? {
            nickname: activeProfile.nickname,
            city_id: activeProfile.city_id,
            avatar_path: activeProfile.avatar_path,
            photoUri: profilePhotoUri,
          } : null}
          onComplete={completeProfile}
        />
      )}
      </CommunityLocationProvider>
    </AuthContext.Provider>
  );
}

function AccountLockedPanel({
  status,
  note,
  onSignOut,
}: {
  status: 'deleted' | 'suspended';
  note?: string | null;
  onSignOut: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const theme = useTheme();
  const { play } = useInteractionFeedback();
  const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? CONTACT_EMAIL;
  return (
    <ThemedView style={styles.lockedScreen}>
      <View style={[styles.lockedCard, { backgroundColor: theme.card, borderColor: theme.line }]}>
        <ThemedText type="title">{status === 'deleted' ? t.auth.deletedTitle : t.auth.suspendedTitle}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {status === 'deleted' ? t.auth.deletedBody : t.auth.suspendedBody}
        </ThemedText>
        {!!note && <ThemedText type="small" themeColor="textSecondary">{note}</ThemedText>}
        {supportEmail && (
          <FlatPressable onPress={() => { play('selection'); void Linking.openURL(`mailto:${supportEmail}`); }} accessibilityRole="link" style={[styles.lockedButton, { borderColor: theme.line }]}>
            <ThemedText type="smallBold">{t.profile.support}</ThemedText>
          </FlatPressable>
        )}
        <FlatPressable onPress={() => { play('selection'); void onSignOut(); }} accessibilityRole="button" style={[styles.lockedButton, { borderColor: theme.line }]}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>{t.profile.signOut}</ThemedText>
        </FlatPressable>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  lockedScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  lockedCard: { width: 440, maxWidth: '100%', padding: Spacing.five, gap: Spacing.three, borderWidth: 1, borderRadius: 16 },
  lockedButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 10 },
});
