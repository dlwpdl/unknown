import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeChillingEvent, type ChillingEventDraft } from './chilling.ts';
import { getLocale, t, tr, translateUi } from '../i18n/index.ts';
import { meetupRestrictionError } from './meetup-policy.ts';
import { removePostImages, uploadPostImage, type PostDraftImage } from './community-data.ts';
import { loadMeetupProfilePhoto } from './chilling-profile-media.ts';
import type { LanguageChoice } from './meetup-language.ts';

export const CHILLING_PROMPTS = {
  meet: '나랑 만나면 주로…', weekend: '내가 좋아하는 주말은', comfort: '내가 편해지는 순간은',
  join: '이런 모임이면 바로 신청해요', learn: '함께 배워보고 싶은 것은', ritual: '같이 해보고 싶은 작은 습관은',
} as const;
// The answers offered on the meetup profile. A pick is saved as the words on screen, in either app language.
export const CHILLING_ANSWER_CHOICES = {
  intro: ['처음엔 조용하지만 금방 편해져요', '먼저 말을 거는 편이에요', '함께 활동하는 걸 좋아해요'],
  promptOne: ['페스티벌 같이 가기', '라이브 공연 보기', '조용한 카페에서 수다', '가볍게 걷기', '맛집 원정', '보드게임', '맥주 한잔'],
  promptTwo: ['공연 취향이 맞는 사람들', '소규모(4명 이하)', '주말 낮', '처음 보는 사람과도 편한 분위기'],
} as const;
/** The offered choice (its Korean source) a saved answer was picked from, whichever language it was saved in; null for a written answer. */
export function chillingAnswerChoice(field: keyof typeof CHILLING_ANSWER_CHOICES, answer: string): string | null {
  const text = answer.trim();
  return text ? CHILLING_ANSWER_CHOICES[field].find(choice => choice === text || translateUi('en', choice) === text) ?? null : null;
}
/** Saved choice answers shown in the viewer's language; free text stays as written. */
export function chillingAnswerShown(field: keyof typeof CHILLING_ANSWER_CHOICES, text: string, tr: (text: string) => string): string { const choice = chillingAnswerChoice(field, text); return choice ? tr(choice) : text; }
export function chillingProfileShown(value: ChillingProfile, tr: (text: string) => string): ChillingProfile {
  return { ...value, intro: chillingAnswerShown('intro', value.intro, tr), promptOne: chillingAnswerShown('promptOne', value.promptOne, tr), promptTwo: chillingAnswerShown('promptTwo', value.promptTwo, tr) };
}
export type ChillingProfile = {
  intro: string; interests: string[]; promptOne: string; promptTwo: string;
  version?: 2; revision?: string; displayName?: string; cityId?: string; photoPaths?: string[]; publicPhotoPath?: string | null;
  promptOneId?: 'meet' | 'weekend' | 'comfort'; promptTwoId?: 'join' | 'learn' | 'ritual'; shareWithMembers?: boolean;
  preferences?: { activities: string[]; availability: string; pace: 'any' | 'relaxed' | 'active' };
  photoUris?: (string | null)[];
};
export type MeetupParticipation = { id: string; post_id: string; host_id: string; requester_id: string; status: 'pending' | 'approved' | 'rejected' | 'cancelled'; expired_reason?: 'no_answer' | 'meetup_closed' | null; created_at: string; responded_at: string | null };
/** A request the server closed because the host never answered. Apps before this one only know it as cancelled. */
export const requestUnanswered = (request: { status: string; expired_reason?: string | null } | null | undefined) => request?.status === 'cancelled' && request.expired_reason === 'no_answer';

export type ChillingApplication = { postId: string; requesterId: string; profile: ChillingProfile; answer: string; question: string; consentVersion: string; consentedAt: string;
  request: (MeetupParticipation & { requester: { nickname: string; city_id: string; avatar_path: string | null; photoUri?: string } | null; post: { title: string } | null }) | null };
