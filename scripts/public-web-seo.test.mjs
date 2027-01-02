import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finishPublicWeb } from './finish-public-web.mjs';
import { CITIES } from '../src/lib/mock.ts';
import { PUBLIC_SITE, PUBLIC_SOURCE } from '../src/lib/public-seo.ts';

test('기존 export는 공개 도시별 라이브 sitemap/AI 탐색과 보호 경로 robots를 생성한다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gling-seo-export-'));
  try {
    mkdirSync(join(directory, 'auth'));
    writeFileSync(join(directory, '+not-found.html'), 'existing-fallback');
    writeFileSync(join(directory, 'post.html'), 'public-reader-route');
    writeFileSync(join(directory, 'company.html'), 'exported-company-route');
    writeFileSync(join(directory, 'auth', 'keep.html'), 'preserved');
    mkdirSync(join(directory, 'share-covers'));
    writeFileSync(join(directory, 'share-covers', 'meetup.png'), 'image');
    finishPublicWeb(directory);
    // /auth would loop between the folder redirect and 404.html's slash strip without a page of its own; asset folders get none.
    assert.equal(readFileSync(join(directory, 'auth.html'), 'utf8'), 'existing-fallback');
    assert.equal(existsSync(join(directory, 'share-covers.html')), false);
    assert.equal(readFileSync(join(directory, '404.html'), 'utf8'), 'existing-fallback');
    assert.equal(readFileSync(join(directory, 'company.html'), 'utf8'), 'exported-company-route');
    assert.equal(readFileSync(join(directory, 'auth', 'keep.html'), 'utf8'), 'preserved');
    const robots = readFileSync(join(directory, 'robots.txt'), 'utf8');
    const llms = readFileSync(join(directory, 'llms.txt'), 'utf8');
    for (const city of CITIES.filter(c => c.state === 'open')) {
      assert.ok(!robots.includes(`${PUBLIC_SOURCE}?format=sitemap`), 'post URLs come from the static sitemap');
      assert.ok(llms.includes(`${PUBLIC_SITE}/${city.id})`));
    }
    for (const path of ['/merchant/', '/auth/', '/admin', '/chat', '/profile']) assert.ok(robots.includes(`Disallow: ${path}`));
    assert.ok(robots.includes(`Sitemap: ${PUBLIC_SITE}/sitemap.xml`));
    // Owner 2026-11-13: training crawlers are blocked as one group; everyone else keeps the normal rules.
    assert.match(robots, /User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: CCBot\nUser-agent: Applebot-Extended\nUser-agent: meta-externalagent\nUser-agent: Bytespider\nDisallow: \/\n\nUser-agent: \*\nAllow: \/\n/);
    for (const bot of ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot']) assert.match(robots, new RegExp(`User-agent: ${bot}\\nAllow: /\\nDisallow: /merchant/`), `${bot} has its own Allow group`);
    for (const bot of ['Google-Extended', 'Googlebot', 'Bingbot', 'Yeti']) assert.ok(!robots.includes(`User-agent: ${bot}`), `${bot} is not blocked`);
    const sitemap = readFileSync(join(directory, 'sitemap.xml'), 'utf8');
    assert.ok(!sitemap.includes('/merchant'));
    assert.ok(!sitemap.includes('/admin'));
    assert.ok(sitemap.includes(`${PUBLIC_SITE}/privacy`));
    // The national settlement guide sits next to /immigration so both are crawled and cited.
    assert.ok(sitemap.includes(`<loc>${PUBLIC_SITE}/settlement</loc>`) && llms.includes(`${PUBLIC_SITE}/settlement`));
    assert.ok(!sitemap.includes('?city='), 'city filters canonicalize to the home page');
    assert.ok(!llms.includes('sb_publishable_'));
    assert.ok(!llms.includes('supabase.co'), 'llms.txt links only gling.ca pages');
    assert.ok(llms.startsWith('# 글링 Gling: 캐나다 한인 커뮤니티 (밴쿠버·토론토·몬트리올)'));
    assert.ok(llms.includes('Gling is a free community app for Koreans in Vancouver, Toronto and Montreal'));
    assert.doesNotMatch(llms, /캘거리|에드먼/);
    for (const city of ['vancouver', 'toronto', 'montreal']) {
      assert.ok(sitemap.includes(`<loc>${PUBLIC_SITE}/${city}</loc>`));
      assert.ok(llms.includes(`${PUBLIC_SITE}/${city}`));
    }
    assert.match(llms, /대표 이미지 한 장.*짧은 소개/);
    assert.match(llms, /로그인하거나 정상 가입.*전체 본문을 웹에서/);
    assert.match(llms, /댓글 작성·대화·모임 참여는 앱에서/);
    assert.doesNotMatch(llms, /전체 본문.*앱에서만|원문의 링크는 글링 로그인 화면/);
  } finally { rmSync(directory, { recursive: true }); }
});

