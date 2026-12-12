// Serves gling.ca from the existing site while the old host stays primary for installed builds.
// shortcut: proxy instead of moving hosting; remove once GitHub Pages serves gling.ca directly.
const ORIGIN = 'gling.ej-entertainment.com';

// City × topic hubs (TOPIC_HUBS in src/lib/public-seo.ts) drop out when a topic has under 5 posts, and Google had indexed
// several of them. When the origin 404s one, send it to the nearest live page; a hub that comes back is served as normal.
const RETIRED_HUB = /^\/(vancouver|toronto|montreal)\/(rent|jobs|used|food|life|settlement|education|travel|shopping|festival|business)\/?$/;
export function retiredHubTarget(pathname) {
  const [, city, slug] = pathname.match(RETIRED_HUB) ?? [];
  if (!city) return null;
  if (['food', 'travel', 'shopping'].includes(slug)) return `/${city}/places`;
  return slug === 'festival' ? `/${city}/meetups` : `/${city}`;
}

// Short profile links (gling.ca/ig) so bios show a clean address; the utm still reaches the analytics. 302 so a target can change.
// shortcut: lives in this proxy; keep it (or move it to Cloudflare redirect rules) when gling.ca moves off the proxy.
export const SHORT_LINKS = {
  '/ig': '/get?utm_source=instagram&utm_campaign=bio',
  '/th': '/?utm_source=threads&utm_campaign=bio',
  '/app': '/get?utm_source=share&utm_campaign=app-link',
  '/nb': '/get?utm_source=naver&utm_campaign=blog',
};

// Public HTML may sit at the edge for 5 minutes; sign-in, account and verification paths always go to the origin.
const NO_EDGE_CACHE = /^\/(?:auth|merchant|admin|chat|compose|profile|notifications|user|meetup-|\.well-known)/;
export const edgeCacheable = (method, pathname) => method === 'GET' && !NO_EDGE_CACHE.test(pathname);

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname === 'www.gling.ca') {
      url.hostname = 'gling.ca';
      return Response.redirect(url.toString(), 301);
    }
    const short = SHORT_LINKS[url.pathname.replace(/\/$/, '')];
    if (short) return Response.redirect(`https://gling.ca${short}`, 302);
    url.hostname = ORIGIN;
    const cf = edgeCacheable(request.method, url.pathname) ? { cacheEverything: true, cacheTtlByStatus: { '200-299': 300 } } : undefined;
    const upstream = await fetch(new Request(url, request), { redirect: 'manual', cf });
    const target = upstream.status === 404 && retiredHubTarget(url.pathname);
    if (target) return Response.redirect(`https://gling.ca${target}`, 301);
    const headers = new Headers(upstream.headers);
    const location = headers.get('location');
    if (location) headers.set('location', location.replace(`https://${ORIGIN}`, 'https://gling.ca'));
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
  },
};