// v3: applicants to a public meetup also see approved members' name, one-line intro and interests (20261108120000).
export const CHILLING_CONSENT_VERSION = 'chilling-v3';
// What a host agrees to publish did not change, so hosting keeps the v2 text.
export const CHILLING_HOST_CONSENT_VERSION = 'chilling-v2';
export type MeetupAccess = 'public' | 'invite';
/** '누가 와요': host first, then approved members. Never photos, area or answers. */
export type MeetupRosterPerson = { userId: string; displayName: string; intro: string; interests: string[]; isHost: boolean };

export async function loadMeetupParticipation(client: SupabaseClient, postId: string, userId: string): Promise<MeetupParticipation | null> {
  const result = await client.from('meetup_requests').select('id,post_id,host_id,requester_id,status,expired_reason,created_at,responded_at')
    .eq('post_id', postId).eq('requester_id', userId).maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}

export async function loadMeetupRequestStatus(client: SupabaseClient, requestId: string, viewerId: string): Promise<MeetupParticipation | null> {
  const result = await client.from('meetup_requests').select('id,post_id,host_id,requester_id,status,expired_reason,created_at,responded_at')
    .eq('id', requestId).maybeSingle();
  if (result.error) throw result.error;
  return result.data && (result.data.requester_id === viewerId || result.data.host_id === viewerId) ? result.data : null;
}

export function normalizeChillingProfile(profile: ChillingProfile): ChillingProfile {
  if (!profile || typeof profile.intro !== 'string' || !Array.isArray(profile.interests) || profile.interests.some(x => typeof x !== 'string')
    || typeof profile.promptOne !== 'string' || typeof profile.promptTwo !== 'string') throw new Error('INVALID_CHILLING_PROFILE');
  const clean = { intro: profile.intro.trim(), interests: profile.interests.map(x => x.trim()),
    promptOne: profile.promptOne.trim(), promptTwo: profile.promptTwo.trim() };
  // Only the intro is required; prompts and interests can be filled in later (see 20261025200000 migration).
  if (!clean.intro || clean.intro.length > 160 || clean.interests.length > 8
    || clean.interests.some(x => !x || x.length > 30) || clean.promptOne.length > 300
    || clean.promptTwo.length > 300) throw new Error('INVALID_CHILLING_PROFILE');
  if (profile.version === undefined) return clean;
  const paths = profile.photoPaths;
  const preferences = profile.preferences;
  if (profile.version !== 2 || typeof profile.displayName !== 'string' || !profile.displayName.trim() || profile.displayName.trim().length > 30
    || typeof profile.cityId !== 'string' || !/^[a-z][a-z0-9-]{0,59}$/.test(profile.cityId)
    || !Array.isArray(paths) || paths.length > 3 || new Set(paths).size !== paths.length
    || paths.some(path => typeof path !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[a-z0-9-]+\.(?:jpg|png|webp)$/i.test(path))
    || (profile.publicPhotoPath !== null && !paths.includes(profile.publicPhotoPath ?? ''))
    || !['meet', 'weekend', 'comfort'].includes(profile.promptOneId ?? '') || !['join', 'learn', 'ritual'].includes(profile.promptTwoId ?? '')
    || typeof profile.shareWithMembers !== 'boolean' || !preferences || !Array.isArray(preferences.activities) || preferences.activities.length > 8
    || preferences.activities.some(x => typeof x !== 'string' || !x.trim() || x.trim().length > 30)
    || typeof preferences.availability !== 'string' || preferences.availability.trim().length > 160 || !['any', 'relaxed', 'active'].includes(preferences.pace)) throw new Error('INVALID_CHILLING_PROFILE');
  return { ...clean, version: 2, displayName: profile.displayName.trim(), cityId: profile.cityId,
    photoPaths: [...paths], publicPhotoPath: profile.publicPhotoPath ?? null, promptOneId: profile.promptOneId, promptTwoId: profile.promptTwoId,
    shareWithMembers: profile.shareWithMembers, preferences: { activities: preferences.activities.map(x => x.trim()), availability: preferences.availability.trim(), pace: preferences.pace } };
}

