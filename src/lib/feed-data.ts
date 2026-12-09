import type { SupabaseClient } from '@supabase/supabase-js';
import { getLocale, tr } from '../i18n/index.ts';

import { thumbPathFor } from './image-upload.ts';
import { businessMediaUrl } from './business-media.ts';
import type { ListingStatus, Post, PostComment, PostKind, RoomPreview, TagSlug } from './types.ts';
import { isListingCategory, parseListingDetails } from './listing-details.ts';

export type PublicFeedRow = {
  id: string;
  city_id: string;
  title: string;
  body: string;
  hashtags: string[];
  image_paths: string[];
  room_preview: RoomPreview | null;
  created_at: string;
  like_count: number;
  view_count: number;
  comment_count: number;
  save_count: number;
  share_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  author_id: string;
  author_nickname: string;
  author_neighborhood: string | null;
  author_verification_level: number;
  tag_id: number;
  tag_slug: TagSlug;
  tag_label: string;
  tag_kind: 'post' | 'meetup';
  kind?: PostKind;
  listing_status?: ListingStatus | null;
  price?: number | string | null;
  expires_at?: string | null;
  bumped_at?: string | null;
  sort_at?: string;
  popularity_score?: number;
  ranking_as_of?: string;
};

export type PublicCommentRow = {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  like_count: number;
  liked_by_me: boolean;
  created_at: string;
  author_nickname: string;
  author_verification_level: number;
  business_id?: string | null;
  business_avatar_path?: string | null;
};

// Business comments arrive already masked (author_id/nickname are the business); this adds the storefront marker.
export const commentBusiness = (row: PublicCommentRow) => row.business_id
  ? { id: row.business_id, name: row.author_nickname, avatarUri: row.business_avatar_path?.startsWith(`business-profile/${row.business_id}/avatar/`) ? businessMediaUrl(row.business_avatar_path) : null }
  : undefined;

// 'area' (중고거래 동네별) loads like 'latest'; the app groups the loaded posts by neighborhood.
export type FeedSort = 'latest' | 'popular' | 'area';
export type FeedCursor = { createdAt: string; id: string; sortAt?: string; popularityScore?: number; rankingAsOf?: string };

type SignedImage = { url: string; expiresAt: number };
const signedImagesByClient = new WeakMap<object, Map<string, SignedImage>>();
const viewersBySignedUrl = new Map<string, Set<string>>();
let businessImageSession: { viewer: string; token: string } | null = null;
let businessImageSessionRevision = 0;
export function setBusinessImageSession(viewer: string | null, token: string | null) {
  businessImageSession = viewer && token ? { viewer, token } : null;
  businessImageSessionRevision++;
}

/**
 * The floating write button steps away while the list is read downward and comes back on the way up, so it never rests on a card's save,
 * ··· or 내 위치로 보기 button while someone reads past it (QA 2026-11-13 B8·H42-3). `turn` is the farthest point in the current direction;
 * moving back more than `slack` from it flips the button. The top of the list (and pull-to-refresh) always shows it.
 */
export type WriteFabScroll = { away: boolean; turn: number };
export function writeFabScroll(state: WriteFabScroll, offset: number, slack = 24): WriteFabScroll {
  if (offset <= 0) return { away: false, turn: 0 };
  if (state.away ? offset >= state.turn : offset <= state.turn) return { away: state.away, turn: offset };
  return Math.abs(offset - state.turn) > slack ? { away: !state.away, turn: offset } : state;
}

/** True while the top cards (first-steps, newcomer) still reach the floating write button, so its label would cover their text. */
export function writeFabOverIntro({ introHeight, offset, viewport, bottom, height }: { introHeight: number; offset: number; viewport: number; bottom: number; height: number }): boolean {
  return viewport > 0 && introHeight - Math.max(offset, 0) > viewport - bottom - height;
}

