// 생활 서비스 (owner 2026-12-07 "1.8.0에 생활서비스기능안들어갓는데??"): service businesses and the prices on their own pages,
// carried in `cities[id].services` of the place catalog. Apps before 1.8.1 keep unknown city fields without reading them.

type Label = { id: string; ko: string; en: string };
export type ServiceMid = Label & { subs: Label[] };
export type ServicePriceType = 'fixed' | 'from' | 'range' | 'hourly';
export type ServicePrice = {
  item: string; itemKo?: string; sub?: string; price: number; max?: number; type: ServicePriceType; unit: string;
  tax?: 'included' | 'extra'; source?: 'post' | 'receipt'; sourceUrl: string; observedAt: string;
  // A receipt price: the page price it replaced, shown beside it.
  was?: { price: number; observedAt: string };
  /** The business only lists a two-week rate: `price` is that rate × 26 ÷ 12 so it compares per month (owner 2026-12-08). */
  biweekly?: number;
  /** The business only lists a weekly rate: `price` is that rate × 52 ÷ 12 (owner 2026-12-12). */
  weekly?: number;
  /** The year of a seasonal price (a Christmas market's 2026 ticket), kept next year so the screen can show last year's value. */
  season?: number;
};
export type CityService = {
  id: string; name: string; mid: string; subs: string[]; address?: string; lat?: number; lng?: number; area?: string; website?: string; bookingUrl?: string;
  korean?: true; chain?: true; quoteOnly?: true; checkedAt: string; prices: ServicePrice[];
  /** Admission rows only (owner 2026-12-09): the market's run, its opening hours and the times it is free. */
  dates?: { from: string; until: string }; hours?: string; freeTimes?: string;
};

