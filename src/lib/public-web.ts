import type { SupabaseClient } from '@supabase/supabase-js';
import { parseEventQuery, spotlightLocalEvents, type TicketmasterEvent } from '../../supabase/functions/_shared/ticketmaster.ts';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function publicMerchantId(path: string, queryId?: unknown): string | null {
  const id = path === '/company' ? queryId : path.match(/^\/company\/([^/]+)\/?$/)?.[1];
  return typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : null;
}

export function publicWebTarget(path: string, postId?: string, params: Record<string, unknown> = {}) {
  const meetupKeys: Record<string, string[]> = { '/meetup-join': ['postId'], '/meetup-profile': ['postId', 'userId', 'returnPostId'], '/meetup-application': ['requestId'] };
  if (Object.hasOwn(meetupKeys, path)) {
    const query = new URLSearchParams();
    const values: Record<string, unknown> = { ...params, ...(postId ? { postId } : {}) };
    for (const key of meetupKeys[path]) {
      const value = values[key];
      if (typeof value === 'string' && UUID.test(value)) query.set(key, value);
    }
    return query.size ? `gling:/${path}?${query}` : path === '/meetup-application' ? 'gling://chat' : 'gling://meetups';
  }
  if (path === '/company' || path.startsWith('/company/')) {
    const merchantId = publicMerchantId(path, postId);
    return merchantId ? `gling://company/${merchantId}` : 'gling://';
  }
  const id = postId ?? path.match(/^\/post\/([^/]+)\/?$/)?.[1];
  if (id && UUID.test(id)) return `gling://post/${id}`;
  if (['/chat', '/compose', '/meetup-create', '/meetups'].includes(path)) return `gling:/${path}`;
  return 'gling://';
}

// Defense in depth for this read-only client, not a replacement for server RLS.
export function publicWebFetch(baseUrl: string, key: string, transport: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const allowed = url.origin === new URL(baseUrl).origin && request.method === 'POST' && (
      /^\/rest\/v1\/rpc\/(get_public_feed_page_v2|get_public_post|get_shared_link_preview|get_public_comments_page|get_public_post_businesses|get_merchant_post_source|get_merchant_profile|get_merchant_reviews|get_merchant_profile_posts|get_city_place_catalog|get_city_place_catalog_city|get_meetup_invite_card|get_business_invite_landing|get_public_webshop)$/.test(url.pathname)
      || url.pathname === '/storage/v1/object/sign/post-images'
      || url.pathname === '/storage/v1/object/sign/merchant-profile-images'
      || url.pathname === '/functions/v1/ticketmaster-events'
      || url.pathname === '/functions/v1/event-link'
      || url.pathname === '/functions/v1/webshop-apply'
    );
    if (!allowed) throw new Error('PUBLIC_WEB_READ_ONLY');
    const headers = new Headers(request.headers);
    headers.set('apikey', key);
    headers.set('Authorization', `Bearer ${key}`);
    return transport(request.url, { method: request.method, headers, body: await request.text(), signal: request.signal, credentials: 'omit' });
  };
}

export async function loadPublicFestivals(client: SupabaseClient, cityId: string): Promise<{ events: TicketmasterEvent[]; nextRefreshAt?: string }> {
  const body = parseEventQuery({ cityId, category: 'all', page: 0, festival: true });
  const { data, error } = await client.functions.invoke('ticketmaster-events', { body });
  const dailyEvents = !error && !data?.error && Array.isArray(data?.events) ? data.events : [];
  let events = spotlightLocalEvents(dailyEvents, Date.now(), data?.festivalSlots ?? []);
  if (events.length < 7) {
    const full = await client.functions.invoke('ticketmaster-events', { body: { cityId, category: 'all', page: 0 } });
    if (full.error || full.data?.error || !Array.isArray(full.data?.events)) throw new Error('PUBLIC_FESTIVALS_UNAVAILABLE');
    const candidates = new Map((Date.parse(data?.fetchedAt) > Date.parse(full.data.fetchedAt)
      ? [...full.data.events, ...dailyEvents] : [...dailyEvents, ...full.data.events]).map(event => [event.id, event]));
    events = spotlightLocalEvents([...candidates.values()], Date.now(), data?.festivalSlots ?? []);
  }
  return { events, nextRefreshAt: data?.nextRefreshAt };
}
