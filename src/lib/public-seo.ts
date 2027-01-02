import { publicPostEvent } from './public-event.ts';

export const PUBLIC_SITE = 'https://gling.ca';
// Visitors on the first domain move to the same page on gling.ca (owner 2027-01-01). It runs in the page because GitHub Pages cannot
// redirect, and gling.ca is served from that host (infra/gling-ca-proxy), so a redirect there would loop.
// shortcut: these pages stay put on Android, where the app claims every gling.ca link and would open its home instead; drop the
// exception once installed builds claim only the gling.ca pages they can show.
export const MOVE_TO_PUBLIC_SITE = `if(location.hostname==='gling.ej-entertainment.com'&&!(/Android/i.test(navigator.userAgent)&&/^\\/(apply|partner|report|merchant|auth|terms|privacy|account-deletion|child-safety)(\\/|\\.|$)/.test(location.pathname)))location.replace('${PUBLIC_SITE}'+location.pathname+location.search+location.hash)`;
// The Play listing without a referrer, for static pages, llms.txt and the app schema (public since 2026-11-12).
export const PUBLIC_PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.dlwpdl.gling';
export const PUBLIC_SOURCE = 'https://wjvahbdwmctzpkndqaxa.supabase.co/functions/v1/public-post';

export function publicSiteName(language: 'ko' | 'en' = 'ko') {
  return language === 'en' ? 'Gling | Korean Community in Canada' : '글링 | 캐나다 한인 커뮤니티';
}

// Plain facts at the top of the prerendered home and city pages and llms.txt, for crawlers and AI answers.
export const publicAboutGling = '글링(Gling)은 밴쿠버·토론토·몬트리올에 사는 한인을 위한 무료 커뮤니티 앱이에요. 동네 이야기와 맛집, 렌트·구인·중고 거래, 축제·공연 동행과 소모임을 한곳에서 나누고, 한국어와 영어 글을 번역해서 볼 수 있어요. iPhone은 App Store에서, Android는 Google Play에서 받을 수 있어요.';
export const publicAboutGlingEn = 'Gling is a free community app for Koreans in Vancouver, Toronto and Montreal: neighbourhood stories, food spots, rentals, jobs and used goods, festival buddies and small-group meetups, with Korean–English translation. It’s on the App Store for iPhone and Google Play for Android.';

// Prerendered at build time (scripts/prerender-public-posts.mjs); `/post?id=` stays the noindex app shell.
export function publicPostUrl(id: string) {
  return `${PUBLIC_SITE}/posts/${encodeURIComponent(id.toLowerCase())}`;
}

// Prerendered per public business (scripts/prerender-public-companies.mjs); `/company?id=` is the noindex app shell.
export function publicCompanyUrl(id: string) {
  return `${PUBLIC_SITE}/company/${encodeURIComponent(id.toLowerCase())}`;
}

// Gling's own channels (each checked 2026-11-01): the public footer and the Organization sameAs both use this list.
export const PUBLIC_CHANNELS = [
  { name: 'Instagram', url: 'https://www.instagram.com/gling.app/' },
  { name: 'Threads', url: 'https://www.threads.com/@gling.app' },
  { name: '네이버 블로그', englishName: 'Naver Blog', url: 'https://blog.naver.com/glingapp' },
] as const;

// Business plans and the 글링 관리 contact, linked from the merchant web where a limit or paid feature comes up.
export const PUBLIC_BUSINESS_PRICING = `${PUBLIC_SITE}/business#pricing`;