const m = (id: string, ko: string, en: string, subs: [string, string, string][]): ServiceMid => ({ id, ko, en, subs: subs.map(([id, ko, en]) => ({ id, ko, en })) });
// Hospitals and vets, professional services and IT/design are left out on purpose (owner 2026-12-06 taxonomy).
export const SERVICE_MIDS: ServiceMid[] = [
  m('beauty', '뷰티', 'Beauty', [['hair_women', '헤어(여성)', "Women's hair"], ['barber', '바버', 'Barber'], ['color_perm', '염색·펌', 'Colour & perm'], ['scalp', '두피', 'Scalp care'],
    ['nail', '네일', 'Nails'], ['pedicure', '페디', 'Pedicure'], ['lash', '속눈썹 연장·펌', 'Lashes'], ['brow_pmu', '눈썹·반영구', 'Brows & PMU'], ['waxing', '왁싱', 'Waxing'],
    ['skincare', '피부관리', 'Skin care'], ['makeup', '메이크업', 'Makeup'], ['massage_spa', '마사지·스파', 'Massage & spa'], ['tanning', '태닝', 'Tanning'], ['laser_hair', '레이저 제모', 'Laser hair removal'], ['body_care', '체형·바디 관리', 'Body care'], ['piercing', '피어싱', 'Piercing']]),
  m('auto', '자동차', 'Car', [['auto_repair', '정비(오토샵)', 'Auto repair'], ['oil_change', '오일 교체', 'Oil change'], ['tire', '타이어 교체·보관', 'Tires & storage'], ['brake', '브레이크', 'Brakes'],
    ['inspection', '차량 점검', 'Inspection'], ['detailing', '세차·디테일링', 'Wash & detailing'], ['tint_ppf', '썬팅·PPF', 'Tint & PPF'], ['body_paint', '판금·도색', 'Body & paint'],
    ['glass', '유리', 'Glass'], ['towing', '견인', 'Towing'], ['dashcam_remote', '블랙박스·리모트 스타터 설치', 'Dashcam & remote start'], ['car_rental', '렌터카', 'Car rental']]),
  m('home_repair', '집 수리·시공', 'Home repair', [['plumbing', '배관', 'Plumbing'], ['drain', '하수구 막힘', 'Drain clog'], ['electrical', '전기', 'Electrical'], ['furnace', '난방·퍼니스', 'Furnace'],
    ['ac_heatpump', '에어컨·히트펌프', 'AC & heat pump'], ['water_heater', '온수기', 'Water heater'], ['roofing', '지붕', 'Roofing'], ['gutter', '홈통(거터)', 'Gutters'],
    ['window_door', '창문·문', 'Windows & doors'], ['renovation', '인테리어·리모델링', 'Renovation'], ['kitchen_bath', '주방·욕실 리모델링', 'Kitchen & bath'], ['painting', '페인트', 'Painting'],
    ['flooring', '바닥', 'Flooring'], ['tile', '타일', 'Tile'], ['drywall', '드라이월', 'Drywall'], ['carpentry', '목공·캐비닛', 'Carpentry'], ['basement', '지하실 공사', 'Basement'],
    ['waterproofing', '방수·누수', 'Waterproofing'], ['insulation', '단열', 'Insulation'], ['handyman', '핸디맨(잔수리)', 'Handyman'], ['furniture_assembly', '가구 조립', 'Furniture assembly'], ['tv_mount', 'TV 벽걸이 설치', 'TV mounting'], ['blinds', '블라인드·커튼', 'Blinds & curtains'], ['wallpaper', '도배·벽지', 'Wallpaper'], ['garage_door', '차고문', 'Garage doors'], ['ev_charger', '전기차 충전기 설치', 'EV charger install']]),
  m('appliance', '가전·기기 수리', 'Appliance repair', [['fridge', '냉장고', 'Fridge'], ['washer_dryer', '세탁기·건조기', 'Washer & dryer'], ['dishwasher', '식기세척기', 'Dishwasher'],
    ['oven', '오븐·레인지', 'Oven & range'], ['ac_indoor', '에어컨 실내기', 'Indoor AC'], ['boiler', '보일러', 'Boiler']]),
  m('yard', '마당·외부', 'Yard', [['lawn_mowing', '잔디깎이', 'Lawn mowing'], ['landscaping', '조경', 'Landscaping'], ['sod', '잔디 시공', 'Sod'], ['snow', '제설', 'Snow removal'],
    ['tree', '나무 가지치기·벌목', 'Tree care'], ['fence_deck', '울타리·데크', 'Fence & deck'], ['pressure_wash', '압력 세척', 'Pressure washing'], ['sprinkler', '스프링클러', 'Sprinklers'], ['window_cleaning', '창문 청소', 'Window cleaning']]),
  m('moving_cleaning', '이사·청소', 'Moving & cleaning', [['moving_local', '이사(로컬)', 'Local moving'], ['moving_long', '장거리 이사', 'Long-distance moving'], ['storage', '짐 보관', 'Storage'],
    ['junk', '폐기물 수거', 'Junk removal'], ['move_clean', '입주·퇴거 청소', 'Move-in/out cleaning'], ['house_clean', '정기 청소', 'House cleaning'], ['carpet', '카펫 청소', 'Carpet cleaning'],
    ['duct', '덕트 청소', 'Duct cleaning'], ['pest', '해충 방제', 'Pest control']]),
  m('fix', '고치기', 'Repairs', [['phone_tablet', '휴대폰·태블릿', 'Phone & tablet'], ['computer', '컴퓨터·노트북', 'Computer'], ['watch', '시계', 'Watch'], ['alteration', '옷 수선', 'Alterations'],
    ['shoe_bag', '신발·가방', 'Shoes & bags'], ['bike', '자전거', 'Bike'], ['locksmith', '열쇠·도어락', 'Locksmith'], ['instrument', '악기', 'Instruments']]),
  m('pet', '반려동물', 'Pets', [['grooming', '미용', 'Grooming'], ['boarding_daycare', '호텔·데이케어', 'Boarding & daycare'], ['walking', '산책', 'Dog walking'], ['training', '훈련', 'Training'], ['pet_sitting', '방문 돌봄', 'Pet sitting']]),
  m('life_etc', '생활 기타', 'Everyday', [['laundry', '세탁·드라이클리닝', 'Laundry & dry cleaning'], ['photo_studio', '사진관', 'Photo studio'], ['id_photo', '증명사진', 'ID photos'],
    ['printing', '인쇄', 'Printing'], ['flower', '꽃집 배달', 'Flower delivery'], ['shipping', '택배·포장', 'Shipping & packing'], ['eyewear', '안경(판매·맞춤)', 'Eyewear'], ['profile_photo', '프로필·졸업 사진', 'Profile & grad photos'], ['gear_rental', '스키·캠핑 장비 대여', 'Ski & camping rentals'], ['errand', '심부름·장보기 대행', 'Errands & grocery runs'], ['custom_cake', '레터링 케이크', 'Custom cakes']]),
  m('lessons', '교육·레슨', 'Lessons', [['tutoring', '과외·학원', 'Tutoring'], ['language', '영어·불어', 'English & French'], ['music', '음악 레슨', 'Music'], ['art', '미술', 'Art'],
    ['driving', '운전 연수', 'Driving'], ['swim', '수영', 'Swimming'], ['golf', '골프', 'Golf'], ['martial_arts', '태권도·무술', 'Martial arts'], ['ski_snowboard', '스키·스노보드', 'Ski & snowboard'], ['certificate', '자격증·직업 과정', 'Certificates & job courses'], ['test_prep', '시험·입시 대비', 'Test prep']]),
  m('fitness', '운동', 'Fitness', [['gym_pt', '헬스·PT', 'Gym & PT'], ['yoga_pilates', '요가·필라테스', 'Yoga & Pilates'], ['climbing', '클라이밍', 'Climbing'], ['dance', '댄스', 'Dance'], ['boxing', '복싱·킥복싱', 'Boxing & kickboxing']]),
  m('event_wedding', '행사·웨딩', 'Events & weddings', [['wedding_photo', '웨딩 촬영', 'Wedding photos'], ['snap', '스냅 촬영', 'Snapshots'], ['catering', '케이터링', 'Catering'],
    ['venue', '행사 대관', 'Venues'], ['party_deco', '파티 장식·풍선', 'Party decor'], ['dj_mc', 'DJ·MC', 'DJ & MC'], ['hanbok', '한복 대여·맞춤', 'Hanbok'], ['dol_party', '돌잔치', 'First-birthday party']]),
  m('care', '돌봄', 'Care', [['babysitter', '베이비시터', 'Babysitter'], ['postpartum', '산후조리·산후도우미', 'Postpartum care'], ['elder_care', '노인 돌봄', 'Elder care'], ['housekeeper', '가사도우미', 'Housekeeper']]),
  m('travel', '이동·여행', 'Getting around', [['airport_pickup', '공항 픽업·도시 간 이동', 'Airport & city transfers'], ['tour', '당일·가이드 투어', 'Day & guided tours'], ['settlement', '정착 도움(은행·폰·집 보기 동행)', 'Newcomer settling-in help']]),
];
// 크리스마스 마켓 입장료 (owner 2026-12-09): the same compare window under 페스티벌, a separate list so the 생활 서비스 chips never offer it.
export const ADMISSION_SUB = 'christmas_market';
export const ADMISSION_MIDS: ServiceMid[] = [
  m('festival', '페스티벌', 'Festivals', [[ADMISSION_SUB, '크리스마스 마켓', 'Christmas markets']]),
];
const ALL_MIDS = [...SERVICE_MIDS, ...ADMISSION_MIDS];
const SUB_MID = new Map(ALL_MIDS.flatMap(mid => mid.subs.map(sub => [sub.id, mid.id] as const)));
export const serviceSub = (id: string) => ALL_MIDS.flatMap(mid => mid.subs).find(sub => sub.id === id);

