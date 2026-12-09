import { translateUi } from '../i18n/index.ts';
export type MeetupPolicy = {
  leaves24h: number; closures7d: number; creates24h: number; creates7d: number;
  joinBlockedUntil: string | null; hostBlockedUntil: string | null; createBlockedUntil: string | null;
};
export type MeetupPolicyMode = 'join' | 'leave' | 'close' | 'host' | 'once';

function releaseTime(value: string, locale = 'ko-KR') {
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' }).format(new Date(value));
}

export function meetupPolicyNotice(policy: MeetupPolicy, mode: MeetupPolicyMode, now = Date.now(), locale = 'ko-KR'): string | null {
  const language = locale === 'ko-KR' ? 'ko' : 'en';
  const joining = mode === 'join' || mode === 'leave';
  const dates = (joining ? [policy.joinBlockedUntil] : mode === 'once' ? [policy.hostBlockedUntil, policy.createBlockedUntil] : [policy.hostBlockedUntil])
    .filter((value): value is string => !!value && Date.parse(value) > now).sort((a, b) => Date.parse(b) - Date.parse(a));
  if (dates[0]) return translateUi(language, '{0}는 {1}부터 다시 가능해요. 기존 모임과 신고·차단·나가기는 계속 이용할 수 있어요.', translateUi(language, joining ? '새 모임 참여' : '새 행사 개최'), releaseTime(dates[0], locale));
  if (mode === 'leave' && policy.leaves24h >= 2) return translateUi(language, '최근 24시간 동안 서로 다른 모임에서 두 번 이상 나갔어요. 이번에도 승인받은 모임이 끝나기 전에 먼저 나가면 12시간 동안 새 모임에 참여할 수 없어요. 모임이 그냥 끝나거나 승인 전에 취소한 건 세지 않아요.');
  if (mode === 'close' && policy.closures7d >= 1) return translateUi(language, '최근 7일 안에 행사를 일찍 해산한 기록이 있어요. 승인된 참가자가 있는 다른 행사를 또 일찍 해산하면 24시간 동안 새 행사를 열 수 없어요. 행사가 그냥 끝나거나 아무도 없는 행사를 취소한 건 세지 않아요.');
  if (mode === 'once' && (policy.creates24h >= 2 || policy.creates7d >= 9)) return translateUi(language, '칠링은 24시간 안에 {0}번, 7일 안에 {1}번 더 열 수 있어요. 취소해도 연 횟수는 돌아오지 않아요.', Math.max(0, 3 - policy.creates24h), Math.max(0, 10 - policy.creates7d));
  return null;
}

export function meetupRestrictionError(error: unknown, locale = 'ko-KR'): string | null {
  if (!error || typeof error !== 'object' || !('message' in error)) return null;
  const message = String(error.message);
  const action = message.includes('MEETUP_JOIN_RESTRICTED') ? '새 모임 참여'
    : message.includes('MEETUP_HOST_RESTRICTED') || message.includes('CHILLING_CREATE_LIMIT') ? '새 행사 개최' : null;
  if (!action) return null;
  // PostgreSQL exception DETAIL uses a space/+00; normalize for iOS's ISO parser.
  const details = ('details' in error ? String(error.details) : '').replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const language = locale === 'ko-KR' ? 'ko' : 'en';
  return translateUi(language, '{0}가 잠시 제한됐어요.{1} 신고·차단·나가기는 계속 가능해요.', translateUi(language, action), Number.isFinite(Date.parse(details))
    ? translateUi(language, ' {0}부터 다시 가능해요.', releaseTime(details, locale)) : translateUi(language, ' 잠시 후 이용 상태를 다시 확인해 주세요.'));
}
