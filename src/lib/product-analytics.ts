import type { SupabaseClient } from '@supabase/supabase-js';
import { behaviorSession } from './behavior-analytics.ts';

export type ProductEventKind = 'notification_push_open' | 'notification_inbox_open' | 'event_view' | 'event_website' | 'place_view' | 'place_directions' | 'place_website' | 'business_view' | 'business_card' | 'business_directions' | 'business_website' | 'business_call' | 'place_pin' | 'business_pin' | 'housing_pin' | 'used_pin' | 'client_error' | 'photo_upload_error' | 'map_error';
export type ProductEvent = { kind: ProductEventKind; targetId?: string | null; cityId?: string | null; platform: string };
export const ACQUISITION_SOURCES = ['unknown', 'direct', 'instagram', 'threads', 'search', 'facebook', 'website', 'kakao', 'naver', 'share'] as const;
export type AcquisitionSource = typeof ACQUISITION_SOURCES[number];

export async function recordProductEvent(client: SupabaseClient, event: ProductEvent) {
  const { error } = await client.rpc('record_product_event', {
    p_kind: event.kind, p_target_id: event.targetId ?? null,
    p_city_id: event.cityId ?? null, p_platform: event.platform,
    // Business actions also count for guests, so they carry the app session (20261209200000_business_reach_guests.sql).
    ...event.kind.startsWith('business_') ? { p_session: behaviorSession() || null } : {},
  });
  if (error) throw error;
}

export function knownAcquisitionSource(value: string | null | undefined): AcquisitionSource {
  const source = value?.trim().toLowerCase() ?? '';
  return (ACQUISITION_SOURCES as readonly string[]).includes(source) ? source as AcquisitionSource : 'unknown';
}

export function getAcquisitionSource(entryUrl: string | null): AcquisitionSource {
  try {
    if (!entryUrl) return 'unknown';
    const url = new URL(entryUrl);
    if (url.protocol !== 'gling:' && !(url.protocol === 'https:' && ['gling.ej-entertainment.com', 'gling.ca'].includes(url.hostname))) return 'unknown';
    return knownAcquisitionSource(url.searchParams.get('utm_source'));
  } catch { return 'unknown'; }
}

// Untagged visits: name the channel from the referring site's host only; the referrer URL itself is never stored.
const REFERRER_SOURCES: [RegExp, AcquisitionSource][] = [
  [/(^|\.)naver\.com$/, 'naver'],
  [/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|daum\.net|ecosia\.org)$/, 'search'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)threads\.(net|com)$/, 'threads'],
  [/(^|\.)(facebook\.com|fb\.com)$/, 'facebook'],
  [/(^|\.)kakao\.com$/, 'kakao'],
];
export function getReferrerSource(referrer: string | null): AcquisitionSource {
  try {
    const host = new URL(referrer ?? '').hostname.toLowerCase();
    return REFERRER_SOURCES.find(([pattern]) => pattern.test(host))?.[1] ?? 'unknown';
  } catch { return 'unknown'; }
}

// Google Play's install referrer is a bare query ("utm_source=instagram&utm_campaign=bio"); its own "google-play" is not one of our channels.
export function getInstallReferrerSource(referrer: string | null): AcquisitionSource {
  try { return knownAcquisitionSource(new URLSearchParams(referrer ?? '').get('utm_source')); } catch { return 'unknown'; }
}