const TYPES = ['fixed', 'from', 'range', 'hourly'];
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const link = (v: unknown): v is string => {
  if (!text(v, 2500)) return false;
  try { const u = new URL(v); return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password; } catch { return false; }
};
const day = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && Number.isFinite(Date.parse(v));
const money = (v: unknown, free = false): v is number => typeof v === 'number' && Number.isFinite(v) && (free ? v >= 0 : v > 0) && v < 1_000_000;

// `free`: an admission can be 0 (무료); a service price of 0 is still dropped.
function readPrice(v: unknown, free: boolean): ServicePrice | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  if (!text(p.item, 200) || !money(p.price, free) || !TYPES.includes(p.type as string) || !text(p.unit, 120) || !link(p.sourceUrl) || !day(p.observedAt)) return null;
  if (p.max !== undefined && (!money(p.max, free) || p.max < p.price)) return null;
  return {
    item: p.item, ...(text(p.itemKo, 200) ? { itemKo: p.itemKo } : {}), ...(text(p.sub, 40) ? { sub: p.sub } : {}), price: p.price, ...(p.max !== undefined ? { max: p.max as number } : {}),
    type: p.type as ServicePriceType, unit: p.unit, ...(p.tax === 'included' || p.tax === 'extra' ? { tax: p.tax } : {}), ...(p.source === 'post' ? { source: 'post' as const } : {}),
    ...(p.unit === 'per_month' && money(p.biweekly) ? { biweekly: p.biweekly } : {}), ...(p.unit === 'per_month' && money(p.weekly) ? { weekly: p.weekly } : {}),
    sourceUrl: p.sourceUrl, observedAt: p.observedAt, ...(Number.isInteger(p.season) && (p.season as number) > 2000 && (p.season as number) < 2200 ? { season: p.season as number } : {}),
  };
}

