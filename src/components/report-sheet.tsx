import { useLanguage } from '@/hooks/use-language';
import { SymbolView } from '@/components/symbol-view';
import { Pressable } from '@/components/analytics-controls';
import { useLayoutEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, KeyboardAvoidingView, Modal, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';

import { ClayPillFill, useClay } from '@/components/clay';
import { ThemedText } from '@/components/themed-text';
import { ControlMotion, ControlStyles, IconSize, controlPresentation } from '@/constants/design-system';
import { Depth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useChatIdentity } from '@/hooks/use-chat-identity';
import { chatBusinessIdentity } from '@/lib/chat-identity';
import { useAuth } from '@/lib/auth';
import { blockBusiness, blockUser, reportContent, type ConversationPreview, type ReportReason, type ReportTarget } from '@/lib/community-data';
import { blockBusinessConversation, reportBusinessChatMessage, reportBusinessConversation } from '@/lib/business-chat';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { supabase } from '@/lib/supabase';

const REASONS: ReportReason[] = ['spam', 'harassment', 'hate', 'sexual', 'privacy', 'other'];
// 부동산·구인구직·중고거래 글에서만 맨 위에 '허위 매물·사기'를 둔다.
const LISTING_REASONS: ReportReason[] = ['scam', ...REASONS];

export function ReportSheet({
  visible,
  targetType,
  targetId,
  reportedUserId,
  reportedBusinessId,
  reportedNickname = '비즈니스 답변',
  title,
  businessConversation,
  listing = false,
  onClose,
}: {
  visible: boolean;
  targetType: ReportTarget;
  targetId: string;
  reportedUserId?: string;
  reportedBusinessId?: string;
  reportedNickname?: string;
  /** What is being reported when it isn't the person, e.g. 이 모임 신고하기. Blocking still names the person. */
  title?: string;
  businessConversation?: ConversationPreview;
  listing?: boolean;
  onClose: () => void;
}) {
  const { tr, t } = useLanguage();
  // A post or comment report names what is reported, with its author under it (QA I-post-04).
  const byline = targetType === 'post' || targetType === 'comment';
  const heading = title ?? (targetType === 'post' ? t.report.postTitle : targetType === 'comment' ? t.report.commentTitle : t.report.title(reportedNickname));
  const theme = useTheme();
  const clay = useClay();
  const insets = useSafeAreaInsets();
  const { me } = useAuth();
  const asBusinessId = useChatIdentity()?.id ?? null;
  const { play } = useInteractionFeedback();
  const reducedMotion = useReducedMotion();
  const { height: screenHeight } = useWindowDimensions();
  const [sheetOffset] = useState(() => new Animated.Value(screenHeight));
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [blockAfter, setBlockAfter] = useState(false);
  const scopeKey = `${me.id}:${asBusinessId ?? 'personal'}:${targetType}:${targetId}:${businessConversation?.id ?? ''}:${visible}`;
  const [submission, setSubmission] = useState({ scope: scopeKey, busy: false });
  if (submission.scope !== scopeKey) setSubmission({ scope: scopeKey, busy: false });
  const submitting = submission.scope === scopeKey && submission.busy;
  const request = useRef<{ active: boolean; busy: boolean } | null>(null);
  useLayoutEffect(() => {
    const operation = { active: visible, busy: false };
    request.current = operation;
    return () => { operation.active = false; if (request.current === operation) request.current = null; };
  }, [visible, scopeKey]);

  const close = () => {
    const operation = request.current;
    if (!operation?.active) return;
    operation.active = false;
    const finish = () => {
      if (request.current !== operation) return;
      setReason(null);
      setDetails('');
      setBlockAfter(false);
      setSubmission({ scope: scopeKey, busy: false });
      onClose();
    };
    if (reducedMotion) { finish(); return; }
    Animated.timing(sheetOffset, { toValue: screenHeight, duration: ControlMotion.sheetCloseMs, easing: Easing.in(Easing.quad), useNativeDriver: true })
      .start(({ finished }) => { if (finished) finish(); });
  };

  const submit = async () => {
    const operation = request.current;
    const valid = () => !!operation?.active && request.current === operation && (chatBusinessIdentity(me.id)?.id ?? null) === asBusinessId;
    if (!reason || !operation || operation.busy || !valid()) return;
    if (businessConversation && (chatBusinessIdentity(me.id)?.id ?? null) !== (businessConversation.selfIdentity?.kind === 'business' ? businessConversation.selfIdentity.id : null)) return;
    operation.busy = true;
    setSubmission({ scope: scopeKey, busy: true });
    try {
      if (businessConversation && targetType === 'business') await reportBusinessConversation(supabase, businessConversation, reason, details);
      else if (businessConversation) await reportBusinessChatMessage(supabase, businessConversation, targetId, reason, details);
      else await reportContent(supabase, targetType, targetId, reason, details, me.id);
      if (!valid()) return;
      if (blockAfter && (reportedUserId || reportedBusinessId)) {
        try {
          if (businessConversation) await blockBusinessConversation(supabase, businessConversation);
          else if (reportedBusinessId) await blockBusiness(supabase, me.id, reportedBusinessId);
          else await blockUser(supabase, me.id, reportedUserId!);
        } catch {
          if (!valid()) return;
          close();
          play('warning');
          Alert.alert(t.report.doneTitle, t.report.doneButBlockFailed);
          return;
        }
      }
      if (!valid()) return;
      close();
      play('warning');
      Alert.alert(t.report.doneTitle, blockAfter ? t.report.doneBlocked
        : targetType === 'user' ? tr("운영팀에 신고를 전달했어요. 활동 내역을 살펴볼게요.") : t.report.doneBody);
    } catch (error) {
      if (!valid()) return;
      play('warning');
      // Before the server can take a whole-conversation report, a message report still reaches the safety team.
      if (error instanceof Error && error.message === 'BUSINESS_REPORT_UNAVAILABLE') { close(); Alert.alert(t.report.errorTitle, tr('아직 대화 전체는 신고할 수 없어요. 문제가 된 메시지를 길게 눌러 신고해 주세요.')); return; }
      Alert.alert(t.report.errorTitle, t.report.errorBody);
    } finally {
      operation.busy = false;
      if (valid()) setSubmission({ scope: scopeKey, busy: false });
    }
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close}
      onShow={() => { sheetOffset.setValue(screenHeight); if (reducedMotion) sheetOffset.setValue(0); else Animated.timing(sheetOffset, { toValue: 0, duration: ControlMotion.expandMs, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }}>
      <KeyboardAvoidingView behavior="padding" style={[styles.backdrop, { paddingTop: insets.top }]}>
        {/* The dim follows the sheet: it darkens as the sheet rises and clears as it slides away. */}
        <Animated.View pointerEvents="none" style={[styles.scrim, { opacity: sheetOffset.interpolate({ inputRange: [0, screenHeight], outputRange: [1, 0], extrapolate: 'clamp' }) }]} />
        <Pressable analyticsId="components_report-sheet.pressable.1"
          style={styles.backdropDismiss}
          onPress={() => { play('selection'); close(); }}
          accessibilityRole="button"
          accessibilityLabel={t.report.close}
        />
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={heading}
          style={[styles.sheet, { backgroundColor: theme.card, paddingBottom: Math.max(insets.bottom, Spacing.three), transform: [{ translateY: sheetOffset }] }]}>
          <View style={styles.header}>
            <View style={styles.copy}>
              <ThemedText type="subtitle">{heading}</ThemedText>
              {byline && <ThemedText type="small" themeColor="textSecondary">{t.report.author(reportedNickname)}</ThemedText>}
              <ThemedText type="small" themeColor="textSecondary">{t.report.body}</ThemedText>
            </View>
            {/* The same X as every other sheet (QA E32-2). */}
            <Pressable analyticsId="components_report-sheet.pressable.2" onPress={() => { play('selection'); close(); }} accessibilityRole="button" accessibilityLabel={t.report.close}
              style={({ pressed }) => [ControlStyles.icon, controlPresentation(theme, { tone: 'ghost', pressed }).container]}>
              <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={IconSize.inline} tintColor={theme.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={styles.formScroll} contentContainerStyle={styles.formContent}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <View style={styles.reasons} accessibilityRole="radiogroup">
            {(listing ? LISTING_REASONS : REASONS).map((item) => {
              const selected = reason === item;
              return (
                <Pressable lens analyticsId="components_report-sheet.pressable.3"
                  key={item}
                  onPress={() => { play('selection'); setReason(item); }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.reason,
                    clay ? styles.clayPad : Depth.control,
                    clay ? { borderColor: 'transparent', backgroundColor: 'transparent' } : { borderColor: selected ? theme.accent : theme.line, backgroundColor: selected ? theme.backgroundElement : theme.card, },
                  ]}>
                  {clay && <ClayPillFill kind={selected ? 'on' : 'white'} />}
                  <ThemedText type={selected ? 'smallBold' : 'small'} style={clay && { color: selected ? theme.accentInk : theme.text }}>{t.report.reasons[item]}</ThemedText>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={details}
            onChangeText={setDetails}
            onFocus={() => play('selection')}
            maxLength={1000}
            multiline
            placeholder={t.report.details}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel={t.report.details}
            style={[styles.details, { color: theme.text, borderColor: theme.line, backgroundColor: theme.background }]}
          />

          {!!(reportedBusinessId || reportedUserId) && reportedUserId !== me.id && (
            <Pressable analyticsId="components_report-sheet.pressable.4"
                  onPress={() => { play('selection'); setBlockAfter((value) => !value); }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: blockAfter }}
                  style={({ pressed }) => [styles.blockRow, { opacity: pressed ? 0.65 : 1 }]}>
              <View style={[styles.checkbox, { borderColor: blockAfter ? theme.accent : theme.textSecondary, backgroundColor: blockAfter ? theme.accent : theme.card }]}>
                {blockAfter && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} tintColor={theme.accentInk} />}
              </View>
              <View style={styles.copy}>
                <ThemedText type="smallBold">{t.report.block(reportedNickname)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">{t.report.blockBody}</ThemedText>
              </View>
            </Pressable>
          )}
          </ScrollView>

          <Pressable lens analyticsId="components_report-sheet.pressable.5"
            onPress={() => { play('selection'); void submit(); }}
            disabled={!reason || submitting}
            accessibilityRole="button"
            accessibilityState={{ disabled: !reason || submitting, busy: submitting }}
            style={({ pressed }) => [styles.submit, clay ? styles.clayWide : Depth.control, { backgroundColor: clay ? 'transparent' : theme.accent, borderBottomColor: theme.accentDepth, borderBottomWidth: clay ? 0 : 3, opacity: !reason || submitting ? 0.55 : 1, }]}>
            {clay && <ClayPillFill kind="cta" />}
            <ThemedText type="smallBold" style={{ color: theme.accentInk }}>
              {submitting ? t.report.submitting : t.report.submit}
            </ThemedText>
          </Pressable>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.4)' },
  backdropDismiss: { position: 'absolute', inset: 0 },
  sheet: { maxHeight: '100%', paddingHorizontal: Spacing.four, paddingTop: Spacing.four, gap: Spacing.three, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  formScroll: { flexGrow: 0, flexShrink: 1 },
  formContent: { gap: Spacing.three },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.three },
  copy: { flex: 1, gap: Spacing.one },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  reason: { minHeight: 42, justifyContent: 'center', paddingHorizontal: Spacing.three, borderWidth: 1, borderRadius: 8 },
  clayPad: { overflow: 'visible', paddingHorizontal: 18 },
  clayWide: { overflow: 'visible', paddingHorizontal: 24 },
  details: { minHeight: 88, maxHeight: 160, padding: Spacing.three, textAlignVertical: 'top', borderWidth: 1, borderRadius: 8 },
  // 체크칸은 설명 가운데가 아니라 제목 줄(19pt)에 맞춘다(QA dz-report-check).
  blockRow: { minHeight: 52, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingVertical: Spacing.two },
  checkbox: { width: 24, height: 24, marginTop: -2.5, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 6 },
  submit: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
});