// Owner 2026-11-04 ('글 사이 줄'): in 오늘 '전체' the place row follows the second post, then festivals and places take turns
// every TODAY_ROW_EVERY posts. 4 is the ad cadence offset by two posts, so a turn never takes an ad's slot (and shifts if that cadence changes).
// A list too short for a row's first turn shows it under the last post, or under the empty state at index -1.
export const TODAY_ROW_EVERY = 4;
export type TodayRow = { kind: 'places' | 'festivals'; page: number };
export function todayRowsAfter(index: number, postCount: number, isAdSlot: (index: number) => boolean): TodayRow[] {
  const slot = (turn: number) => { let at = 1 + turn * TODAY_ROW_EVERY; while (isAdSlot(at)) at++; return at; };
  const row = (turn: number): TodayRow => ({ kind: turn % 2 ? 'festivals' : 'places', page: turn >> 1 });
  const rows: TodayRow[] = [];
  for (let turn = 0; slot(turn) <= index; turn++) if (slot(turn) === index) rows.push(row(turn));
  if (index === postCount - 1) for (const turn of [0, 1]) if (slot(turn) > index) rows.push(row(turn));
  return rows;
}

// Owner 2026-11-04 ('오늘 글 순서'): the post I just wrote stays first in 오늘 for ten minutes, whatever the sort or a refresh brings back.
export const JUST_POSTED_MS = 10 * 60_000;
export type JustPosted<T> = { post: T; at: number; viewer: string };
export function pinJustPosted<T extends { id: string }>(posts: readonly T[], pin: JustPosted<T> | null, viewer: string, now = Date.now()): readonly T[] {
  if (!pin || pin.viewer !== viewer || now - pin.at > JUST_POSTED_MS) return posts;
  return [posts.find(({ id }) => id === pin.post.id) ?? pin.post, ...posts.filter(({ id }) => id !== pin.post.id)];
}

// Owner 2026-10-25: 오늘 '전체' carries at most one business post per five; business hiring stays in 구인구직.
export function limitBusinessPosts<T extends { business?: unknown; tag: { slug: string } }>(posts: readonly T[]) {
  let sinceBusiness = 4;
  return posts.filter((post) => {
    if (!post.business) { sinceBusiness++; return true; }
    if (post.tag.slug === 'jobs' || sinceBusiness < 4) return false;
    sinceBusiness = 0;
    return true;
  });
}

export function appendUniquePosts<T extends { id: string }>(current: readonly T[], next: readonly T[]) {
  const ids = new Set(current.map(({ id }) => id));
  const added = next.filter(({ id }) => {
    if (ids.has(id)) return false;
    ids.add(id);
    return true;
  });
  return [...current, ...added];
}

export function getPostImageSource(
  post: Pick<Post, 'id' | 'imagePaths' | 'imageUris' | 'imageThumbs'>,
  viewerScope: string,
  variant: 'feed' | 'full' = 'feed',
  position = 0,
) {
  const path = post.imagePaths?.[position];
  const uri = variant === 'feed' ? post.imageThumbs?.[position] || post.imageUris?.[position] : post.imageUris?.[position];
  if (!uri) return undefined;
  const allowedViewers = viewersBySignedUrl.get(uri);
  if (allowedViewers && !allowedViewers.has(viewerScope)) return undefined;
  const protectedBusinessImage = path?.startsWith('business-post/') && path.split('/')[2] !== '0';
  const session = protectedBusinessImage ? businessImageSession : undefined;
  if (protectedBusinessImage && session?.viewer !== viewerScope) return undefined;
  const keyPath = variant === 'feed' && post.imageThumbs?.[position] ? thumbPathFor(path ?? '') : path;
  return { uri, cacheKey: `post-image:${viewerScope}:${keyPath ?? uri}`,
    ...(session ? { headers: { Authorization: `Bearer ${session.token}` } } : {}) };
}

export function groupJournalPosts(posts: readonly Post[]) {
  // 첫 페이지 안에서만 소개한다. 페이지 추가가 읽던 글을 위로 옮기지 않게 한다.
  const firstPage = posts.slice(0, 30);
  // Owner decision 2026-09-15: photos read like any other post, newest first. Only open meetups are pulled up.
  const featured = undefined as Post | undefined;
  const meetups = firstPage.filter((post) => post.room && !post.room.closed).slice(0, 2);
  const highlighted = new Set([featured?.id, ...meetups.map((post) => post.id)]);
  return { featured, meetups, remaining: posts.filter((post) => !highlighted.has(post.id)) };
}