/** Forgiving by design: a bad row or price is dropped, never the catalog the places came with. */
export function readCityServices(value: unknown): CityService[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>(), result: CityService[] = [];
  for (const v of value.slice(0, 5000)) {
    if (!v || typeof v !== 'object') continue;
    const s = v as Record<string, unknown>;
    if (!text(s.id, 120) || seen.has(s.id) || !text(s.name, 200) || !ALL_MIDS.some(mid => mid.id === s.mid) || !day(s.checkedAt) || !Array.isArray(s.subs)) continue;
    const subs = s.subs.filter((sub): sub is string => typeof sub === 'string' && SUB_MID.get(sub) === s.mid);
    if (!subs.length) continue;
    const free = ADMISSION_MIDS.some(mid => mid.id === s.mid), dates = s.dates as Record<string, unknown> | undefined;
    const prices = Array.isArray(s.prices) ? s.prices.slice(0, 200).map(price => readPrice(price, free)).filter((p): p is ServicePrice => !!p) : [];
    seen.add(s.id);
    result.push({
      id: s.id, name: s.name, mid: s.mid as string, subs, checkedAt: s.checkedAt, prices,
      ...(text(s.address, 300) ? { address: s.address } : {}), ...(Number.isFinite(s.lat) && Number.isFinite(s.lng) ? { lat: s.lat as number, lng: s.lng as number } : {}), ...(text(s.area, 300) ? { area: s.area } : {}),
      ...(link(s.website) ? { website: s.website } : {}), ...(link(s.bookingUrl) ? { bookingUrl: s.bookingUrl } : {}),
      ...(free && dates && day(dates.from) && day(dates.until) ? { dates: { from: dates.from as string, until: dates.until as string } } : {}),
      ...(free && text(s.hours, 600) ? { hours: s.hours as string } : {}), ...(free && text(s.freeTimes, 600) ? { freeTimes: s.freeTimes as string } : {}),
      ...(s.korean === true ? { korean: true as const } : {}), ...(s.chain === true ? { chain: true as const } : {}), ...(s.quoteOnly === true ? { quoteOnly: true as const } : {}),
    });
  }
  return result;
}