export function jsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function postSeo(post: {
  id: string; title: string; body: string; author: { nickname: string }; tag: { label: string };
  createdAt?: string; imageUris?: string[]; room?: unknown;
}, city = '', language: 'ko' | 'en' = 'ko') {
  const canonical = publicPostUrl(post.id);
  const description = [city, post.tag.label, language === 'en' ? 'Sign in to read the full public post on the web.' : '로그인하면 공개 글의 전체 본문을 웹에서 읽을 수 있어요.'].filter(Boolean).join(' · ');
  const published = post.createdAt && Number.isFinite(Date.parse(post.createdAt)) ? new Date(post.createdAt).toISOString() : undefined;
  const images = post.imageUris?.filter(Boolean) ?? [];
  return {
    canonical, source: `${PUBLIC_SOURCE}?format=markdown&id=${encodeURIComponent(post.id)}`,
    title: `${post.title} | ${language === 'en' ? 'Gling' : '글링'}`, description, published,
    schema: {
      '@context': 'https://schema.org', '@type': 'WebPage', url: canonical, inLanguage: language,
      mainEntity: {
        '@type': 'WebPage', url: canonical, mainEntityOfPage: canonical,
        headline: post.title, articleSection: post.tag.label, inLanguage: language,
        ...(published ? { datePublished: published } : {}),
        ...(images.length ? { image: images } : {}),
      },
      breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: publicSiteName(language), item: `${PUBLIC_SITE}/` },
        { '@type': 'ListItem', position: 2, name: post.title, item: canonical },
      ] },
    },
  };
}

// Owner 2026-10-30: the same name belongs to an AI video editor; say plainly which Gling this is.
export const publicDisambiguation = 'Gling (글링) is a Korean community app for Vancouver, Toronto and Montreal — not the Gling AI video editor.';

// City × topic hubs live at /<city>/<slug>. Slugs reuse the tag slugs, except housing → rent (what people search for).
// meetup is left out (its posts are app-only and the city meetup page covers it).
export const TOPIC_HUBS: Record<string, { slug: string; name: (city: string) => string }> = {
  housing: { slug: 'rent', name: city => `${city} 한인 렌트·방 구하기` },
  jobs: { slug: 'jobs', name: city => `${city} 한인 구인구직` },
  used: { slug: 'used', name: city => `${city} 한인 중고거래` },
  food: { slug: 'food', name: city => `${city} 한인 맛집 이야기` },
  life: { slug: 'life', name: city => `${city} 한인 생활 이야기` },
  settlement: { slug: 'settlement', name: city => `${city} 한인 정착 정보·가이드` },
  education: { slug: 'education', name: city => `${city} 한인 유학·교육 이야기` },
  travel: { slug: 'travel', name: city => `${city} 한인 여행 이야기` },
  shopping: { slug: 'shopping', name: city => `${city} 한인 쇼핑 이야기` },
  festival: { slug: 'festival', name: city => `${city} 한인 축제·공연 동행` },
  business: { slug: 'business', name: city => `${city} 한인 비즈니스 소식` },
};
export const MIN_TOPIC_HUB_POSTS = 5;
export const CITY_PAGE_SIZE = 30;

// Map place ids (osm:node:123) as the last part of a place page address (/vancouver/places/node-123), and back.
export const publicPlaceSlug = (placeId: string) => placeId.replace(/^osm:(node|way|relation):([0-9]+)$/, '$1-$2');
export const publicPlaceId = (slug: string) => slug.replace(/^(node|way|relation)-([0-9]+)$/, 'osm:$1:$2');
export const publicPlacePath = (cityId: string, placeId: string) => `/${cityId}/places/${publicPlaceSlug(placeId)}`;

// Static subpages under a city: /vancouver/2 (older posts), /vancouver/rent (topic hub), /vancouver/meetups,
// /vancouver/places (+ /2 …) and /vancouver/places/node-123 (one map place). Place pages exist for every catalog city, not only open ones.
export function publicCitySubpage(path: string, cityIds: string[], placeCityIds = cityIds) {
  const [, cityId, part, rest] = path.replace(/\/$/, '').match(/^\/([a-z-]+)\/([a-z0-9-]+)(?:\/((?:node|way|relation)-[0-9]+|[1-9][0-9]*))?$/) ?? [];
  if (!cityId || !(part === 'places' ? placeCityIds : cityIds).includes(cityId)) return null;
  if (part === 'places') {
    if (!rest || /^[0-9]+$/.test(rest)) return rest === '1' ? null : { cityId, kind: 'places' as const, page: Number(rest ?? 1) };
    return { cityId, kind: 'place' as const, placeId: publicPlaceId(rest) };
  }
  if (rest) return null;
  if (part === 'meetups') return { cityId, kind: 'meetups' as const };
  if (/^[1-9][0-9]*$/.test(part) && part !== '1') return { cityId, kind: 'page' as const, page: Number(part) };
  const tagSlug = Object.keys(TOPIC_HUBS).find(key => TOPIC_HUBS[key].slug === part);
  return tagSlug ? { cityId, kind: 'topic' as const, tagSlug } : null;
}