export async function loadPublicFeed(
  client: SupabaseClient,
  cityId = 'vancouver',
  tagId: number | null = null,
  query: string | null = null,
  cursor: FeedCursor | null = null,
  options?: { viewerScope?: string; signal?: AbortSignal; sort?: FeedSort },
): Promise<Post[]> {
  // v2 orders by sort_at (bumped listings float) and hides closed/expired listings.
  const request = options?.sort === 'popular' ? client.rpc('get_public_popular_feed_page', {
    p_city_id: cityId,
    p_tag_id: tagId,
    p_before_score: cursor?.popularityScore ?? null,
    p_before_created: cursor?.createdAt ?? null,
    p_before_id: cursor?.id ?? null,
    p_as_of: cursor?.rankingAsOf ?? null,
    p_limit: 30,
  }) : client.rpc('get_public_feed_page_v2', {
    p_city_id: cityId,
    p_tag_id: tagId,
    p_query: query,
    p_before_sort: cursor?.sortAt ?? cursor?.createdAt ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: 30,
  });
  const feed = await (options?.signal ? request.abortSignal(options.signal) : request);
  if (feed.error) throw feed.error;
  const rows = (feed.data ?? []) as PublicFeedRow[];
  return hydratePublicPosts(client, mapPublicFeed(rows, []), options?.viewerScope);
}

// 프로필에서 여는 "이 사람이 쓴 글". 피드와 같은 행 형식이라 카드 매핑을 그대로 쓴다.
export async function loadAuthorPosts(
  client: SupabaseClient,
  authorId: string,
  cursor: FeedCursor | null = null,
  options?: { viewerScope?: string; signal?: AbortSignal },
): Promise<Post[]> {
  const request = client.rpc('get_public_author_posts', {
    p_author_id: authorId,
    p_before_created: cursor?.createdAt ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: 30,
  });
  const result = await (options?.signal ? request.abortSignal(options.signal) : request);
  if (result.error) throw result.error;
  const rows = (result.data ?? []) as PublicFeedRow[];
  return hydratePublicPosts(client, mapPublicFeed(rows, []), options?.viewerScope);
}

export async function loadPublicPost(client: SupabaseClient, postId: string): Promise<Post | null> {
  const feed = await client.rpc('get_public_post', { p_post_id: postId });
  if (feed.error) throw feed.error;
  const rows = (feed.data ?? []) as PublicFeedRow[];
  if (rows.length === 0) return null;
  const comments = await client.rpc('get_public_comments_page', {
    p_post_id: postId,
    p_before_created: null,
    p_before_id: null,
    p_limit: 30,
  });
  if (comments.error) throw comments.error;
  const [post] = await hydratePublicPosts(client, mapPublicFeed(rows, (comments.data ?? []) as PublicCommentRow[]));
  return post ?? null;
}

export type PublicMeetupContext = Pick<Post, 'id' | 'cityId' | 'title' | 'body'> & { room: RoomPreview; authorId: string };
export async function loadPublicMeetupContext(client: SupabaseClient, postId: string): Promise<PublicMeetupContext | null> {
  const result = await client.rpc('get_public_post', { p_post_id: postId });
  if (result.error) throw result.error;
  const rows = (result.data ?? []) as PublicFeedRow[], row = rows[0];
  if (!row?.room_preview) return null;
  if (rows.length !== 1 || row.id !== postId) throw new Error('INVALID_PUBLIC_MEETUP_CONTEXT');
  // The public RPC already masks business actors; this view needs no comments or media hydration.
  return { id: row.id, cityId: row.city_id, title: row.title, body: row.body, room: row.room_preview, authorId: row.author_id };
}