// Prices older than this turn grey and sink below the fresh ones (owner 2026-12-07 policy).
export const STALE_DAYS = 60;
export const isStale = (price: ServicePrice, now: number) => now - Date.parse(price.observedAt) > STALE_DAYS * 86_400_000;
/** A price compares only with the same item in the same unit (never 1회 with 시간당). */
export const itemKey = (price: ServicePrice) => `${price.itemKo ?? price.item}\u0000${price.unit}`;
// shortcut: a business in several subs whose prices carry no `sub` shows all of them under each; tag `sub` at collection when that gets noisy.
export const pricesIn = (service: CityService, sub: string) => service.prices.filter(price => !price.sub || price.sub === sub);
/** The cheapest of an item's prices from the newest season (a kept last-year price never stands in for this year's). */
export const bestPrice = (prices: ServicePrice[]) => [...prices].sort((a, b) => (b.season ?? 0) - (a.season ?? 0) || a.price - b.price)[0];
/** The same item's price one season earlier, when the business has it; a new season shows last year's value under the price. */
export const lastSeason = (service: CityService, price: ServicePrice) =>
  price.season ? service.prices.find(other => other.season === price.season! - 1 && itemKey(other) === itemKey(price)) : undefined;
/** `+$1`, `−$2`, or 같아요 against last year. */
export const seasonChange = (price: ServicePrice, was: ServicePrice, same = '같아요') =>
  price.price === was.price ? same : `${price.price > was.price ? '+' : '−'}${dollars(Math.abs(price.price - was.price))}`;

export const servicesIn = (services: CityService[], sub: string) => services.filter(service => service.subs.includes(sub));
export function serviceCounts(services: CityService[]) {
  const counts = new Map<string, number>();
  for (const service of services) {
    counts.set(service.mid, (counts.get(service.mid) ?? 0) + 1);
    for (const sub of service.subs) counts.set(sub, (counts.get(sub) ?? 0) + 1);
  }
  return counts;
}

export type ServiceItem = { key: string; label: string; unit: string; shops: number };
/** The items of one sub, those more businesses price first. */
// English for the comparison names the collection writes on purpose, so one shop's plan name ("Move") never names the group.
const ITEM_EN: Record<string, string> = {
  '월 회원권': 'Monthly membership', '연 회원권': 'Annual membership', '1회 이용권': 'Day pass', 'PT 1회': 'PT session',
  '1회 수업': 'Drop-in class', '10회권': '10-class pack', '일반 입장': 'General admission',
};
/** English label of a group: its fixed name, else the item text most of its shops use (shortest on a tie). */
function englishLabel(ko: string | undefined, names: Map<string, number>) {
  if (ko && ITEM_EN[ko]) return ITEM_EN[ko];
  return [...names].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]))[0][0];
}
export function serviceItems(services: CityService[], sub: string, language: 'ko' | 'en' = 'ko'): ServiceItem[] {
  const items = new Map<string, ServiceItem & { ids: Set<string>; names: Map<string, number>; ko?: string }>();
  for (const service of servicesIn(services, sub)) for (const price of pricesIn(service, sub)) {
    const key = itemKey(price), item = items.get(key) ?? { key, label: price.itemKo ?? price.item, unit: price.unit, shops: 0, ids: new Set<string>(), names: new Map<string, number>(), ko: price.itemKo };
    if (!item.ids.has(service.id)) item.names.set(price.item.trim(), (item.names.get(price.item.trim()) ?? 0) + 1);
    item.ids.add(service.id); item.shops = item.ids.size; items.set(key, item);
  }
  if (language === 'en') for (const item of items.values()) item.label = englishLabel(item.ko, item.names);
  return [...items.values()].sort((a, b) => b.shops - a.shops || a.label.localeCompare(b.label)).map(({ ids: _ids, names: _names, ko: _ko, ...item }) => item);
}