// Title and description shared by the static page and the hydrated reader, so the head never changes after load.
export function publicCitySubpageMeta(sub: NonNullable<ReturnType<typeof publicCitySubpage>>, city: string) {
  // Place pages carry their own title and description (data-title on #gling-static-hub, scripts/prerender-public-places.mjs); this is the fallback.
  if (sub.kind === 'places' || sub.kind === 'place') return {
    title: `${city} 맛집·카페·가 볼 곳 | 글링`,
    description: `${city}에서 글링 회원 글이나 소개가 있는 장소를 골랐어요. 맛집·카페·가 볼 곳마다 주소와 지도 링크를 볼 수 있어요.`,
  };
  if (sub.kind === 'meetups') return {
    title: `${city} 한인 모임·소모임·밋업·동행 | 글링`,
    description: `${city} 한인 모임과 소모임, 밋업, 축제·공연 동행을 글링에서 찾아요. 일정과 참여 인원은 여기서 미리 보고, 신청과 대화는 글링 앱에서 해요.`,
  };
  if (sub.kind === 'page') return {
    title: `${city} 한인 커뮤니티 · 지난 이야기 ${sub.page}쪽 | 글링`,
    description: `${city} 한인들이 글링에 올린 지난 이야기 ${sub.page}쪽이에요. 렌트, 구인구직, 중고거래, 맛집, 정착 이야기를 올라온 순서대로 모아 뒀어요.`,
  };
  const name = TOPIC_HUBS[sub.tagSlug].name(city);
  if (sub.tagSlug === 'settlement') return {
    title: `${name} | 글링`,
    description: `${city}에 막 온 한인이 처음 챙기는 의료보험, SIN, 운전면허, 무료 정착 서비스를 정부 공식 페이지 링크로 모았어요. 링크마다 어떤 곳인지 한 줄씩 적어 뒀어요. 확인한 날짜도 함께 적어요.`,
  };
  return {
    title: `${name} | 글링`,
    description: `${name}. ${city}에 사는 한인들이 글링에 직접 올린 공개 글을 주제별로 모았어요. 미리보기는 바로 보고, 로그인하면 전체 글을 읽을 수 있어요.`,
  };
}

// /meetups: the static route head and the hydrated reader use the same words.
export const publicMeetupsMeta = {
  title: '캐나다 한인 모임·소모임·밋업 · 밴쿠버·토론토·몬트리올 | 글링',
  description: '밴쿠버·토론토·몬트리올 한인 모임과 소모임, 밋업, 축제·공연 동행을 도시별로 모았어요. 일정과 참여 인원은 웹에서 미리 보고, 참여 신청과 대화는 글링 앱에서 해요.',
  heading: '캐나다 한인 모임·소모임',
};

// /immigration (src/components/public-web/immigration.tsx): official IRCC and provincial links only, re-checked on `checked`.
export const publicImmigrationMeta = {
  title: '캐나다 이민·유학·배우자 비자 공식 안내 모음 | 글링',
  description: '캐나다 이민(영주권), 유학, 워킹홀리데이, 배우자 비자를 알아볼 때 먼저 열어 볼 IRCC·주정부 공식 페이지를 모았어요. Express Entry, PNP, 학업 허가, IEC, 배우자 초청 페이지가 각각 어떤 곳인지 한 줄씩 설명해요.',
  heading: '캐나다 이민·유학·배우자 비자 길잡이',
  checked: '2026-11-01',
};