export function mapPublicFeed(
  rows: PublicFeedRow[],
  comments: PublicCommentRow[],
  now = Date.now(),
): Post[] {
  const commentsByPost = new Map<string, PostComment[]>();
  for (const comment of comments) {
    const list = commentsByPost.get(comment.post_id) ?? [];
    list.push({
      id: comment.id,
      authorId: comment.author_id,
      nickname: comment.author_nickname,
      body: comment.body,
      likes: comment.like_count,
      likedByMe: comment.liked_by_me,
      verified: comment.author_verification_level >= 2,
      trustLevel: comment.author_verification_level === 3 ? 3 : undefined,
      createdAt: comment.created_at,
      ...(comment.business_id ? { business: commentBusiness(comment) } : {}),
    });
    commentsByPost.set(comment.post_id, list);
  }

  return rows.map((row) => ({
    id: row.id,
    cityId: row.city_id,
    author: {
      id: row.author_id,
      nickname: row.room_preview ? row.room_preview.hostDisplayName || tr('모임 호스트') : row.author_nickname,
      neighborhood: row.room_preview ? undefined : row.author_neighborhood ?? undefined,
      verified: !row.room_preview && row.author_verification_level >= 2,
      trustLevel: !row.room_preview && row.author_verification_level === 3 ? 3 : undefined,
    },
    tag: { id: row.tag_id, slug: row.tag_slug, label: row.tag_label, kind: row.tag_kind },
    title: row.title,
    body: row.body,
    hashtags: row.hashtags,
    createdAtLabel: relativeTime(row.created_at, now),
    createdAt: row.created_at,
    likes: row.like_count,
    views: row.view_count,
    comments: row.comment_count,
    commentList: commentsByPost.get(row.id),
    saves: row.save_count,
    shares: row.share_count,
    likedByMe: row.liked_by_me,
    savedByMe: row.saved_by_me,
    imagePaths: row.image_paths,
    room: row.room_preview ?? undefined,
    kind: row.kind ?? 'story',
    listingStatus: row.listing_status ?? undefined,
    price: row.price == null ? null : Number(row.price),
    expiresAt: row.expires_at ?? null,
    bumpedAt: row.bumped_at ?? null,
    sortAt: row.sort_at ?? row.created_at,
    popularityScore: row.popularity_score,
    rankingAsOf: row.ranking_as_of,
  }));
}

// Members' photos on post cards (owner 2026-11-06 "사진 넣기"). The profiles and avatars rules already keep blocked members and guests out; those keep the first letter, as does any failed read.
// A meetup post shows the host's separate meetup identity, so it never gets their account photo. A business post replaces the author in hydratePublicPosts, which drops this.
const signedAvatars = new Map<string, SignedImage>();
// Each next page asked for the same authors' photo paths again; what this viewer already read is kept for the same 55 minutes as the signed URLs.
// Per client and per signed-in viewer like signedImagesByClient, so another account never reuses what the profiles rules let this one read.
const avatarPathsByClient = new WeakMap<object, Map<string, { path: string | null; expiresAt: number }>>();
export async function attachAuthorPhotos(client: SupabaseClient, posts: Post[]): Promise<Post[]> {
  try {
    const ids = [...new Set(posts.filter(post => !post.room).map(post => post.author.id))];
    if (!ids.length) return posts;
    // Guests may not read profiles, and that 401 reads as an expired session that opens the login sheet on launch.
    const session = (await client.auth.getSession()).data.session;
    if (!session) return posts;
    const known = avatarPathsByClient.get(client) ?? new Map<string, { path: string | null; expiresAt: number }>(), now = Date.now();
    avatarPathsByClient.set(client, known);
    const cacheKey = (id: string) => `${session.user.id}:${id}`;
    // The viewer's own row is always read so a photo they just changed shows on their next post.
    const unknown = ids.filter(id => id === session.user.id || (known.get(cacheKey(id))?.expiresAt ?? 0) <= now);
    if (unknown.length) {
      // Optional decoration: the public web blocks this read, and postgrest's default retries held the whole feed for 7 seconds.
      const profiles = await client.from('profiles').select('id,avatar_path').in('id', unknown).retry(false);
      if (profiles.error || !profiles.data) return posts;
      // An author the rules did not return (blocked, removed) is remembered as no photo, as the first letter shows today.
      const read = new Map((profiles.data as { id: string; avatar_path: string | null }[]).map(row => [row.id, row.avatar_path]));
      for (const id of unknown) known.set(cacheKey(id), { path: read.get(id) ?? null, expiresAt: now + 55 * 60_000 });
    }
    const rows = ids.map(id => ({ id, avatar_path: known.get(cacheKey(id))?.path ?? null }));
    const missing = [...new Set(rows.flatMap(row => row.avatar_path ? [row.avatar_path] : []))].filter(path => (signedAvatars.get(path)?.expiresAt ?? 0) <= now);
    if (missing.length) {
      const signed = await client.storage.from('avatars').createSignedUrls(missing, 3600);
      for (const { path, signedUrl } of signed.data ?? []) if (path && signedUrl) signedAvatars.set(path, { url: signedUrl, expiresAt: now + 55 * 60_000 });
    }
    const photos = new Map(rows.map(row => [row.id, row.avatar_path ? signedAvatars.get(row.avatar_path)?.url : undefined]));
    return posts.map(post => !post.room && photos.get(post.author.id) ? { ...post, author: { ...post.author, avatarUrl: photos.get(post.author.id) } } : post);
  } catch { return posts; }
}