// Members always see intro and interests; the member switch decides photos only, and area stays with the host.
export function chillingProfilePreview(profile: ChillingProfile, audience: 'host' | 'members' | 'public'): ChillingProfile {
  const photos = audience !== 'members' || profile.shareWithMembers === true;
  const prompts = audience === 'host' || (audience === 'public' && profile.version !== 2);
  const paths = photos ? audience === 'public' ? profile.publicPhotoPath ? [profile.publicPhotoPath] : [] : profile.photoPaths ?? [] : [];
  return { version: profile.version, displayName: profile.displayName, cityId: audience === 'members' ? undefined : profile.cityId,
    intro: profile.intro, interests: [...profile.interests],
    promptOne: prompts ? profile.promptOne : '', promptTwo: prompts ? profile.promptTwo : '',
    promptOneId: prompts ? profile.promptOneId : undefined, promptTwoId: prompts ? profile.promptTwoId : undefined,
    photoPaths: paths, photoUris: paths.map(path => profile.photoUris?.[(profile.photoPaths ?? []).indexOf(path)] ?? null) };
}

async function withChillingPhotos(client: SupabaseClient, profile: ChillingProfile | null): Promise<ChillingProfile | null> {
  if (!profile) return null;
  const photoUris = await Promise.all((profile.photoPaths ?? []).map(path => loadMeetupProfilePhoto(client, path).catch(() => null)));
  return { ...profile, intro: profile.intro ?? '', interests: profile.interests ?? [], promptOne: profile.promptOne ?? '', promptTwo: profile.promptTwo ?? '', photoUris };
}

