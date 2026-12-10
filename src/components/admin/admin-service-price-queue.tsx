import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AdminButton, AdminCard, AdminPill } from '@/components/admin/admin-ui';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { loadAdminServicePriceReports, loadAdminServiceReceiptUrl, reviewAdminServicePriceReport, type AdminServicePriceReport } from '@/lib/admin-data';
import { useAuth } from '@/lib/auth';
import { unitLabel } from '@/lib/city-services';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { supabase } from '@/lib/supabase';

const A = Colors.admin;
const REASONS = ['영수증이 흐려요', '금액이 달라요', '다른 비즈니스예요', '카드번호가 보여요'];
const money = (value: number) => `$${Number.isInteger(value) ? value : value.toFixed(2)}`;
const days = (paidOn: string) => Math.round((Date.now() - Date.parse(`${paidOn}T12:00:00`)) / 86_400_000);

// 신고 관리 옆: 회원이 영수증으로 알려 준 생활 서비스 가격. 승인하면 비교 창에 '회원 영수증 · 날짜'로 바로 보여요.
export function AdminServicePriceQueue(props: { localPreview?: boolean }) {
  const { me } = useAuth();
  return <Queue key={me.id} {...props} />;
}

function Queue({ localPreview = false }: { localPreview?: boolean }) {
  const { play } = useInteractionFeedback();
  const [rows, setRows] = useState<AdminServicePriceReport[] | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(''), [revision, setRevision] = useState(0);
  const [photo, setPhoto] = useState<{ path: string; url: string } | null>(null), [rejecting, setRejecting] = useState('');
  const request = useRef(0);
  useEffect(() => {
    if (localPreview) return;
    const tracker = request, token = ++tracker.current;
    loadAdminServicePriceReports(supabase)
      .then(next => { if (token === tracker.current) setRows(next); })
      .catch(() => { if (token === tracker.current) setError('영수증 가격 제보를 불러오지 못했어요. 권한과 연결 상태를 확인해 주세요.'); });
    return () => { tracker.current++; };
  }, [localPreview, revision]);

  async function run(key: string, action: () => Promise<void>, done: string) {
    if (busy) return;
    setBusy(key); setError(''); setNotice('');
    try { await action(); play('success'); setNotice(done); setPhoto(null); setRejecting(''); setRevision(value => value + 1); }
    catch { play('warning'); setError('처리하지 못했어요. 새로고침해서 지금 상태를 다시 확인해 주세요.'); }
    finally { setBusy(''); }
  }
  async function openPhoto(path: string) {
    try { setPhoto({ path, url: await loadAdminServiceReceiptUrl(supabase, path) }); }
    catch { play('warning'); setError('영수증 사진을 열지 못했어요.'); }
  }

  return <View style={styles.queue}>
    {error ? <ThemedText type="small" accessibilityRole="alert" style={{ color: A.danger }}>{error}</ThemedText> : null}
    {notice ? <ThemedText type="small" accessibilityLiveRegion="polite">{notice}</ThemedText> : null}
    <AdminCard icon="$" tone="warning" title="영수증 가격 제보" count={rows?.length}
      info={['회원이 생활 서비스 비즈니스에서 낸 가격을 영수증 사진과 함께 보낸 거예요. 보낸 사람은 숨기고, 사진을 열 때마다 기록이 남아요.',
        '승인하면 지도 비교 창에 ‘회원 영수증 · 날짜’로 바로 보여요. 승인·반려 모두 보낸 사람에게 알림이 가고, 사진은 30일 뒤에 지워져요.']}
      action={<AdminButton label="새로고침" accessibilityLabel="영수증 가격 제보 새로고침" disabled={!!busy || localPreview} onPress={() => setRevision(value => value + 1)} />}>
      {localPreview && <ThemedText type="small">미리보기에서는 운영 제보를 조회하지 않아요.</ThemedText>}
      {rows && !rows.length && <ThemedText type="small" style={{ color: A.textSecondary }}>확인할 영수증이 없어요.</ThemedText>}
      {rows?.map(row => {
        const price = Number(row.price), current = row.current == null ? null : Number(row.current), ago = days(row.paidOn);
        return <View key={row.id} style={styles.item}>
          <View style={styles.itemHead}>
            <ThemedText type="smallBold" style={styles.flex} numberOfLines={2}>{row.serviceName ?? '목록에서 빠진 비즈니스'}</ThemedText>
            {row.senderApproved > 0 && <AdminPill label={`이 회원 승인 ${row.senderApproved}번`} />}
          </View>
          <ThemedText type="small">{`${row.item} · ${unitLabel(row.unit, 'ko')} · ${money(price)} · ${row.tax === 'included' ? '세금 포함' : '세금 빼고'}`}</ThemedText>
          <ThemedText type="small" style={{ color: A.textSecondary }}>
            {[`받은 날 ${row.paidOn.slice(5)} (${ago <= 0 ? '오늘' : `${ago}일 전`})`,
              current == null ? '지금 비교 창에 이 항목 값 없음' : `지금 ${money(current)} → ${price >= current ? '+' : '−'}${money(Math.abs(price - current))}`].join(' · ')}
          </ThemedText>
          {photo?.path === row.photoPath
            ? <Image source={{ uri: photo.url }} contentFit="contain" style={styles.photo} accessibilityLabel={`${row.serviceName ?? ''} 영수증 사진`} />
            : <AdminButton label="사진 열기" accessibilityLabel={`${row.serviceName ?? ''} 영수증 사진 열기`} disabled={!!busy} onPress={() => void openPhoto(row.photoPath)} />}
          <View style={styles.actions}>
            <AdminButton label="승인 · 비교 창 반영" kind="primary" busy={busy === `${row.id}:yes`} disabled={!!busy || photo?.path !== row.photoPath}
              onPress={() => void run(`${row.id}:yes`, () => reviewAdminServicePriceReport(supabase, row.id, true), '승인했어요. 비교 창에 바로 보여요.')} />
            <AdminButton label="반려" busy={busy.startsWith(`${row.id}:no`)} disabled={!!busy} onPress={() => setRejecting(rejecting === row.id ? '' : row.id)} />
          </View>
          {rejecting === row.id && <View style={styles.actions}>
            {REASONS.map(reason => <AdminButton key={reason} label={reason} kind="danger" busy={busy === `${row.id}:no:${reason}`} disabled={!!busy}
              onPress={() => void run(`${row.id}:no:${reason}`, () => reviewAdminServicePriceReport(supabase, row.id, false, reason), '반려했어요. 사유를 보낸 사람에게 알렸어요.')} />)}
          </View>}
        </View>;
      })}
    </AdminCard>
  </View>;
}

const styles = StyleSheet.create({
  queue: { gap: Spacing.two, paddingTop: Spacing.three },
  item: { gap: 4, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: A.line },
  itemHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  flex: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: 4 },
  photo: { width: '100%', height: 320, borderRadius: 10, backgroundColor: A.backgroundElement },
});