export async function hydratePublicPosts(client: SupabaseClient, posts: Post[], viewerScope?: string): Promise<Post[]> {
  if (!posts.length) return [];
  if (posts.length > 50) throw new Error('BUSINESS_IDENTITY_READ_FAILED');
  const ids = [...new Set(posts.map(post => post.id))];
  // Author photos are read beside the images instead of after them; each post keeps only its avatarUrl from that read.
  const [images, response] = await Promise.all([
    Promise.all([attachSignedPostImages(client, posts, viewerScope), loadListingDetails(client, posts), attachAuthorPhotos(client, posts)])
      .then(([signed, details, photos]) => signed.map((post, index) => {
        // attachAuthorPhotos hands back the same post object unless it added a photo.
        const withDetails = details.has(post.id) ? { ...post, ...details.get(post.id) } : post;
        return photos[index] === posts[index] ? withDetails : { ...withDetails, author: { ...withDetails.author, avatarUrl: photos[index].author.avatarUrl } };
      })),
    client.rpc('get_public_post_businesses', { p_post_ids: ids }),
  ]);
  // Before this additive migration there are no explicitly attributed business posts.
  if (response.error?.code === 'PGRST202') return images;
  if (response.error) throw response.error;
  const rows = response.data as { post_id: string; business_id: string; business_name: string; avatar_path?: string | null }[];
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!Array.isArray(rows) || rows.length > ids.length || new Set(rows.map(row => row?.post_id)).size !== rows.length
    || rows.some(row => !row || !ids.includes(row.post_id) || typeof row.business_id !== 'string' || !uuid.test(row.business_id) || typeof row.business_name !== 'string' || !row.business_name.trim() || row.business_name.length > 200
      || (row.avatar_path != null && (typeof row.avatar_path !== 'string' || !row.avatar_path.startsWith(`business-profile/${row.business_id}/avatar/`) || !businessMediaUrl(row.avatar_path))))) throw new Error('BUSINESS_IDENTITY_READ_FAILED');
  const businesses = new Map(rows.map(row => [row.post_id, { id: row.business_id, name: row.business_name, avatarUri: row.avatar_path ? businessMediaUrl(row.avatar_path) : null }]));
  return images.map(post => {
    const business = businesses.get(post.id);
    return business ? { ...post, business, author: { id: business.id, nickname: business.name, verified: false } } : post;
  });
}

// 부동산·구인구직·중고거래 칸. Optional: before the migration, or on any read error, posts render from the body lead as before.
export async function loadListingDetails(client: SupabaseClient, posts: readonly Post[]): Promise<Map<string, Pick<Post, 'listingDetails' | 'photoCheckedAt'>>> {
  const listings = posts.filter(post => post.kind === 'listing' && isListingCategory(post.tag.slug));
  if (!listings.length) return new Map();
  const response = await client.rpc('get_public_post_listing_details', { p_post_ids: [...new Set(listings.map(post => post.id))] });
  if (response.error || !Array.isArray(response.data)) return new Map();
  const bodies = new Map(listings.map(post => [post.id, post.body]));
  const details = new Map<string, Pick<Post, 'listingDetails' | 'photoCheckedAt'>>();
  for (const row of response.data as { post_id?: unknown; details?: unknown; photo_checked_at?: unknown }[]) {
    const body = typeof row?.post_id === 'string' ? bodies.get(row.post_id) : undefined;
    const parsed = body == null ? null : parseListingDetails(row.details, body);
    // 사진 확인 is the review date only; anything that is not a date is dropped.
    const checked = typeof row.photo_checked_at === 'string' && !Number.isNaN(Date.parse(row.photo_checked_at)) ? row.photo_checked_at : undefined;
    if (parsed && parsed.type === listings.find(post => post.id === row.post_id)?.tag.slug) details.set(row.post_id as string, checked ? { listingDetails: parsed, photoCheckedAt: checked } : { listingDetails: parsed });
  }
  return details;
}

