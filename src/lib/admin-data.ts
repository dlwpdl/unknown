import type { SupabaseClient } from '@supabase/supabase-js';

import type { AdminSection, ReportStatus } from '@/lib/admin';
import { referencedUserIds } from '@/lib/admin-labels';
import { MOCK_POSTS } from '@/lib/mock';
import type { AdminClientError, AdminPostFields, AdminPostPatch, AdminTrendingConfig, AdminTrendingState } from '@/lib/admin-trending';

export const ADMIN_PAGE_SIZE = 50;

export type AdminProfile = {
  id: string;
  nickname: string;
  city_id: string | null;
  neighborhood: string | null;
  bio: string | null;
  verification_level: number;
  account_status: 'active' | 'suspended' | 'deleted' | 'reactivation_pending';
  account_status_note: string | null;
  deleted_at: string | null;
  created_at: string;
};

export type AdminPost = {
  id: string;
  author_id: string;
  city_id: string;
  title: string;
  body: string;
  status: 'published' | 'removed';
  created_at: string;
  view_count: number;
  like_count: number;
  save_count: number;
  hashtags: string[] | null;
  deleted_at: string | null;
};

export type AdminComment = {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  deleted_at: string | null;
  created_at: string;
};

export type AdminConversation = {
  id: string;
  user_low_id: string | null;
  user_high_id: string | null;
  group_post_id?: string | null;
  created_at: string;
};

export type AdminMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

export type AdminReport = {
  id: string;
  reporter_id: string;
  reported_user_id: string;
  target_type: 'user' | 'post' | 'comment' | 'message' | 'merchant_review' | 'merchant_review_reply' | 'meetup_review' | 'manner_review' | 'meetup_attendance';
  target_id: string;
  reason_code: string;
  details: string | null;
  status: ReportStatus;
  created_at: string;
  resolved_at: string | null;
  source?: 'report' | 'block';
  blocked_at?: string | null;
  evidence?: { title?: string; body?: string | null; nickname?: string; image_paths?: string[]; created_at?: string;
    merchant_id?: string; merchant_name?: string; score?: number; status?: string; updated_at?: string; author_id?: string } | null;
};

export type AdminModerationAction = {
  id: string;
  report_id: string;
  actor_id: string;
  action: 'dismissed' | 'warned' | 'blocked' | 'hidden';
  note: string | null;
  created_at: string;
};

export type AdminSafetyTargetType = 'post' | 'comment' | 'message' | 'chilling_profile' | 'chilling_application' | 'merchant_review' | 'merchant_review_reply' | 'meetup_review' | 'manner_review' | 'meetup_attendance';

