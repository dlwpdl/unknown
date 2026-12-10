import type { SupabaseClient } from '@supabase/supabase-js';

import type { ServiceReceipt } from './city-services.ts';
import { estimatedBase64Bytes, MAX_IMAGE_BYTES } from './image-upload.ts';
import { merchantEventId } from './merchant-source.ts';

// Server contract: supabase/migrations/20261208120000_service_price_reports.sql.
export const SERVICE_RECEIPT_BUCKET = 'service-price-receipts';
export type ServiceReceiptInput = { cityId: string; serviceId: string; sub: string; item: string; unit: string; price: number; tax: 'included' | 'extra'; paidOn: string };
/** A business that is not on the list (20261209130000_service_business_reports.sql): a photo, a link or both as evidence. */
export type ServiceBusinessInput = { cityId: string; sub: string; name: string; place: string; item: string; price: number; tax: 'included' | 'extra'; paidOn: string; evidenceUrl: string };

const STATUSES = ['pending', 'approved', 'rejected'];
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
/** Forgiving: a bad row is dropped, never the business list. */
export function readServiceReceipts(value: unknown): ServiceReceipt[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(v => {
    const r = (v ?? {}) as Record<string, unknown>;
    const price = typeof r.price === 'string' ? Number(r.price) : r.price;
    if (!text(r.id, 64) || !text(r.serviceId, 160) || !text(r.sub, 40) || !text(r.item, 120) || !text(r.unit, 120) || typeof price !== 'number' || !(price > 0)
      || (r.tax !== 'included' && r.tax !== 'extra') || typeof r.paidOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.paidOn) || !STATUSES.includes(r.status as string)) return [];
    return [{ id: r.id, serviceId: r.serviceId, sub: r.sub, item: r.item, unit: r.unit, price, tax: r.tax, paidOn: r.paidOn,
      status: r.status as ServiceReceipt['status'], mine: r.mine === true, ...(text(r.note, 300) ? { note: r.note } : {}),
      ...(text(r.name, 120) && text(r.place, 300) ? { name: r.name, place: r.place } : {}) }];
  });
}

export async function loadServiceReceipts(client: SupabaseClient, cityId: string) {
  const result = await client.rpc('get_service_price_reports', { p_city_id: cityId });
  if (result.error) throw new Error(result.error.message);
  return readServiceReceipts(result.data);
}

async function uploadReceipt(client: SupabaseClient, userId: string, base64: string) {
  if (estimatedBase64Bytes(base64) > MAX_IMAGE_BYTES + 2) throw new Error('IMAGE_TOO_LARGE');
  const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0)).buffer;
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('IMAGE_TOO_LARGE');
  const path = `${userId}/${merchantEventId()}.webp`;
  const upload = await client.storage.from(SERVICE_RECEIPT_BUCKET).upload(path, bytes, { contentType: 'image/webp', upsert: false });
  if (upload.error) throw new Error(upload.error.message);
  // An upload that is never sent is removed by the daily cleanup after a day.
  return path;
}

/** Uploads the covered receipt (webp) and sends the report; nothing is public until an admin approves it. */
export async function sendServiceReceipt(client: SupabaseClient, userId: string, input: ServiceReceiptInput, base64: string): Promise<string> {
  const path = await uploadReceipt(client, userId, base64);
  const result = await client.rpc('submit_service_price_report', { p_city_id: input.cityId, p_service_id: input.serviceId, p_sub: input.sub,
    p_item: input.item.trim(), p_unit: input.unit, p_price: input.price, p_tax: input.tax, p_paid_on: input.paidOn, p_path: path });
  if (result.error) throw new Error(result.error.message);
  return result.data as string;
}

export const isEvidenceUrl = (value: string) => /^https:\/\/[^\s]{4,490}$/.test(value.trim());

/** A business that is not on the list, with a covered photo (base64) and/or a link; the admin queue checks it first. */
export async function sendServiceBusiness(client: SupabaseClient, userId: string, input: ServiceBusinessInput, base64: string | null): Promise<string> {
  const link = input.evidenceUrl.trim();
  if (!base64 && !isEvidenceUrl(link)) throw new Error('INVALID_SERVICE_PRICE_REPORT');
  const path = base64 ? await uploadReceipt(client, userId, base64) : null;
  const result = await client.rpc('submit_service_business_report', { p_city_id: input.cityId, p_sub: input.sub, p_name: input.name.trim(),
    p_place: input.place.trim(), p_item: input.item.trim(), p_price: input.price, p_tax: input.tax, p_paid_on: input.paidOn,
    p_path: path, p_evidence_url: isEvidenceUrl(link) ? link : null });
  if (result.error) throw new Error(result.error.message);
  return result.data as string;
}

/** tr() keys for server errors; anything else gets the generic line. */
export const SERVICE_RECEIPT_ERRORS: Record<string, string> = {
  PHOTO_DUPLICATE: '이미 보낸 영수증 사진이에요.',
  RATE_LIMITED: '제보는 하루에 5번까지 보낼 수 있어요. 내일 다시 보내 주세요.',
  SERVICE_NOT_FOUND: '이 비즈니스 정보가 바뀌었어요. 비교 창을 다시 열어 주세요.',
  INVALID_SERVICE_PRICE_REPORT: '금액·날짜를 확인해 주세요. 받은 날은 최근 6개월 안이어야 해요.',
  IMAGE_TOO_LARGE: '사진이 너무 커요. 다른 사진을 골라 주세요.',
};
export const serviceReceiptError = (failure: unknown) => {
  const message = failure instanceof Error ? failure.message : '';
  return SERVICE_RECEIPT_ERRORS[Object.keys(SERVICE_RECEIPT_ERRORS).find(code => message.includes(code)) ?? ''] ?? '보내지 못했어요. 잠시 후 다시 해 주세요.';
};