// /settlement (src/components/public-web/settlement.tsx): what applies in every province, then the city settlement guides.
export const publicSettlementMeta = {
  title: '캐나다 한인 정착 가이드 · 의료보험·SIN·은행·정착 서비스 공식 안내 | 글링',
  description: '캐나다에 막 온 한인이 처음 챙기는 SIN, 의료보험, 은행 계좌, 무료 정착 서비스를 정부 공식 페이지 링크와 함께 모았어요. 밴쿠버·토론토·몬트리올 정착 가이드로 바로 이어져요.',
  heading: '캐나다 한인 정착 가이드',
  checked: '2026-12-11',
};

export type PublicPostFacts = {
  id: string; title: string; city?: string | null; cityId?: string | null; label?: string | null; tagSlug?: string | null;
  text?: string | null; createdAt?: string | null; author?: string | null; authorIsBusiness?: boolean;
  commentCount?: number | null; imageUrl?: string | null;
};

// Search snippets under 70 characters say nothing; lead with city · topic and fill from the public preview.
export function publicPostDescription(post: PublicPostFacts) {
  const text = String(post.text ?? '').replace(/\s+/g, ' ').trim();
  const where = [post.city, post.label].filter(Boolean).join(' · ');
  let description = text.length >= 70 ? text : [where && `${where} |`, text && text !== post.title ? `${post.title} · ${text}` : post.title].filter(Boolean).join(' ');
  if (description.length < 70) description += ` ${post.city ? `${post.city} 한인들이` : '캐나다 한인들이'} 글링에 올린 이야기예요. 미리보기는 바로 보고, 로그인하면 전체 글을 읽을 수 있어요.`;
  return description.length > 160 ? `${description.slice(0, 159)}…` : description;
}

// One shape for the prerendered page and the hydrated landing: the post, then 글링 › city › topic.
export function publicPostSchema(post: PublicPostFacts, topicUrl?: string | null) {
  const url = publicPostUrl(post.id), cityUrl = post.cityId ? `${PUBLIC_SITE}/${post.cityId}` : null;
  const event = publicPostEvent(post, url);
  const published = post.createdAt && Number.isFinite(Date.parse(post.createdAt)) ? new Date(post.createdAt).toISOString() : undefined;
  const crumbs = [
    { name: '글링', item: `${PUBLIC_SITE}/` },
    ...(cityUrl ? [{ name: `${post.city || post.cityId} 한인 커뮤니티`, item: cityUrl }] : []),
    ...(post.label ? [{ name: post.label, item: topicUrl || cityUrl || `${PUBLIC_SITE}/` }] : []),
  ];
  return {
    '@context': 'https://schema.org', '@graph': [
      {
        '@type': 'DiscussionForumPosting', '@id': `${url}#post`, url, mainEntityOfPage: url, headline: post.title, inLanguage: 'ko',
        ...(post.text ? { text: post.text } : {}), ...(published ? { datePublished: published } : {}),
        ...(post.author ? { author: { '@type': post.authorIsBusiness ? 'Organization' : 'Person', name: post.author } } : {}),
        ...(post.imageUrl ? { image: post.imageUrl } : {}), ...(post.label ? { articleSection: post.label } : {}),
        ...(Number.isSafeInteger(post.commentCount) && post.commentCount! >= 0 ? { interactionStatistic: { '@type': 'InteractionCounter', interactionType: 'https://schema.org/CommentAction', userInteractionCount: post.commentCount } } : {}),
        ...(cityUrl ? { isPartOf: { '@type': 'CollectionPage', '@id': cityUrl, url: cityUrl, name: `${post.city || post.cityId} 한인 커뮤니티` } } : {}),
      },
      { '@type': 'BreadcrumbList', itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, ...crumb })) },
      ...(event ? [event] : []),
    ],
  };
}