export type AdminSafetyReview = {
  id: number;
  target_type: AdminSafetyTargetType;
  target_id: string;
  status: 'pending' | 'processing' | 'reviewed' | 'failed';
  risk_score: number | null;
  risk_level: 'low' | 'medium' | 'high' | 'critical' | null;
  risk_reasons: string[];
  attempts: number;
  last_error: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type AdminCounts = {
  alertsOpen: number;
  reports: number;
  openReports: number;
  profiles: number;
  posts: number;
  messages: number;
  safetyPending: number;
  safetyHigh: number;
};

/** 24시간 전 시점과 지금을 함께 담는다. 지표 옆 "▲ 2 · 24시간 전 5" 표기에 쓴다. */
export type AdminCountDelta = { now: number; before: number };
export type AdminCountDeltas = Partial<Record<'openReports' | 'alertsOpen' | 'safetyPending' | 'safetyHigh' | 'profiles' | 'posts' | 'messages', AdminCountDelta>>;

export type AdminSafetyAlert = {
  id: number;
  kind: 'keyword';
  target_type: AdminSafetyTargetType;
  target_id: string;
  author_id: string;
  conversation_id: string | null;
  category: string;
  severity: 'medium' | 'high' | 'critical';
  matched_terms: string[];
  excerpt: string;
  status: 'open' | 'reviewed' | 'dismissed' | 'escalated';
  note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export type AdminSharedSessionUser = { id: string; nickname: string; account_type: string; last_seen: string; comments: number; posts: number };
export type AdminSharedSessionGroup = { ip: string; user_agent: string | null; same_device: boolean; user_count: number; first_seen: string; last_seen: string; users: AdminSharedSessionUser[] };

/** Numbers only, operated characters and staff/test accounts left out (get_admin_real_people). */
export type AdminRealPeople = {
  generatedAt: string;
  members: number;
  visitDays: { none: number; one: number; twoToThree: number; fourToSeven: number; eightToFourteen: number; fifteenPlus: number };
  weekFour: { eligible: number; returned: number };
  signups: { total: number; onTheirOwn: number };
  replyWeeks: { week: string; posts: number; replied: number; medianMinutes: number | null; due: number; unanswered: number }[];
};

export type AdminDashboardData = {
  counts: AdminCounts;
  deltas?: AdminCountDeltas;
  /** Missing when the server has not been updated yet; the overview says so instead of blocking the console. */
  realPeople?: AdminRealPeople;
  sharedSessions: AdminSharedSessionGroup[];
  safetyAlerts: AdminSafetyAlert[];
  profiles: AdminProfile[];
  posts: AdminPost[];
  /** 최신 50건 밖이라 목록에는 없지만, 모임 대화 이름표에 필요한 글. */
  contextPosts?: AdminPost[];
  conversations: AdminConversation[];
  messages: AdminMessage[];
  reports: AdminReport[];
  moderationActions: AdminModerationAction[];
  safetyReviews: AdminSafetyReview[];
};

export type AdminUserActivity = {
  profile: AdminProfile;
  posts: AdminPost[];
  comments: AdminComment[];
  conversations: AdminConversation[];
  messages: AdminMessage[];
  reports: AdminReport[];
};

export type AdminSectionPage = (
  | { section: 'safety'; rows: AdminSafetyReview[] }
  | { section: 'alerts'; rows: AdminSafetyAlert[] }
  | { section: 'reports'; rows: AdminReport[] }
  | { section: 'users'; rows: AdminProfile[] }
  | { section: 'posts'; rows: AdminPost[] }
  | { section: 'conversations'; rows: AdminConversation[]; contextPosts: AdminPost[] }
) & { profiles?: AdminProfile[] };

export function getLocalAdminDashboard(): AdminDashboardData {
  const profiles = [...new Map(MOCK_POSTS.map(({ author }) => [author.id, author])).values()].map(
    (author, index): AdminProfile => ({
      id: author.id,
      nickname: author.nickname,
      city_id: 'vancouver',
      neighborhood: author.neighborhood ?? null,
      bio: null,
      verification_level: author.trustLevel ?? (author.verified ? 2 : 1),
      account_status: 'active',
      account_status_note: null,
      deleted_at: null,
      created_at: new Date(Date.UTC(2026, 7, 26, 16, index)).toISOString(),
    }),
  );
  const posts = MOCK_POSTS.map(
    (post, index): AdminPost => ({
      id: post.id,
      author_id: post.author.id,
      city_id: post.cityId,
      title: post.title,
      body: post.body,
      status: 'published',
      view_count: post.views ?? 0,
      like_count: post.likes ?? 0,
      save_count: post.saves ?? 0,
      hashtags: post.hashtags ?? null,
      deleted_at: null,
      created_at: new Date(Date.UTC(2026, 7, 26, 18 - index)).toISOString(),
    }),
  );

  return {
    sharedSessions: [],
    safetyAlerts: [],
    counts: {
      alertsOpen: 0, reports: 0, openReports: 0, profiles: profiles.length, posts: posts.length, messages: 0, safetyPending: 0, safetyHigh: 0 },
    profiles,
    posts,
    conversations: [],
    messages: [],
    reports: [],
    moderationActions: [],
    safetyReviews: [],
  };
}

export function getLocalAdminUserActivity(data: AdminDashboardData, userId: string): AdminUserActivity | null {
  const profile = data.profiles.find(({ id }) => id === userId);
  if (!profile) return null;
  const conversations = data.conversations.filter(
    ({ id, user_low_id, user_high_id, group_post_id }) => user_low_id === userId || user_high_id === userId
      || data.posts.some((post) => post.id === group_post_id && post.author_id === userId)
      || data.messages.some((message) => message.conversation_id === id && message.sender_id === userId),
  );
  const conversationIds = new Set(conversations.map(({ id }) => id));
  return {
    profile,
    posts: data.posts.filter(({ author_id }) => author_id === userId),
    comments: [],
    conversations,
    messages: data.messages.filter(({ conversation_id }) => conversationIds.has(conversation_id)),
    reports: data.reports.filter(({ reported_user_id }) => reported_user_id === userId),
  };
}

function dataOrThrow<T>(result: { data: T | null; error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
  if (result.data == null) throw new Error('ADMIN_DATA_MISSING');
  return result.data;
}

const PROFILE_LOOKUP_CHUNK = 40; // PostgREST GET URL 길이를 넘기지 않기 위한 묶음 크기.

async function loadRowsByIds<T>(client: SupabaseClient, table: 'profiles' | 'posts', ids: string[]): Promise<T[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return [];
  const rows: T[] = [];
  for (let index = 0; index < unique.length; index += PROFILE_LOOKUP_CHUNK) {
    const chunk = unique.slice(index, index + PROFILE_LOOKUP_CHUNK);
    const result = await client.from(table).select('*').in('id', chunk);
    rows.push(...dataOrThrow<T[]>(result));
  }
  return rows;
}

export const loadAdminProfilesByIds = (client: SupabaseClient, ids: string[]) => loadRowsByIds<AdminProfile>(client, 'profiles', ids);

export async function logAdminAccess(
  client: SupabaseClient,
  scope: string,
  subjectUserId: string | null = null,
  resourceId: string | null = null,
) {
  const { error } = await client.rpc('log_admin_access', {
    scope,
    subject_user_id: subjectUserId,
    resource_id: resourceId,
  });
  if (error) throw new Error(error.message);
}

export async function loadAdminSharedSessions(client: SupabaseClient, days = 30): Promise<AdminSharedSessionGroup[]> {
  const result = await client.rpc('get_admin_shared_sessions', { p_days: days });
  if (result.error) throw result.error;
  return ((result.data as { groups?: AdminSharedSessionGroup[] } | null)?.groups ?? []);
}

export async function loadAdminDashboard(client: SupabaseClient): Promise<AdminDashboardData> {
  await logAdminAccess(client, 'dashboard');
  const sharedSessions = loadAdminSharedSessions(client).catch(() => [] as AdminSharedSessionGroup[]);
  const realPeople = Promise.resolve(client.rpc('get_admin_real_people')).then(({ data, error }) => error ? undefined : data as AdminRealPeople, () => undefined);

  const [reports, profiles, posts, conversations, messages, actions, safety, reportCount, openCount, profileCount, postCount, messageCount, safetyPending, safetyHigh] =
    await Promise.all([
      client.from('reports').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('profiles').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('posts').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('conversations').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('messages').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('moderation_actions').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('safety_review_queue').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE),
      client.from('reports').select('*', { count: 'exact', head: true }),
      client.from('reports').select('*', { count: 'exact', head: true }).eq('status', 'open'),
      client.from('profiles').select('*', { count: 'exact', head: true }),
      client.from('posts').select('*', { count: 'exact', head: true }),
      client.from('messages').select('*', { count: 'exact', head: true }),
      client.from('safety_review_queue').select('*', { count: 'exact', head: true }).in('status', ['pending', 'processing', 'failed']),
      client.from('safety_review_queue').select('*', { count: 'exact', head: true }).in('risk_level', ['high', 'critical']),
    ]);
  const alerts = await client.from('safety_alerts').select('*').order('created_at', { ascending: false }).limit(ADMIN_PAGE_SIZE);
  const alertsOpen = await client.from('safety_alerts').select('*', { count: 'exact', head: true }).eq('status', 'open');

  const loadedProfiles = dataOrThrow<AdminProfile[]>(profiles);
  const loadedReports = dataOrThrow<AdminReport[]>(reports);
  const loadedPosts = dataOrThrow<AdminPost[]>(posts);
  const loadedConversations = dataOrThrow<AdminConversation[]>(conversations);
  const loadedMessages = dataOrThrow<AdminMessage[]>(messages);
  const loadedAlerts = dataOrThrow<AdminSafetyAlert[]>(alerts);
  const loadedActions = dataOrThrow<AdminModerationAction[]>(actions);

  const knownProfiles = new Set(loadedProfiles.map((profile) => profile.id));
  const namedProfiles = await loadAdminProfilesByIds(client, referencedUserIds({
    reports: loadedReports,
    posts: loadedPosts,
    messages: loadedMessages,
    conversations: loadedConversations,
    alerts: loadedAlerts,
    actions: loadedActions,
  }).filter((id) => !knownProfiles.has(id)));

  const knownPosts = new Set(loadedPosts.map((post) => post.id));
  const contextPosts = await loadRowsByIds<AdminPost>(client, 'posts', loadedConversations
    .map((conversation) => conversation.group_post_id)
    .filter((id): id is string => !!id && !knownPosts.has(id)));

  // 24시간 전 비교는 실패해도 콘솔 전체를 막지 않는다(지표 옆 표기만 생략된다).
  let deltas: AdminCountDeltas | undefined;
  try {
    const result = await client.rpc('get_admin_count_deltas');
    if (!result.error) deltas = result.data as AdminCountDeltas;
  } catch {
    deltas = undefined;
  }

  return {
    counts: {
      alertsOpen: alertsOpen.count ?? 0,
      reports: reportCount.count ?? 0,
      openReports: openCount.count ?? 0,
      profiles: profileCount.count ?? 0,
      posts: postCount.count ?? 0,
      messages: messageCount.count ?? 0,
      safetyPending: safetyPending.count ?? 0,
      safetyHigh: safetyHigh.count ?? 0,
    },
    deltas,
    realPeople: await realPeople,
    sharedSessions: await sharedSessions,
    safetyAlerts: loadedAlerts,
    reports: loadedReports,
    profiles: [...loadedProfiles, ...namedProfiles],
    posts: loadedPosts,
    contextPosts,
    conversations: loadedConversations,
    messages: loadedMessages,
    moderationActions: loadedActions,
    safetyReviews: dataOrThrow<AdminSafetyReview[]>(safety),
  };
}

export async function loadMoreAdminData(
  client: SupabaseClient,
  section: Exclude<AdminSection, 'overview' | 'analytics' | 'webshops' | 'ticketmaster' | 'merchants' | 'creators' | 'campaigns' | 'benefits' | 'meetups' | 'quests' | 'trending' | 'errors'>,
  offset: number,
): Promise<AdminSectionPage> {
  await logAdminAccess(client, section);
  const last = offset + ADMIN_PAGE_SIZE - 1;

  if (section === 'alerts') {
    const result = await client.from('safety_alerts').select('*').order('created_at', { ascending: false }).range(offset, last);
    const rows = dataOrThrow<AdminSafetyAlert[]>(result);
    return { section, rows, profiles: await loadAdminProfilesByIds(client, referencedUserIds({ alerts: rows })) };
  }
  if (section === 'safety') {
    const result = await client.from('safety_review_queue').select('*').order('created_at', { ascending: false }).range(offset, last);
    return { section, rows: dataOrThrow<AdminSafetyReview[]>(result) };
  }

  if (section === 'reports') {
    const result = await client.from('reports').select('*').order('created_at', { ascending: false }).range(offset, last);
    const rows = dataOrThrow<AdminReport[]>(result);
    return { section, rows, profiles: await loadAdminProfilesByIds(client, referencedUserIds({ reports: rows })) };
  }
  if (section === 'users') {
    const result = await client.from('profiles').select('*').order('created_at', { ascending: false }).range(offset, last);
    return { section, rows: dataOrThrow<AdminProfile[]>(result) };
  }
  if (section === 'posts') {
    const result = await client.from('posts').select('*').order('created_at', { ascending: false }).range(offset, last);
    const rows = dataOrThrow<AdminPost[]>(result);
    return { section, rows, profiles: await loadAdminProfilesByIds(client, referencedUserIds({ posts: rows })) };
  }

  const result = await client.from('conversations').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, last);
  const rows = dataOrThrow<AdminConversation[]>(result);
  return { section, rows, profiles: await loadAdminProfilesByIds(client, referencedUserIds({ conversations: rows })),
    contextPosts: await loadRowsByIds<AdminPost>(client, 'posts', rows.map(row => row.group_post_id).filter((id): id is string => !!id)) };
}

export async function moderateAdminReport(
  client: SupabaseClient,
  reportId: string,
  action: AdminModerationAction['action'],
  note: string,
) {
  const { error } = await client.rpc('moderate_report', {
    p_report_id: reportId,
    p_action: action,
    p_note: note.trim() || null,
  });
  if (error) throw new Error(error.message);
}

export async function setAdminAccountStatus(
  client: SupabaseClient,
  userId: string,
  status: 'active' | 'suspended' | 'reactivation_pending',
  note = '',
) {
  const { error } = await client.rpc('set_account_status', {
    p_user_id: userId,
    p_status: status,
    p_note: note.trim() || null,
  });
  if (error) throw new Error(error.message);
}

// 신뢰 단계(1~3)는 배지·노출 판단에만 쓰인다. 실명인증 결과가 아니며 변경은 감사 로그에 남는다.
export async function setAdminVerificationLevel(client: SupabaseClient, userId: string, level: 1 | 2 | 3) {
  const { error } = await client.rpc('set_admin_verification_level', { p_user_id: userId, p_level: level });
  if (error) throw new Error(error.message);
}

export async function resolveAdminSafetyAlert(client: SupabaseClient, alertId: number, status: AdminSafetyAlert['status'], note?: string) {
  const result = await client.rpc('resolve_admin_safety_alert', { p_alert_id: alertId, p_status: status, p_note: note ?? null });
  if (result.error) throw result.error;
}

export async function loadAdminChillingContent(client: SupabaseClient, targetType: 'chilling_profile' | 'chilling_application', targetId: string): Promise<{ authorId: string; text: string } | null> {
  const result = await client.rpc('get_admin_chilling_content', { p_target_type: targetType, p_target_id: targetId });
  if (result.error) throw result.error;
  return result.data;
}

export type AdminMerchantReviewContent = {
  authorId: string; reviewKind: 'usage' | 'employment'; text: string; merchantId: string; merchantName: string; score: number; body: string | null;
  status: 'published' | 'removed'; createdAt: string; updatedAt: string;
  receiptPath: string | null; receiptStatus: 'none' | 'pending' | 'verified' | 'rejected'; receiptReviewedAt: string | null; receiptReviewNote: string | null;
};
export async function loadAdminMerchantReviewContent(client: SupabaseClient, targetId: string): Promise<AdminMerchantReviewContent | null> {
  const result = await client.rpc('get_admin_merchant_review_content', { p_target_id: targetId });
  if (result.error) throw result.error;
  return result.data;
}
export type AdminMerchantReviewReplyContent = {
  authorId: string; nickname: string; text: string; merchantId: string; merchantName: string; reviewId: string;
  body: string; status: 'published' | 'removed'; createdAt: string; updatedAt: string;
};
export async function loadAdminMerchantReviewReplyContent(client: SupabaseClient, targetId: string): Promise<AdminMerchantReviewReplyContent | null> {
  const result = await client.rpc('get_admin_merchant_review_reply_content', { p_target_id: targetId });
  if (result.error) throw result.error;
  return result.data;
}
// 렌트 신뢰: posts three people reported (held until an admin decides) and room check photos waiting for review.
export type AdminHeldListing = {
  id: string; title: string; body: string; category: 'housing' | 'jobs' | 'used'; cityId: string; price: number | null;
  authorId: string; nickname: string; heldAt: string; authorFraudCount: number;
  reports: { reason: string; details: string | null; createdAt: string }[];
};
export type AdminListingPhotoCheck = { postId: string; title: string; cityId: string; price: number | null; authorId: string; nickname: string; photoPath: string; submittedAt: string };
export async function loadAdminHeldListings(client: SupabaseClient): Promise<AdminHeldListing[]> {
  return dataOrThrow<AdminHeldListing[]>(await client.rpc('get_admin_held_listings'));
}
export async function resolveAdminHeldListing(client: SupabaseClient, postId: string, action: 'restore' | 'remove' | 'fraud') {
  const result = await client.rpc('resolve_held_listing', { p_post_id: postId, p_action: action });
  if (result.error) throw new Error(result.error.message);
}
export async function loadAdminListingPhotoChecks(client: SupabaseClient): Promise<AdminListingPhotoCheck[]> {
  return dataOrThrow<AdminListingPhotoCheck[]>(await client.rpc('get_admin_listing_photo_checks'));
}
// Every open is logged on the server (storage policy), and the link lasts five minutes.
export async function loadAdminListingCheckUrl(client: SupabaseClient, path: string): Promise<string> {
  const result = await client.storage.from('listing-checks').createSignedUrl(path, 300);
  if (result.error) throw result.error;
  if (!result.data?.signedUrl) throw new Error('LISTING_CHECK_UNAVAILABLE');
  return result.data.signedUrl;
}
export async function reviewAdminListingPhotoCheck(client: SupabaseClient, postId: string, verified: boolean) {
  const result = await client.rpc('review_listing_photo_check', { p_post_id: postId, p_verified: verified });
  if (result.error) throw new Error(result.error.message);
}

// 생활 서비스 가격 제보 (20261208120000_service_price_reports.sql): the sender stays hidden; every receipt open is logged.
// A business not on the list (20261209130000) has no serviceId, a name and place, and a photo or an evidence link.
export type AdminServicePriceReport = { id: string; cityId: string; serviceId: string | null; serviceName: string | null; sub: string; item: string; unit: string;
  price: number; tax: 'included' | 'extra'; paidOn: string; photoPath: string | null; createdAt: string; current: number | null; senderApproved: number;
  businessName: string | null; place: string | null; evidenceUrl: string | null };
export async function loadAdminServicePriceReports(client: SupabaseClient): Promise<AdminServicePriceReport[]> {
  return dataOrThrow<AdminServicePriceReport[]>(await client.rpc('get_admin_service_price_reports'));
}
export async function loadAdminServiceReceiptUrl(client: SupabaseClient, path: string): Promise<string> {
  const result = await client.storage.from('service-price-receipts').createSignedUrl(path, 300);
  if (result.error) throw result.error;
  if (!result.data?.signedUrl) throw new Error('SERVICE_RECEIPT_UNAVAILABLE');
  return result.data.signedUrl;
}
export async function reviewAdminServicePriceReport(client: SupabaseClient, id: string, approve: boolean, note?: string) {
  const result = await client.rpc('review_admin_service_price_report', { p_id: id, p_approve: approve, p_note: note ?? null });
  if (result.error) throw new Error(result.error.message);
}

export async function loadAdminMerchantReceiptUrl(client: SupabaseClient, path: string): Promise<string> {
  const result = await client.storage.from('merchant-review-receipts').createSignedUrl(path, 300);
  if (result.error) throw result.error;
  if (!result.data?.signedUrl) throw new Error('MERCHANT_RECEIPT_UNAVAILABLE');
  return result.data.signedUrl;
}
export async function setAdminMerchantReviewReceipt(client: SupabaseClient, targetId: string, review: Pick<AdminMerchantReviewContent, 'receiptPath' | 'updatedAt'>, verified: boolean, note: string): Promise<AdminMerchantReviewContent> {
  const noteLength = Array.from(note.trim()).length;
  if (!review.receiptPath || noteLength < 5 || noteLength > 1000) throw new Error('MERCHANT_REVIEW_RECEIPT_CONFIRMATION_REQUIRED');
  const result = await client.rpc('set_admin_merchant_review_receipt', { p_target_id: targetId, p_receipt_path: review.receiptPath, p_updated_at: review.updatedAt, p_verified: verified, p_note: note.trim() });
  return dataOrThrow<AdminMerchantReviewContent>(result);
}
export async function loadAdminMerchantReceiptReviews(client: SupabaseClient, offset = 0): Promise<{ reviews: (AdminMerchantReviewContent & { id: string; nickname: string })[]; has_more: boolean }> {
  return dataOrThrow(await client.rpc('get_admin_merchant_receipt_reviews', { p_offset: offset }));
}

// Audited bundle (content, author identity as stored, session IPs, surrounding conversation) for a
// law-enforcement request. Returned as JSON so the admin can copy it into the formal reply.
export async function exportAdminSafetyEvidence(client: SupabaseClient, alertId: number): Promise<Record<string, unknown>> {
  const result = await client.rpc('export_admin_safety_evidence', { p_alert_id: alertId });
  if (result.error) throw result.error;
  return result.data as Record<string, unknown>;
}


export async function loadAdminTrending(client: SupabaseClient): Promise<AdminTrendingState> {
  const result = await client.rpc('get_admin_trending_config');
  if (result.error) throw result.error;
  return result.data as AdminTrendingState;
}

export async function saveAdminTrending(client: SupabaseClient, patch: Partial<AdminTrendingConfig>): Promise<AdminTrendingState> {
  const result = await client.rpc('set_admin_trending_config', { p_patch: patch });
  if (result.error) throw result.error;
  return result.data as AdminTrendingState;
}

export async function setAdminPostFields(client: SupabaseClient, postId: string, patch: AdminPostPatch): Promise<AdminPostFields> {
  const result = await client.rpc('set_admin_post_fields', { p_post_id: postId, p_patch: patch });
  if (result.error) throw result.error;
  return result.data as AdminPostFields;
}

export async function loadAdminClientErrors(client: SupabaseClient, includeResolved = false): Promise<AdminClientError[]> {
  const result = await client.rpc('get_admin_client_errors', { p_limit: 50, p_include_resolved: includeResolved });
  if (result.error) throw result.error;
  return result.data as AdminClientError[];
}

export async function resolveAdminClientError(client: SupabaseClient, id: number, resolved: boolean) {
  const result = await client.rpc('resolve_admin_client_error', { p_id: id, p_resolved: resolved });
  if (result.error) throw result.error;
}