export async function saveChillingProfile(client: SupabaseClient, profile: ChillingProfile) {
  const result = await client.rpc('save_chilling_profile', { p_profile: normalizeChillingProfile(profile) });
  if (result.error) throw result.error;
}
export async function loadChillingProfile(client: SupabaseClient, preview?: 'application' | 'hosting'): Promise<ChillingProfile | null> {
  const result = await client.rpc('get_my_chilling_profile');
  if (result.error) throw result.error;
  const profile = await withChillingPhotos(client, result.data);
  if (preview && profile) {
    const required = preview === 'hosting' ? profile.publicPhotoPath ? [profile.publicPhotoPath] : [] : profile.photoPaths ?? [];
    if (required.some(path => !profile.photoUris?.[(profile.photoPaths ?? []).indexOf(path)])) throw new Error('CHILLING_PROFILE_PHOTOS_UNAVAILABLE');
  }
  return profile;
}
export async function loadChillingHostProfile(client: SupabaseClient, postId: string): Promise<ChillingProfile | null> {
  const result = await client.rpc('get_chilling_host_profile', { p_post_id: postId });
  if (result.error) throw result.error;
  return withChillingPhotos(client, result.data);
}
export async function loadChillingMemberProfile(client: SupabaseClient, postId: string, userId: string): Promise<ChillingProfile | null> {
  const result = await client.rpc('get_chilling_member_profile', { p_post_id: postId, p_user_id: userId });
  if (result.error) throw result.error;
  return withChillingPhotos(client, result.data);
}
export async function loadChillingApplication(client: SupabaseClient, requestId: string, viewerId: string): Promise<ChillingApplication | null> {
  const result = await client.rpc('get_chilling_application', { p_request_id: requestId });
  if (result.error) throw result.error;
  if (!result.data) return null;
  const metadata = await client.from('meetup_requests')
    .select('id,post_id,host_id,requester_id,status,expired_reason,created_at,responded_at,post:posts!meetup_requests_post_id_fkey(title)')
    .eq('id', requestId).maybeSingle();
  if (metadata.error) throw metadata.error;
  const request = metadata.data as unknown as ChillingApplication['request'];
  // Cancellation can land between the guarded snapshot and the metadata response.
  if (result.data.requesterId !== viewerId && (!request || request.host_id !== viewerId || (request.status !== 'pending' && request.status !== 'approved'))) return null;
  const profile = await withChillingPhotos(client, result.data.profile);
  if (request) {
    request.requester = { nickname: profile?.displayName || tr('모임 멤버'), city_id: profile?.cityId ?? '', avatar_path: null,
      ...(profile?.photoUris?.[0] ? { photoUri: profile.photoUris[0] } : {}) };
  }
  return { ...result.data, profile, request };
}
// A language exchange sends the applicant's side through request_language_exchange_join, which wraps the same v2 request.
export async function requestChillingJoin(client: SupabaseClient, postId: string, answer: string, consent: boolean, profileRevision: string, language?: LanguageChoice | null) {
  if (!consent) throw new Error('CHILLING_CONSENT_REQUIRED');
  if (!answer.trim() || answer.trim().length > 300) throw new Error('INVALID_CHILLING_ANSWER');
  if (typeof profileRevision !== 'string' || !profileRevision.trim() || profileRevision.length > 80) throw new Error('CHILLING_PROFILE_CHANGED');
  const request = { p_post_id: postId, p_answer: answer.trim(), p_consent_version: CHILLING_CONSENT_VERSION, p_profile_revision: profileRevision };
  const result = language
    ? await client.rpc('request_language_exchange_join', { ...request, p_speaks: language.speaks, p_learns: language.learns })
    : await client.rpc('request_chilling_join_v2', request);
  if (result.error) throw result.error;
  return result.data as string;
}
export async function loadMeetupPublicRoster(client: SupabaseClient, postId: string): Promise<MeetupRosterPerson[] | null> {
  const result = await client.rpc('get_meetup_public_roster', { p_post_id: postId });
  if (result.error) throw result.error;
  return result.data;
}
/** The host's invite link token; renew blocks the old link at once. */
export async function getMeetupInviteToken(client: SupabaseClient, postId: string, renew = false) {
  const result = await client.rpc('get_meetup_invite_link', { p_post_id: postId, p_renew: renew });
  if (result.error) throw result.error;
  return result.data as string;
}
/** Lets the signed-in member into an invite meetup and returns its post id. */
export async function openMeetupInvite(client: SupabaseClient, token: string) {
  const result = await client.rpc('open_meetup_invite', { p_token: token });
  if (result.error) throw result.error;
  return result.data as string;
}
/** Mutual friends only; one pick the server refuses refuses the whole send. Returns how many were newly invited. */
export async function inviteMeetupFriends(client: SupabaseClient, postId: string, userIds: string[]) {
  const result = await client.rpc('invite_meetup_friends', { p_post_id: postId, p_user_ids: userIds });
  if (result.error) throw result.error;
  return result.data as number;
}
// Approval can let the new member read the chat from before they joined; default is from approval onward.
export async function respondMeetupRequestV2(client: SupabaseClient, requestId: string, response: 'approved' | 'rejected', shareHistory = false) {
  const result = await client.rpc('respond_meetup_request_v2', { p_request_id: requestId, p_response: response, p_share_history: response === 'approved' && shareHistory });
  if (result.error) throw result.error;
  return result.data as string | null;
}
// Pausing only stops new requests; members, chat and already pending requests stay.
export async function setMeetupRecruiting(client: SupabaseClient, postId: string, open: boolean) {
  const result = await client.rpc('set_meetup_recruiting', { p_post_id: postId, p_open: open });
  if (result.error) throw result.error;
}
export async function createChillingEvent(client: SupabaseClient, draft: {
  cityId: string; title: string; body: string; event: ChillingEventDraft; question: string; userId?: string; image?: PostDraftImage; hostProfileRevision?: string; access?: MeetupAccess;
}) {
  if (!draft.title.trim() || !draft.body.trim() || !draft.question.trim() || draft.question.trim().length > 300) throw new Error('INVALID_CHILLING_EVENT');
  const event = normalizeChillingEvent(draft.event);
  if (draft.image && !draft.userId) throw new Error('AUTH_REQUIRED');
  const imagePath = draft.image ? await uploadPostImage(client, draft.userId!, draft.image) : null;
  const send = (sent: Record<string, unknown>) => client.rpc('create_chilling_event', {
    p_city_id: draft.cityId, p_title: draft.title.trim(), p_body: draft.body.trim(),
    p_event: { ...sent, ...(draft.hostProfileRevision ? { hostProfileConsentVersion: CHILLING_HOST_CONSENT_VERSION, hostProfileRevision: draft.hostProfileRevision } : {}),
      ...(draft.access ? { access: draft.access } : {}) }, p_question: draft.question.trim(),
    ...(imagePath ? { p_image_paths: [imagePath] } : {}),
  });
  let result = await send(event);
  // A server before 20261114180000 rejects the unknown recurrence key before creating anything; the cadence text made from it still carries the schedule.
  if (result.error && 'recurrence' in event && getChillingErrorCode(result.error) === 'INVALID_CHILLING_EVENT') {
    const { recurrence: _recurrence, ...older } = event;
    result = await send(older);
  }
  if (result.error) {
    if (imagePath) await removePostImages(client, [imagePath]);
    throw result.error;
  }
  return result.data as string;
}