test('공개 글은 검색용 정적 페이지와 sitemap 항목으로 만들고 모임·비공개는 뺀다', async () => {
  const { prerenderPublicPosts } = await import('./prerender-public-posts.mjs');
  const directory = mkdtempSync(join(tmpdir(), 'gling-seo-posts-'));
  const visible = '11111111-1111-4111-8111-111111111111', meetup = '22222222-2222-4222-8222-222222222222', removed = '33333333-3333-4333-8333-333333333333';
  const character = '44444444-4444-4444-8444-444444444444';
  const calls = [];
  const fetcher = async (url, init) => {
    const name = url.split('/rpc/')[1], args = JSON.parse(init.body);
    calls.push([name, init.headers.apikey, args.p_post_id]);
    if (name === 'get_search_excluded_post_ids') { assert.equal(args.p_token, 'build-token'); return { ok: true, json: async () => [character.toUpperCase()] }; }
    const data = name === 'get_public_feed_page_v2'
      ? args.p_city_id === 'vancouver' ? [visible, meetup, removed, character, '20000000-0000-0000-0000-000000000014'].map(id => ({ id, created_at: '2026-10-20T00:00:00Z' })) : []
      : args.p_post_id === visible ? { id: visible, kind: 'post', title: '코퀴틀람 <카페>', teaser: '창가 자리가 예뻐요 & 조용해요. 오후 세 시쯤 가면 햇빛이 들어오고 커피도 맛있어서 오래 앉아 있기 좋아요.', city: '밴쿠버', label: '맛집', imagePath: 'p/1.jpg' }
        : args.p_post_id === meetup ? { id: meetup, kind: 'meetup', title: '모임', city: '밴쿠버', label: '모임' } : null;
    return { ok: true, json: async () => data };
  };
  try {
    writeFileSync(join(directory, '+not-found.html'), '<html><head><meta charSet="utf-8"/><meta name="apple-itunes-app" content="app-id=6809273242"/><title data-rh="true">old</title><meta name="robots" content="noindex, nofollow" data-rh="true"/></head><body><div id="root">app</div></body></html>');
    await assert.rejects(prerenderPublicPosts(directory, { url: 'https://db.example', key: 'anon', cities: ['vancouver'], fetcher }), /GLING_SEARCH_BUILD_TOKEN/);
    const { posts } = await prerenderPublicPosts(directory, { url: 'https://db.example', key: 'anon', cities: ['vancouver', 'toronto'], searchToken: 'build-token', fetcher });
    assert.deepEqual(posts.map(post => post.id), [visible]);
    assert.ok(calls.every(([, key]) => key === 'anon'));
    const page = readFileSync(join(directory, 'posts', `${visible}.html`), 'utf8');
    assert.ok(!page.includes('noindex') && !page.includes('>old<'));
    assert.equal(page.match(/name="apple-itunes-app"/g)?.length, 1, 'the shell banner is replaced, not duplicated');
    assert.ok(page.includes(`content="app-id=6809273242, app-argument=gling://post/${visible}"`));
    assert.ok(page.includes(`<link rel="canonical" href="${PUBLIC_SITE}/posts/${visible}"`));
    assert.ok(page.includes('코퀴틀람 &#60;카페&#62;') && page.includes('창가 자리가 예뻐요 &#38; 조용해요') && !page.includes('<카페>'));
    assert.ok(page.includes('id="gling-static-post"') && page.includes('<div id="root">app</div>'));
    assert.ok(page.includes(`"item":"${PUBLIC_SITE}/vancouver"`) && page.includes('href="/vancouver"') && page.includes('<title data-rh="true">코퀴틀람 &#60;카페&#62; | 글링</title>'));
    assert.ok(!calls.some(([name, , id]) => id === '20000000-0000-0000-0000-000000000014'), 'seed fixtures are never prerendered');
    assert.ok(!calls.some(([, , id]) => id === character), 'excluded character posts are never fetched or prerendered');
    finishPublicWeb(directory, posts);
    const sitemap = readFileSync(join(directory, 'sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes(`<loc>${PUBLIC_SITE}/posts/${visible}</loc><lastmod>2026-10-20</lastmod>`) && !sitemap.includes(meetup));
    assert.ok(readFileSync(join(directory, 'llms.txt'), 'utf8').includes(`${PUBLIC_SITE}/posts/${visible}`));
    writeFileSync(join(directory, 'index.html'), '<html><head></head><body class="x"><div id="root">app</div></body></html>');
    writeFileSync(join(directory, 'vancouver.html'), '<html><head></head><body><div id="root">app</div></body></html>');
    writeFileSync(join(directory, 'toronto.html'), '<html><head></head><body><div id="root">app</div></body></html>');
    finishPublicWeb(directory, posts.map(post => ({ ...post, cityId: 'vancouver' })));
    const home = readFileSync(join(directory, 'index.html'), 'utf8'), vancouver = readFileSync(join(directory, 'vancouver.html'), 'utf8'), toronto = readFileSync(join(directory, 'toronto.html'), 'utf8');
    assert.match(home, /<body class="x"><div id="root">app<\/div><section id="gling-static-home"[^]*한인을 위한 무료 커뮤니티 앱[^]*href="\/posts\/11111111/);
    assert.ok(home.includes('href="/montreal"') && vancouver.includes('밴쿠버 한인 최근 이야기') && vancouver.includes(`/posts/${visible}`));
    assert.ok(toronto.includes('id="gling-static-home"') && !toronto.includes(`/posts/${visible}`), 'city hubs list only their own posts');
    const rss = readFileSync(join(directory, 'rss.xml'), 'utf8');
    assert.ok(rss.startsWith('<?xml') && rss.includes(`<link>${PUBLIC_SITE}/montreal</link>`) && rss.includes(`<link>${PUBLIC_SITE}/posts/${visible}</link>`));
    assert.ok(rss.includes('코퀴틀람 &#60;카페&#62;') && !rss.includes('<카페>'), 'feed text is escaped');
    assert.ok(home.includes('type="application/rss+xml"'));
  } finally { rmSync(directory, { recursive: true }); }
});

test('정적 글 페이지는 큰 공유 카드 메타와 사진 없는 글의 도시 표지를 넣는다', async () => {
  const { renderPublicPost } = await import('./prerender-public-posts.mjs');
  const shell = '<html><head><meta name="twitter:card" content="summary" data-rh="true"/></head><body></body></html>';
  const plain = renderPublicPost(shell, { id: '11111111-1111-4111-8111-111111111111', cityId: 'toronto', city: '토론토', title: '이사 팁', teaser: '박스는 미리' });
  assert.ok(plain.includes(`<meta property="og:image" content="${PUBLIC_SITE}/share-covers/toronto.png"`));
  assert.ok(plain.includes('<meta property="og:image:width" content="1200"') && plain.includes('<meta property="og:image:height" content="630"'));
  assert.ok(plain.includes('<meta property="og:locale" content="ko_KR"') && plain.includes('<meta name="twitter:title" content="이사 팁"') && plain.includes('<meta name="twitter:description" content="토론토 | 이사 팁 · 박스는 미리'), 'twitter uses the same 70+ character description');
  assert.equal(plain.match(/twitter:card/g).length, 1);
  assert.ok(plain.includes('<meta name="twitter:card" content="summary_large_image"'));
  const other = renderPublicPost(shell, { id: '11111111-1111-4111-8111-111111111111', cityId: 'calgary', title: 't' });
  assert.ok(other.includes(`${PUBLIC_SITE}/share-covers/post.png`));
  const photo = renderPublicPost(shell, { id: '11111111-1111-4111-8111-111111111111', cityId: 'toronto', title: 't', imageUrl: 'https://db.example/p.jpg' });
  assert.ok(photo.includes('content="https://db.example/p.jpg"') && !photo.includes('og:image:width'), 'photo dimensions are unknown, so none are declared');
});

test('빈 글과 같은 비즈니스·회원이 겹쳐 올린 글은 noindex로 sitemap·rss·llms에서 빠진다', async () => {
  const { indexedPosts, prerenderPublicPosts } = await import('./prerender-public-posts.mjs');
  const long = '밴쿠버 다운타운에서 주말마다 열리는 장터 이야기예요. 어디서 무엇을 파는지, 몇 시에 가면 덜 붐비는지 적어 봤어요.';
  const post = (id, extra) => ({ id: `00000000-0000-4000-8000-00000000000${id}`, cityId: 'vancouver', title: `글 ${id}`, lastmod: `2026-12-0${9 - id}T00:00:00Z`, preview: long, ...extra });
  const posts = [post(1), post(2, { preview: '하이용' }), post(3, { businessId: 'b1' }), post(4, { businessId: 'b1', cityId: 'toronto' }), post(5, { businessId: 'b2', cityId: 'toronto' }), post(6, { author: 'm1' }), post(7, { author: 'm1' })];
  assert.deepEqual(indexedPosts(posts).map(item => item.id.at(-1)), ['1', '3', '5', '6']);
  const directory = mkdtempSync(join(tmpdir(), 'gling-seo-thin-'));
  try {
    writeFileSync(join(directory, '+not-found.html'), '<html><head><title>x</title></head><body></body></html>');
    await prerenderPublicPosts(directory, null, { posts, meetups: [] });
    assert.match(readFileSync(join(directory, 'posts', `${posts[1].id}.html`), 'utf8'), /name="robots" content="noindex, follow"/);
    assert.match(readFileSync(join(directory, 'posts', `${posts[0].id}.html`), 'utf8'), /name="robots" content="index, follow/);
    finishPublicWeb(directory, posts);
    for (const file of ['sitemap.xml', 'rss.xml', 'llms.txt']) {
      const text = readFileSync(join(directory, file), 'utf8');
      assert.ok(text.includes(posts[0].id) && !text.includes(posts[1].id) && !text.includes(posts[3].id), file);
    }
  } finally { rmSync(directory, { recursive: true }); }
});

test('열리지 않은 도시 주소는 그 도시 장소 페이지로 보낸다', () => {
  const directory = mkdtempSync(join(tmpdir(), 'gling-seo-soon-'));
  try {
    writeFileSync(join(directory, '+not-found.html'), 'app-shell');
    mkdirSync(join(directory, 'calgary'));
    writeFileSync(join(directory, 'calgary', 'places.html'), 'places');
    finishPublicWeb(directory);
    const html = readFileSync(join(directory, 'calgary.html'), 'utf8');
    assert.ok(html.includes('noindex, follow') && html.includes(`url=${PUBLIC_SITE}/calgary/places`));
  } finally { rmSync(directory, { recursive: true }); }
});

test('gling.ca 워커: 사라진 주제 페이지 301 대상과 엣지 캐시 제외 경로', async () => {
  const { retiredHubTarget, edgeCacheable, default: worker } = await import('../infra/gling-ca-proxy/worker.js');
  for (const [path, target] of [['/ig', '/get?utm_source=instagram&utm_campaign=bio'], ['/th/', '/?utm_source=threads&utm_campaign=bio'], ['/app', '/get?utm_source=share&utm_campaign=app-link'], ['/nb', '/get?utm_source=naver&utm_campaign=blog']]) {
    const res = await worker.fetch(new Request(`https://gling.ca${path}`));
    assert.equal(res.status, 302, path);
    assert.equal(res.headers.get('location'), `https://gling.ca${target}`, path);
  }
  assert.equal(retiredHubTarget('/vancouver/food'), '/vancouver/places');
  assert.equal(retiredHubTarget('/toronto/travel/'), '/toronto/places');
  assert.equal(retiredHubTarget('/vancouver/festival'), '/vancouver/meetups');
  assert.equal(retiredHubTarget('/toronto/jobs'), '/toronto');
  assert.equal(retiredHubTarget('/montreal/life'), '/montreal');
  for (const path of ['/calgary/food', '/vancouver/places', '/vancouver/food/x', '//evil.com/food', '/vancouver/foods']) assert.equal(retiredHubTarget(path), null, path);
  assert.ok(edgeCacheable('GET', '/vancouver') && edgeCacheable('GET', '/posts/abc'));
  for (const path of ['/auth/callback', '/.well-known/apple-app-site-association', '/merchant/', '/profile', '/admin']) assert.ok(!edgeCacheable('GET', path), path);
  assert.ok(!edgeCacheable('POST', '/'));
});
