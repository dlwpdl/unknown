// English copy for server-written Korean notification bodies.
// Pure TS (no React, i18n or Supabase imports) so the app and the push edge function share it.
export type Translate = (text: string, ...values: unknown[]) => string;
const same: Translate = text => text;
// UTC keeps the numbers as written: a local Date in 2000 reads an hour off on phones where B.C.'s current offset differs from its history.
const monthDay = (month: string, day: string, time?: [string, string]) => new Intl.DateTimeFormat('en-CA', time
  ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' })
  .format(Date.UTC(2000, Number(month) - 1, Number(day), Number(time?.[0] ?? 0), Number(time?.[1] ?? 0)));
const clock = (hour: string, minute: string) => new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(Date.UTC(2000, 0, 1, Number(hour), Number(minute)));
// Event kinds written by private.festival_notification_body.
const EVENT_KINDS: Record<string, string> = {
  '록 공연': 'a rock concert', '팝 공연': 'a pop concert', '재즈 공연': 'a jazz show', '힙합 공연': 'a hip-hop show', '전자음악 공연': 'an electronic music show',
  '클래식 공연': 'a classical concert', '컨트리 공연': 'a country concert', '메탈 공연': 'a metal show', '포크 공연': 'a folk show', '레게 공연': 'a reggae show', '음악 공연': 'a concert',
  '농구 경기': 'a basketball game', '아이스하키 경기': 'a hockey game', '야구 경기': 'a baseball game', '축구 경기': 'a soccer game', '미식축구 경기': 'a football game',
  '테니스 경기': 'a tennis match', '스포츠 경기': 'a sports game', '코미디 공연': 'a comedy show', '연극 공연': 'a play', '무용 공연': 'a dance performance', '공연': 'a show',
  '영화 상영 행사': 'a film screening', '할로윈 행사': 'a Halloween event', '영상 소개 행사': 'a video screening', '행사': 'an event',
};
type Pattern = [RegExp, (match: string[], translate: Translate) => string | null];
const eventPattern: Pattern = [/^(?:(\d{1,2})월 (\d{1,2})일, )?(?:(.+)에서 )?(?:(\d{1,2})월 (\d{1,2})일에 )?(.+?)[이가] (?:열려요|열릴 예정이에요)\.$/, (m, translate) => {
  const what = EVENT_KINDS[m[6]];
  if (!what) return null;
  const month = m[1] ?? m[4], day = m[2] ?? m[5];
  // The server falls back to the Korean city name when a venue is missing or too long.
  const place = m[3] && (translate(m[3]) !== m[3] ? ` in ${translate(m[3])}` : ` at ${m[3]}`);
  return `There’s ${what}${place ?? ''}${month ? ` on ${monthDay(month, day)}` : place ? '' : ' coming up'}.`;
}];
// shortcut: these mirror the final server copy (migrations); a server copy edit falls back to tr(body) until updated here.
const NOTIFICATION_PATTERNS: Record<string, Pattern[]> = {
  comment: [[/^(.+)님이 내 글에 댓글을 남겼어요\.$/, m => `${m[1]} commented on your post.`]],
  reply: [[/^(.+)님이 내 댓글에 답글을 남겼어요\.$/, m => `${m[1]} replied to your comment.`]],
  comment_like: [[/^(.+)님이 내 댓글에 공감했어요\.$/, m => `${m[1]} liked your comment.`]],
  post_like: [[/^(.+)님이 내 글에 공감했어요\.$/, m => `${m[1]} liked your post.`]],
  friend_request: [[/^(.+)님이 친구 요청을 보냈어요\.$/, m => `${m[1]} sent you a friend request.`]],
  friend_accepted: [[/^(.+)님과 친구가 됐어요\.$/, m => `You and ${m[1]} are now friends.`]],
  // Friend saves and Friday picks: 20261114030000_friend_save_and_weekend_alerts.sql.
  friend_saved_place: [
    [/^(.+?)님이 장소 (\d+)곳을 저장했어요\.$/, m => `${m[1]} saved ${m[2]} places.`],
    [/^(.+?)님이 ‘(.+)’ 저장했어요\.$/, m => `${m[1]} saved “${m[2]}”.`],
  ],
  weekend_picks: [[/^이번 주말 갈 만한 곳 골라 뒀어요\. (.+)$/, m => `A few picks for this weekend: ${m[1]}`]],
  // 같이 만드는 저장 폴더 (20261114020000).
  saved_folder_invite: [[/^(.+?)님이 「(.+)」 폴더를 같이 만들자고 했어요\.$/, m => `${m[1]} invited you to build “${m[2]}” together.`]],
  // 동네 말풍선 지도 (20261105030000).
  live_bubble_request: [
    [/^(.+)님이 말풍선을 보고 대화를 신청했어요\.$/, m => `${m[1]} saw your bubble and asked to chat.`],
    [/^(.+)님이 손 흔들기에 답해 대화를 신청했어요\.$/, m => `${m[1]} answered your wave and asked to chat.`],
  ],
  live_bubble_accepted: [[/^(.+)님이 대화 신청을 받았어요\. 지금 이야기해 보세요\.$/, m => `${m[1]} accepted your chat request. Say hi now.`]],
  live_bubble_wave: [[/^(.+)님이 손을 흔들었어요\.$/, m => `${m[1]} waved at you.`]],
  meetup_reminder: [
    [/^(.+) 모임이 24시간 뒤에 시작해요\. \((\d{2})\/(\d{2}) (\d{2}):(\d{2}) · 모임 장소 기준\)$/, m => `“${m[1]}” starts in 24 hours (${monthDay(m[2], m[3], [m[4], m[5]])}, local time).`],
    [/^(.+) 모임이 1시간 뒤에 시작해요\.$/, m => `“${m[1]}” starts in an hour.`],
  ],
  meetup_morning: [[/^(.+) 모임은 오늘 (\d{2}):(\d{2})에 시작해요\. \(모임 장소 기준\)$/, m => `“${m[1]}” starts today at ${clock(m[2], m[3])} local time.`]],
  // Meetup convenience (20261029110000): waitlist offers, auto-approvals and the empty-meetup tip.
  meetup_request: [
    [/^기다리던 모임에 자리가 났어요\. 지금 신청하면 호스트가 확인해요\.$/, () => 'A spot opened up in a meetup you’re waiting for. Apply now and the host will review it.'],
    [/^기다리던 모임에 자리가 났어요\. (\d+)시간 안에 신청하면 바로 함께할 수 있어요\.$/, m => `A spot opened up in a meetup you’re waiting for. Apply within ${m[1]} ${m[1] === '1' ? 'hour' : 'hours'} and you’re in.`],
    [/^대기하던 분이 시간 안에 신청해서 바로 승인됐어요\.$/, () => 'Someone from your waitlist applied in time and was approved.'],
    [/^자동 승인 조건에 맞는 신청이라 바로 승인됐어요\.$/, () => 'A request matched your auto-approval rules and was approved.'],
    // Unanswered requests: 20261116150000_meetup_request_expiry.sql.
    [/^(.+)님의 참여 신청이 이틀째 답을 기다려요\. 한번 확인해 주세요\.$/, m => `${m[1]}’s request to join has been waiting two days. Take a look when you can.`],
  ],
  meetup_host_tip: [
    [/^(.+) 모임에 아직 신청이 없어요\. 날짜를 바꾸거나 '처음 와도 돼요'를 켜 보세요\.$/, m => `No one has applied to “${m[1]}” yet. Try another date, or turn on “First-timers welcome”.`],
    [/^(.+) 모임에 아직 신청이 없어요\. 날짜를 바꿔 보는 건 어때요\?$/, m => `No one has applied to “${m[1]}” yet. How about another date?`],
  ],
  meetup_invite: [[/^(.+?)님이 「(.+)」 모임에 초대했어요\.$/, m => `${m[1]} invited you to “${m[2]}”.`]],
  meetup_visibility: [[/^이제 참여 중인 공개 모임에 신청하려는 사람도 내 이름, 한 줄 소개, 관심사를 볼 수 있어요\. 사진과 답변은 안 보여요\.$/, () => 'People applying to public meetups you’re in can now see your name, one-line intro and interests. Your photos and answers stay hidden.']],
  meetup_cancelled: [[/^(.+) 모임이 마감되거나 취소됐어요\. 모임 글에서 확인해 주세요\.$/, m => `“${m[1]}” was closed or cancelled. Check the meetup post for details.`]],
  meetup_changed: [
    [/^「(.+)」 호스트 답이 없어 신청이 닫혔어요\.$/, m => `The host didn’t answer, so your request for “${m[1]}” closed.`],
    // 열리면 알려 주세요: 20261116150100_meetup_waiting.sql.
    [/^기다리던 모임이 열렸어요\. ([\s\S]+)$/, m => `A meetup you were waiting for just opened: ${m[1]}`],
    [/^(.+) 모임의 시간이나 장소가 바뀌었어요\. 바뀐 내용을 확인해 주세요\.$/, m => `The time or place for “${m[1]}” changed. Check the updated details.`],
    // Host loyalty copy: 20261029140000_host_loyalty.sql. Encore before follower: the follower pattern would also match it.
    [/^또 열어 달라고 했던 (.+?)님이 새 모임을 열었어요\. ([\s\S]+)$/, m => `You asked ${m[1]} to host again, and they just did: ${m[2]}`],
    [/^(.+?)님이 새 모임을 열었어요\. ([\s\S]+)$/, m => `${m[1]} just opened a new meetup: ${m[2]}`],
    [/^「(.+?)」 공지: ([\s\S]+)$/, m => `Note from the host of “${m[1]}”: ${m[2]}`],
    [/^「(.+?)」 다음 모임 날짜가 잡혔어요\. (\d{2})\/(\d{2}) (\d{2}):(\d{2}) \(모임 현지 시간\)$/, m => `The next “${m[1]}” is set for ${monthDay(m[2], m[3])} at ${clock(m[4], m[5])} (local time).`],
    // Host transfer: 20261116130000_meetup_host_transfer.sql.
    [/^(.+?)님이 「(.+)」 모임의 호스트를 넘기고 싶어 해요\. 수락하면 이 모임을 넘겨받아요\.$/, m => `${m[1]} wants to hand over hosting of “${m[2]}”. Accept to take the meetup over.`],
    [/^(.+?)님이 「(.+)」 호스트를 넘겨받지 않기로 했어요\. 모임은 그대로 열려 있어요\.$/, m => `${m[1]} chose not to take over hosting “${m[2]}”. The meetup stays open.`],
    [/^(.+?)님이 「(.+)」 호스트를 넘겨받았어요\. 이제 멤버로 함께해요\.$/, m => `${m[1]} took over hosting “${m[2]}”. You’re a member now.`],
    [/^「(.+)」 모임의 호스트가 (.+)님으로 바뀌었어요\. 일정과 장소는 그대로예요\.$/, m => `The host of “${m[1]}” is now ${m[2]}. The time and place haven’t changed.`],
    [/^「(.+?)」 체크인을 맡게 됐어요\./, m => `You’re on check-in for “${m[1]}”. When the meetup starts, check people in from the attendance screen.`],
    // Meetup polls: 20261116140000_meetup_poll.sql. Result patterns go date+place, date, then place so a place never reads as a date.
    [/^「(.+?)」 날짜와 장소 투표가 열렸어요\. 되는 날과 가고 싶은 곳을 골라 주세요\.$/, m => `A date and place poll is open for “${m[1]}”. Pick the days that work and the places you like.`],
    [/^「(.+?)」 날짜 투표가 열렸어요\. 되는 날을 골라 주세요\.$/, m => `A date poll is open for “${m[1]}”. Pick the days that work for you.`],
    [/^「(.+?)」 장소 투표가 열렸어요\. 가고 싶은 곳을 골라 주세요\.$/, m => `A place poll is open for “${m[1]}”. Pick the places you’d like to go.`],
    [/^「(.+?)」 투표 결과가 나왔어요\. (\d{2})\/(\d{2}) (\d{2}):(\d{2}) · ([\s\S]+)$/, m => `Poll results are in for “${m[1]}”: ${monthDay(m[2], m[3])} at ${clock(m[4], m[5])} (local time) · ${m[6]}`],
    [/^「(.+?)」 투표 결과가 나왔어요\. (\d{2})\/(\d{2}) (\d{2}):(\d{2})$/, m => `Poll results are in for “${m[1]}”: ${monthDay(m[2], m[3])} at ${clock(m[4], m[5])} (local time)`],
    [/^「(.+?)」 투표 결과가 나왔어요\. ([\s\S]+)$/, m => `Poll results are in for “${m[1]}”: ${m[2]}`],
  ],
  trending_post: [[/^오늘 (.+?) 소식, 같이 읽어볼까요\? (.+)$/, (m, translate) => `Today in ${translate(m[1])}: ${m[2]}`], eventPattern],
  city_places: [eventPattern],
  // First-week newcomer nudges (private.send_newcomer_nudges) reuse the trending_meetup kind.
  trending_meetup: [
    [/^가입 축하해요\. 처음 가기 편한 모임부터 모아 뒀어요\.$/, () => 'You’re in. We saved the easiest meetups to start with.'],
    [/^이번 주 모임이 올라왔어요\. (.+), 아직 자리 있어요\.$/, m => `This week’s meetups are up. “${m[1]}” still has room.`],
    [/^이번 주말엔 처음 오는 분 반기는 모임이 (?:(한|두|세|네) 곳|(\d+)곳) 있어요\.$/, m => {
      const count = m[1] ? '한두세네'.indexOf(m[1]) + 1 : Number(m[2]);
      return count === 1 ? 'One meetup this weekend welcomes first-timers.'
        : `${['', '', 'Two', 'Three', 'Four'][count] ?? count} meetups this weekend welcome first-timers.`;
    }],
    [/^벌써 일주일이네요\. 다음 주 모임도 열렸어요\.$/, () => 'One week in already. Next week’s meetups are open.'],
    [/^첫 모임 어땠어요\? 다음 주에도 같은 호스트 모임이 있어요\.$/, () => 'How was your first meetup? The same host has one next week too.'],
  ],
  trending_hashtag: [[/^(?:요즘 관심이 모이는 주제예요\.?|요즘 뜨는 해시태그 ·)\s*(#[\p{L}\p{M}\p{N}_-]{1,64})$/u, m => `Trending near you: ${m[1]}`]],
  like_summary: [
    [/^(.+)님 외 (\d+)명이 내 (글|댓글)을 좋아해요\.$/, m => `${m[1]} and ${m[2]} ${m[2] === '1' ? 'other' : 'others'} liked your ${m[3] === '글' ? 'post' : 'comment'}.`],
    [/^(.+)님이 내 (글|댓글)을 좋아해요\.$/, m => `${m[1]} liked your ${m[2] === '글' ? 'post' : 'comment'}.`],
  ],
  message_reaction: [[/^(.+)님이 내 메시지에 공감했어요\.$/, m => `${m[1]} loved your message.`]],
  // Push previews written by claim_push_notifications: "<sender>: <text>".
  message: [
    [/^(.+): 사진을 보냈어요\.$/, m => `${m[1]}: Sent a photo.`],
    [/^(.+): 위치를 보냈어요\.$/, m => `${m[1]}: Shared a location.`],
  ],
  // Reply to a member's import request: 20261104232000_place_suggestions.sql.
  place_suggestion_added: [[/^요청하신 ‘(.+)’, 글링 지도에 올리고 저장해 뒀어요\.$/, m => `“${m[1]}”, the place you asked for, is on the gling map now. We saved it for you.`]],
  // Reply to a member's receipt price: 20261208120000_service_price_reports.sql (rejection reasons from the admin queue).
  service_price_reviewed: [
    [/^보내 주신 ‘(.+)’ 영수증 가격을 비교 창에 넣었어요\.$/, m => `The price from your receipt for “${m[1]}” is in the compare view now.`],
    [/^보내 주신 ‘(.+)’ 영수증은 이번에 반영하지 못했어요\. (.+)$/, m => `We couldn't use your receipt for “${m[1]}” this time. ${({ '영수증이 흐려요': 'The receipt is blurry.', '금액이 달라요': "The amount doesn't match.", '다른 비즈니스예요': "It's from a different business.", '카드번호가 보여요': 'The card number is visible.' } as Record<string, string>)[m[2]] ?? ''}`.trim()],
    // A business that was not on the list (20261209120000_service_business_reports.sql).
    [/^알려 주신 ‘(.+)’ 비즈니스를 비교 창에 넣었어요\.$/, m => `“${m[1]}”, the business you told us about, is in the compare view now.`],
    [/^알려 주신 ‘(.+)’ 비즈니스는 이번에 넣지 못했어요\. (.+)$/, m => `We couldn't add “${m[1]}” this time. ${({ '이미 있는 비즈니스예요': "It's already on the list.", '근거를 확인할 수 없어요': "We couldn't check the price.", '금액이 달라요': "The amount doesn't match.", '카드번호가 보여요': 'The card number is visible.' } as Record<string, string>)[m[2]] ?? ''}`.trim()],
  ],
  admin_digest: [
    [/^새로 가입한 사람 (\d+)명, 운영 모임 참여 신청 (\d+)건이 있어요\.$/, m => `${m[1]} new ${m[1] === '1' ? 'member' : 'members'} and ${m[2]} ${m[2] === '1' ? 'request' : 'requests'} to join Gling-run meetups.`],
    [/^새로 가입한 사람이 (\d+)명 있어요\.$/, m => `${m[1]} new ${m[1] === '1' ? 'member' : 'members'} joined.`],
    [/^운영 모임 참여 신청이 (\d+)건 있어요\.$/, m => `${m[1]} new ${m[1] === '1' ? 'request' : 'requests'} to join Gling-run meetups.`],
  ],
  admin_meetup_request: [[/^(.+)님이 운영 모임 「(.+)」에 참여를 신청했어요\.$/, m => `${m[1]} asked to join the Gling-run meetup “${m[2]}”.`]],
  admin_signup: [[/^(.+?)님이 (.+)에 새로 가입했어요\.$/, (m, translate) => `${m[1]} just joined in ${translate(m[2])}.`]],
  admin_multiacct: [[/^같은 IP로 (\d+)개 계정이 접속했어요\. 관리자 화면에서 확인해 주세요\.$/, m => `${m[1]} accounts signed in from the same IP. Check the admin dashboard.`]],
  admin_security: [[/^최근 10분 동안 요청이 (\d+)건 들어왔어요\. 관리자 화면에서 확인해 주세요\.$/, m => `${m[1]} requests from one account in the last 10 minutes. Check the admin dashboard.`]],
};

// Copy of the 2026-11 notification tune (contract.json). The older patterns above stay for rows stored before it.
const TUNED_PATTERNS: Record<string, Pattern[]> = {
  message: [[/^(.+)님이 메시지를 보냈어요\.$/, m => `${m[1]} sent you a message.`]],
  meetup_request: [[/^(.+?)님이 (.+) 모임에 같이 가고 싶대요\.$/, m => `${m[1]} wants to join “${m[2]}”.`]],
  interest_post: [[/^#(.+?)에 새 글이 올라왔어요\. ‘(.+)’$/, m => `New post in #${m[1]}: “${m[2]}”`]],
  nearby_meetup: [[/^(.+?)에 새 모임이 생겼어요\. ‘(.+)’$/, (m, translate) => `New meetup in ${translate(m[1])}: “${m[2]}”`]],
  saved_merchant_post: [[/^(.+)에 새 소식이 올라왔어요\.$/, m => `${m[1]} posted an update.`]],
  trending_hashtag: [[/^요즘 (#[\p{L}\p{M}\p{N}_-]{1,64}) 글이 많이 올라와요\.$/u, m => `${m[1]} is getting a lot of posts lately.`]],
  meetup_review_request: [[/^(.+) 모임 잘 다녀왔어요\? 같이 간 분들 후기 남겨 주세요\.$/, m => `How was “${m[1]}”? Leave a review for the people you went with.`]],
  // The server keeps the kind meetup_cancelled for both; the body says which.
  meetup_cancelled: [
    [/^(.+) 모임이 취소됐어요\.$/, m => `“${m[1]}” was cancelled.`],
    [/^(.+) 모임 모집이 끝났어요\.$/, m => `Sign-ups for “${m[1]}” are closed.`],
  ],
  weekly_ranking: [[/^이번 주 (.+?)에서 제일 많이 읽은 글이에요\. ‘(.+)’$/, (m, translate) => `This week’s most-read post in ${translate(m[1])}: “${m[2]}”`]],
  meetup_approved: [[/^(.+) 모임에 같이 가게 됐어요\. 채팅방에 인사 한마디 남겨 보세요\.$/, m => `You’re going to “${m[1]}”. Say hello in the group chat.`]],
  merchant_review_received: [[/^(.+)에 새 후기가 올라왔어요\.$/, m => `${m[1]} got a new review.`]],
  live_bubble_accepted: [[/^(.+)님이 대화 신청을 수락했어요\. 지금 말 걸어 보세요\.$/, m => `${m[1]} accepted your chat request. You can chat now.`]],
  city_new_posts: [[/^‘(.+)’ 말고도 (\d+)개 더 올라왔어요\.$/, m => `“${m[1]}” and ${m[2]} more.`]],
  live_bubble_nearby: [[/^지금 (.+?)에 말풍선이 떴어요\. ‘(.+)’$/, (m, translate) => `A bubble just popped up in ${translate(m[1])}: “${m[2]}”`]],
};

// Server bodies keep 24-hour text: stored rows, pushes and 1.4.7's English patterns above read it. Only the Korean inbox shows the app's clock.
const SERVER_CLOCK = /^(.+)(\d{2}):(\d{2})(에 시작해요\. \(모임 (?:장소 기준|현지 시간)\)| · 모임 (?:장소 기준|현지 시간)\)| \(모임 현지 시간\))$/;
const FESTIVAL_CLOCK = /^(.+(?:공연이에요|경기예요|행사예요)\. \d{1,2}월 \d{1,2}일 )(\d{2}):(\d{2})(, .+)$/;
// The server wrote a sign-in on an unknown device two ways (new_login / new_device in private.flush_account_security_logins)
// until 20261113210000 made them one sentence (QA E31-1). Rows stored before keep the old text, so the inbox still shows it as one alert; ui-en gives both the same English.
export const NEW_SIGN_IN = '새 기기 또는 브라우저에서 로그인했어요. 본인이 아니라면 계정 설정을 확인해 주세요.';
export const OTHER_SIGN_IN = '새 로그인이 확인됐어요. 본인이 아니라면 계정 설정을 확인해 주세요.';
export function koreanNotificationBody(item: { kind: string; body: string }) {
  if (item.kind === 'account_security' && item.body === OTHER_SIGN_IN) return NEW_SIGN_IN;
  // A member's own words (chat previews, host notices) are never rewritten.
  const match = item.kind === 'message' ? null : SERVER_CLOCK.exec(item.body) ?? FESTIVAL_CLOCK.exec(item.body);
  return match ? `${match[1]}${new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(Date.UTC(2000, 0, 1, Number(match[2]), Number(match[3])))}${match[4]}` : item.body;
}

// English inbox copy for server-written Korean bodies; stored rows (and routing above) keep the Korean text.
export function englishNotificationBody(item: { kind: string; body: string }, translate: Translate = same, actorName?: string) {
  if (item.kind === 'message_reaction' && actorName) return `${actorName} loved your message.`;
  for (const [pattern, render] of [...(NOTIFICATION_PATTERNS[item.kind] ?? []), ...(TUNED_PATTERNS[item.kind] ?? [])]) {
    const match = pattern.exec(item.body);
    const text = match && render(match, translate);
    if (text) return text;
  }
  return translate(item.body);
}