export type ServiceSort = 'price' | 'recommended' | 'near';
export type ServiceRow = { service: CityService; price: ServicePrice; stale: boolean };
export type ServiceComparison = { priced: ServiceRow[]; quotes: CityService[]; none: CityService[]; low?: number; median?: number; high?: number };
/** One item's prices across the businesses of a sub, plus those that ask for a quote or do not list this item. */
export function compareServices(services: CityService[], sub: string, key: string | null, sort: ServiceSort, now: number, km?: (service: CityService) => number | null): ServiceComparison {
  const priced: ServiceRow[] = [], quotes: CityService[] = [], none: CityService[] = [];
  for (const service of servicesIn(services, sub)) {
    const match = key ? bestPrice(pricesIn(service, sub).filter(price => itemKey(price) === key)) : undefined;
    if (match) priced.push({ service, price: match, stale: isStale(match, now) });
    else if (service.quoteOnly || !service.prices.length) quotes.push(service);
    else none.push(service);
  }
  const fresh = priced.filter(row => !row.stale).map(row => row.price.price).sort((a, b) => a - b);
  const low = fresh[0], high = fresh.at(-1);
  const byPrice = (a: ServiceRow, b: ServiceRow) => a.price.price - b.price.price || Number(a.price.type !== 'fixed') - Number(b.price.type !== 'fixed');
  // 추천순: cheaper, a fixed price and a recent check count; no business can pay for a place (owner 2026-12-07 "광고 없음").
  const score = (row: ServiceRow) => 0.6 * (high && low !== undefined && high > low ? (high - row.price.price) / (high - low) : 1)
    + 0.25 * Number(row.price.type === 'fixed') + 0.15 * Math.max(0, 1 - (now - Date.parse(row.price.observedAt)) / (STALE_DAYS * 86_400_000));
  // 가까운 순: nearest first, a business without coordinates (visit-only) last; the old order breaks ties.
  const far = (service: CityService) => km?.(service) ?? Infinity;
  priced.sort((a, b) => Number(a.stale) - Number(b.stale) || (sort === 'near' ? far(a.service) - far(b.service) || byPrice(a, b) : sort === 'price' ? byPrice(a, b) : score(b) - score(a) || byPrice(a, b)));
  if (sort === 'near') { quotes.sort((a, b) => far(a) - far(b)); none.sort((a, b) => far(a) - far(b)); }
  const median = fresh.length ? (fresh.length % 2 ? fresh[(fresh.length - 1) / 2] : (fresh[fresh.length / 2 - 1] + fresh[fresh.length / 2]) / 2) : undefined;
  return { priced, quotes, none, low, median, high };
}

