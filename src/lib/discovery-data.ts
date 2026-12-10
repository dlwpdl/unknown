import type { SupabaseClient } from '@supabase/supabase-js';
import { hydratePublicPosts, loadPublicFeed, mapPublicFeed, type FeedCursor, type PublicFeedRow } from './feed-data';
import { discoveryPost, type DiscoveryFilter } from './discovery';

export async function loadDiscoveryPosts(client: SupabaseClient, cityId: string, filter: DiscoveryFilter, query: string,
  cursor: FeedCursor | null, viewerScope: string, signal: AbortSignal) {
  const request = client.rpc('get_discovery_posts', {
    p_city_id: cityId, p_tag_id: filter === 'housing' ? 14 : filter === 'used' ? 19 : null,
    p_query: query.trim() || null, p_before_sort: cursor?.sortAt ?? null, p_before_id: cursor?.id ?? null, p_limit: 50,
  }).abortSignal(signal);
  const { data, error } = await request;
  // The approved map remains usable while the new read RPC is awaiting deployment.
  if (error?.code === 'PGRST202') {
    const posts = await loadPublicFeed(client, cityId, filter === 'housing' ? 14 : filter === 'used' ? 19 : null,
      query.trim() || null, cursor, { viewerScope, signal });
    const last = posts.at(-1);
    return { items: posts.map(post => discoveryPost(post)).filter(item => item !== null), hasMore: posts.length === 30 && !!last?.createdAt,
      cursor: last?.createdAt ? { createdAt: last.createdAt, sortAt: last.sortAt ?? last.createdAt, id: last.id } : null };
  }
  if (error) throw error;
  const rows = (data ?? []) as PublicFeedRow[];
  const posts = await hydratePublicPosts(client, mapPublicFeed(rows, []), viewerScope);
  const last = rows.at(-1);
  return { items: posts.map(post => discoveryPost(post)).filter(item => item !== null), hasMore: rows.length === 50,
    cursor: last ? { createdAt: last.created_at, sortAt: last.sort_at ?? last.created_at, id: last.id } : null };
}

// 부동산·중고거래 often carry only a 지역 field, not a map line, so the map-link read above misses them.
// Read them like the category map does (the plain feed), every page, and pin them by area.
// shortcut: stops at 50 pages (1,500) per category, move to a viewport query if a city outgrows that.
export async function loadDiscoveryListings(client: SupabaseClient, cityId: string, query: string, viewerScope: string, signal: AbortSignal) {
  const read = async (tagId: number) => {
    const posts = [];
    let cursor: FeedCursor | null = null;
    for (let page = 0; page < 50; page++) {
      const batch = await loadPublicFeed(client, cityId, tagId, query.trim() || null, cursor, { viewerScope, signal });
      posts.push(...batch);
      const last = batch.at(-1);
      if (batch.length < 30 || !last?.createdAt) break;
      cursor = { createdAt: last.createdAt, sortAt: last.sortAt ?? last.createdAt, id: last.id };
    }
    return posts;
  };
  const posts = (await Promise.all([read(14), read(19)])).flat();
  return posts.map(post => discoveryPost(post)).filter(item => item !== null);
}
