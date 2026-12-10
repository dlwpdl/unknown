// Serves gling.ca from the existing site while the old host stays primary for installed builds.
// shortcut: proxy instead of moving hosting; remove once GitHub Pages serves gling.ca directly.
const ORIGIN = 'gling.ej-entertainment.com';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname === 'www.gling.ca') {
      url.hostname = 'gling.ca';
      return Response.redirect(url.toString(), 301);
    }
    url.hostname = ORIGIN;
    const upstream = await fetch(new Request(url, request), { redirect: 'manual' });
    const headers = new Headers(upstream.headers);
    const location = headers.get('location');
    if (location) headers.set('location', location.replace(`https://${ORIGIN}`, 'https://gling.ca'));
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
  },
};