const UNITS: Record<string, [string, string]> = {
  per_service: ['1회', 'per service'], per_visit: ['1회 방문', 'per visit'], per_session: ['1회', 'per session'], per_package: ['패키지', 'per package'],
  per_lesson: ['1회 레슨', 'per lesson'], per_class: ['1회 수업', 'per class'], per_hour: ['시간당', 'per hour'], per_half_hour: ['30분', 'per 30 min'],
  per_month: ['한 달', 'per month'], per_year: ['1년', 'per year'], per_term: ['한 학기', 'per term'], per_day: ['하루', 'per day'], per_night: ['1박', 'per night'],
  per_lb: ['파운드당', 'per lb'], per_item: ['개당', 'per item'], per_room: ['방 하나', 'per room'], per_person: ['1인', 'per person'], per_pack: ['묶음', 'per pack'],
  per_load: ['1회 분량', 'per load'], per_drop_in: ['1회 입장', 'per drop-in'], per_sqft: ['제곱피트당', 'per sq ft'], per_linear_ft: ['길이 1피트당', 'per linear ft'],
};
/** `per_hour (2 movers + truck)` → `시간당 · 2 movers + truck`. */
export function unitLabel(unit: string, language: 'ko' | 'en') {
  const match = /^([a-z_]+)(?:\s*\((.+)\))?$/.exec(unit.trim());
  const base = match && UNITS[match[1]] ? UNITS[match[1]][language === 'en' ? 1 : 0] : unit;
  return match?.[2] ? `${base} · ${match[2]}` : base;
}
// Thousands get commas: $1,200, $1,234.50.
export const dollars = (value: number) => `$${(Number.isInteger(value) ? String(value) : value.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
/** $40, $40 ~ (a starting price), $40–60; the unit line says 시간당. */
export function priceLabel(price: ServicePrice, free = '무료') {
  if (price.price === 0) return free;
  if (price.type === 'range' && price.max) return `${dollars(price.price)}–${dollars(price.max).slice(1)}`;
  return (price.biweekly || price.weekly ? '≈' : '') + dollars(price.price) + (price.type === 'from' ? '\u00a0~' : '');
}

/** A member's receipt price (20261208120000_service_price_reports.sql). Only `approved` ones reach the compare. */
export type ServiceReceipt = {
  id: string; serviceId: string; sub: string; item: string; unit: string; price: number; tax: 'included' | 'extra'; paidOn: string;
  status: 'pending' | 'approved' | 'rejected'; mine: boolean; note?: string;
  /** A business that was not on the list (serviceId 'report:<id>'): its name and its address or link. */
  name?: string; place?: string;
};

/** Approved member reports of businesses that were not on the list, as compare entries without a map pin (no coordinates). */
export function reportedServices(receipts: ServiceReceipt[]): CityService[] {
  return receipts.flatMap((r): CityService[] => {
    const mid = SERVICE_MIDS.find(value => value.subs.some(sub => sub.id === r.sub));
    if (r.status !== 'approved' || !r.name || !r.place || !mid) return [];
    const link = /^https?:\/\//i.test(r.place);
    return [{ id: r.serviceId, name: r.name, mid: mid.id, subs: [r.sub], ...(link ? { website: r.place } : { address: r.place }), checkedAt: r.paidOn,
      prices: [{ item: r.item, sub: r.sub, price: r.price, type: 'fixed', unit: r.unit, tax: r.tax, source: 'receipt', sourceUrl: '', observedAt: r.paidOn }] }];
  });
}
/** Approved receipts replace the same item's older page price of that business; a page price checked after the receipt date wins. */
export function withReceiptPrices(services: CityService[], receipts: ServiceReceipt[]): CityService[] {
  const approved = receipts.filter(r => r.status === 'approved').sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  if (!approved.length) return services;
  return services.map(service => {
    let prices = service.prices;
    const done = new Set<string>();
    for (const r of approved) {
      const key = `${r.item}\u0000${r.unit}`;
      if (r.serviceId !== service.id || !service.subs.includes(r.sub) || done.has(r.sub + key)) continue;
      done.add(r.sub + key);
      const same = (price: ServicePrice) => itemKey(price) === key && (!price.sub || price.sub === r.sub);
      const page = prices.filter(same).sort((a, b) => a.price - b.price);
      if (page.some(price => price.source !== 'receipt' && price.observedAt.slice(0, 10) > r.paidOn)) continue;
      const was = page.find(price => price.source !== 'receipt');
      prices = [...prices.filter(price => !same(price)), {
        item: was?.item ?? r.item, ...(was?.itemKo ? { itemKo: was.itemKo } : {}), ...(was ? was.sub ? { sub: was.sub } : {} : { sub: r.sub }),
        price: r.price, type: 'fixed', unit: r.unit, tax: r.tax, source: 'receipt', sourceUrl: '', observedAt: r.paidOn,
        ...(was ? { was: { price: was.price, observedAt: was.observedAt } } : {}),
      }];
    }
    return prices === service.prices ? service : { ...service, prices };
  });
}