export async function attachSignedPostImages(client: SupabaseClient, posts: Post[], viewerScope?: string) {
  // 썸네일과 원본을 한 번에 서명한다. 목록은 썸네일, 상세는 원본을 쓴다.
  const allPaths = [...new Set(posts.flatMap(({ imagePaths }) => imagePaths ?? []))];
  const publicUrls = new Map(allPaths.flatMap(path => {
    const url = businessMediaUrl(path);
    return url ? [[path, url] as const] : [];
  }));
  if (allPaths.some(path => publicUrls.has(path) && path.startsWith('business-post/') && path.split('/')[2] !== '0')) {
    const revision = businessImageSessionRevision;
    const { data } = await client.auth.getSession();
    if (revision === businessImageSessionRevision) setBusinessImageSession(data.session?.user.id ?? null, data.session?.access_token ?? null);
  }
  const paths = [...new Set(allPaths.filter(path => !path.startsWith('business-post/') && !path.startsWith('business-profile/')).flatMap(path => [path, thumbPathFor(path)]))];
  if (!paths.length && publicUrls.size) return posts.map(post => ({ ...post,
    imageUris: post.imagePaths?.map(path => publicUrls.get(path) ?? ''),
    imageThumbs: post.imagePaths?.map(path => publicUrls.get(path) ?? '') }));
  if (paths.length === 0) return posts;
  const scope = viewerScope ?? await client.auth.getSession()
    .then(({ data }) => data.session?.user.id ?? 'guest')
    .catch(() => undefined);
  const now = Date.now();
  const cache = scope
    ? signedImagesByClient.get(client) ?? new Map<string, SignedImage>()
    : null;
  if (cache && !signedImagesByClient.has(client)) signedImagesByClient.set(client, cache);
  const cacheKey = (path: string) => `${scope}:${path}`;
  const urls = new Map(paths.flatMap((path) => {
    const cached = cache?.get(cacheKey(path));
    if (cached && cached.expiresAt > now) return [[path, cached.url] as const];
    if (cached) {
      cache?.delete(cacheKey(path));
      const viewers = viewersBySignedUrl.get(cached.url);
      if (scope) viewers?.delete(scope);
      if (viewers?.size === 0) viewersBySignedUrl.delete(cached.url);
    }
    return [];
  }));
  const missing = paths.filter((path) => !urls.has(path));
  if (missing.length > 0) {
    const signed = await client.storage.from('post-images').createSignedUrls(missing, 3600);
    if (!signed.error && signed.data) {
      for (const { path, signedUrl } of signed.data) {
        if (!path || !signedUrl) continue;
        urls.set(path, signedUrl);
        cache?.set(cacheKey(path), { url: signedUrl, expiresAt: now + 55 * 60_000 });
        if (scope) {
          const viewers = viewersBySignedUrl.get(signedUrl) ?? new Set<string>();
          viewers.add(scope);
          viewersBySignedUrl.set(signedUrl, viewers);
        }
      }
    }
  }
  return posts.map((post) => ({
    ...post,
    imageUris: post.imagePaths?.map((path) => publicUrls.get(path) ?? urls.get(path) ?? ''),
    imageThumbs: post.imagePaths?.map((path) => publicUrls.get(path) ?? urls.get(thumbPathFor(path)) ?? ''),
  }));
}

export function relativeTime(value: string, now: number = Date.now(), locale = getLocale()) {
  const english = locale === 'en-CA';
  const elapsedMinutes = Math.max(0, Math.floor((now - new Date(value).getTime()) / 60_000));
  if (elapsedMinutes < 1) return english ? 'Just now' : '방금';
  if (elapsedMinutes < 60) return english ? `${elapsedMinutes} ${elapsedMinutes === 1 ? 'minute' : 'minutes'} ago` : `${elapsedMinutes}분 전`;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 24) return english ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago` : `${hours}시간 전`;
  // Calendar days, not 24-hour blocks: something from the 13th is "2 days ago" on the 15th even when only 46 hours passed (QA A-noti-03).
  const day = (time: number) => { const date = new Date(time); return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime(); };
  const days = Math.max(1, Math.round((day(now) - day(new Date(value).getTime())) / 86_400_000));
  return english ? days === 1 ? 'Yesterday' : `${days} days ago` : days === 1 ? '어제' : `${days}일 전`;
}