const chillingErrors: Record<string, string> = {
    INVALID_RECOMMENDED_AGE: '권장 나이는 최소·최대를 둘 다 적어 주세요. 만 0~120세 안에서 정할 수 있어요.',
    IMAGE_TOO_LARGE: '사진은 2MB 이하로 선택해 주세요.',
    UNSUPPORTED_IMAGE_TYPE: 'JPG, PNG 또는 WebP 사진을 선택해 주세요.',
    CHILLING_PROFILE_REQUIRED: '먼저 모임 프로필을 작성해 주세요.',
    CHILLING_PROFILE_VERSION_REQUIRED: '모임 프로필을 새 형식으로 저장한 뒤 다시 시도해 주세요.',
    CHILLING_PROFILE_CHANGED: '모임 프로필이 바뀌었어요. 새 내용을 확인한 뒤 다시 동의해 주세요.',
    CHILLING_PROFILE_PHOTOS_UNAVAILABLE: '공유할 사진을 불러오지 못했어요. 다시 불러오거나 모임 프로필에서 사진을 바꿔 주세요.',
    INVALID_CHILLING_PHOTO: '사진 파일을 확인하고 다시 선택해 주세요.',
    CHILLING_HOST_CONSENT_REQUIRED: '공개할 호스트 소개를 미리 보고 동의해 주세요.',
    INVALID_MEETUP_PHOTO: '사진 파일을 확인하고 다시 선택해 주세요.',
    INVALID_CHILLING_PROFILE: '이름·활동 지역·한 줄 소개를 확인해 주세요. 관심사는 8개, 각 30자까지예요.',
    CHILLING_CONSENT_REQUIRED: '프로필과 신청 답변 공유에 동의해 주세요.',
    INVALID_CHILLING_ANSWER: '신청 답변을 1~300자로 작성해 주세요.',
    INVALID_CHILLING_EVENT: '제목·소개·신청 질문을 확인해 주세요.',
    INVALID_APPLICATION_QUESTION: '신청 질문을 1~300자로 작성해 주세요.',
    INVALID_REQUEST_MESSAGE: '신청 답변을 1~300자로 작성해 주세요.',
    CONTENT_NOT_ALLOWED: '이 내용은 커뮤니티 기준에 맞지 않아 등록할 수 없어요.',
    MEETUP_EXPIRED: '이미 종료된 모임이에요. 새 참여 신청이나 승인을 할 수 없어요.', MEETUP_CLOSED: '모집이 마감됐어요. 새 참여 신청이나 승인을 할 수 없어요.',
    MEETUP_FULL: '정원이 모두 찼어요.', MEETUP_NOT_FOUND: '이 모임을 찾을 수 없어요.',
    MEETUP_INVITE_NOT_FRIEND: '서로 친구인 사람만 초대할 수 있어요.',
    MEETUP_ACCESS_FIXED: '모임을 연 뒤에는 바꿀 수 없어요.',
    MEETUP_RECRUITING_CLOSED: '지금은 새 참여 신청을 받지 않아요. 호스트가 모집을 다시 열면 신청할 수 있어요.',
    MEETUP_NEWCOMERS_ONLY: '새 멤버만 신청할 수 있는 모임이에요.',
    MEETUP_WAITLIST_ONLY: '이 호스트의 모임에 말없이 빠진 적이 여러 번 있어서 지금은 대기 명단으로만 신청할 수 있어요.',
    INVALID_NEWCOMER_OPTION: '‘새 멤버만’은 처음 오는 분 환영을 켠 모임에서만 고를 수 있어요.',
    REQUEST_COOLDOWN: '이 모임의 이전 신청이 거절되거나 취소된 뒤 24시간이 지나야 다시 신청할 수 있어요.',
    REQUEST_ALREADY_RESOLVED: '이 참여 신청은 이미 처리됐어요. 현재 상태를 다시 확인해 주세요.',
    REQUEST_NOT_FOUND: '이 참여 신청을 찾을 수 없어요.',
    AUTH_REQUIRED: '로그인 후 다시 시도해 주세요.', ACCOUNT_LOCKED: '현재 계정으로 이용할 수 없어요.',
    RELATIONSHIP_LIMIT: '지금 쓸 수 있는 모임 자리를 다 썼어요.',
    INVALID_SCHEDULE: '시작·종료 시각을 확인해 주세요. 종료는 시작 이후여야 해요.',
    INVALID_EVENT_SCHEDULE: '시작·종료 시각을 확인해 주세요. 종료는 시작 이후여야 해요.',
    INVALID_TIMEZONE: '올바른 시간대를 입력해 주세요.', INVALID_EVENT_TIMEZONE: '올바른 시간대를 입력해 주세요.',
    INVALID_CAPACITY: '정원은 2명 이상으로 설정해 주세요. 무료는 최대 50명, 유료 멤버십은 최대 5,000명이에요.',
    INVALID_EVENT_CAPACITY: '정원은 2명 이상으로 설정해 주세요. 무료는 최대 50명, 유료 멤버십은 최대 5,000명이에요.',
    INVALID_CADENCE: '활동 주기를 1~80자로 입력해 주세요.', INVALID_EVENT_CADENCE: '활동 주기를 1~80자로 입력해 주세요.',
    LANGUAGE_SIDE_FULL: '고른 언어 쪽은 자리가 다 찼어요.',
    INVALID_LANGUAGE_CHOICE: '할 줄 아는 말과 배우는 말을 다시 골라 주세요.',
    INVALID_LANGUAGE_EXCHANGE: '언어교환에 쓸 두 언어를 서로 다르게 골라 주세요.',
    LANGUAGE_EXCHANGE_CAPACITY: '언어교환은 언어마다 한 명씩은 받아야 해서 정원은 호스트 포함 3명부터예요.',
};

export function getChillingErrorCode(error: unknown): string | null {
  const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  // Longest match wins so REQUESTER_MEETUP_LIMIT_REACHED isn't read as MEETUP_LIMIT_REACHED.
  return [...Object.keys(chillingErrors), ...Object.keys(t.actionErrors)].filter(code => message.includes(code)).sort((a, b) => b.length - a.length)[0] ?? null;
}

export function getChillingError(error: unknown): string {
  const restriction = meetupRestrictionError(error, getLocale());
  if (restriction) return restriction;
  const code = getChillingErrorCode(error);
  if (code && chillingErrors[code]) return tr(chillingErrors[code]);
  const common = code ? t.actionErrors[code as keyof typeof t.actionErrors] : null;
  return common ? `${common.title}\n${common.body}` : tr('처리하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.');
}
