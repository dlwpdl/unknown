import { useLanguage } from '@/hooks/use-language';
import { SymbolView } from '@/components/symbol-view';
import { Pressable } from '@/components/analytics-controls';
import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type KeyDownEvent } from 'react-native';
import { ClayPillFill, useClay } from '@/components/clay';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { ageOnDate, formatDateOfBirth, PERSONAL_INFO_GENDERS, PERSONAL_INFO_NOTICE, validatePersonalInfo } from '@/lib/personal-info';

export type PersonalInfoDraft = { fullName: string; dateOfBirth: string; accepted: boolean; gender: string };


export function PersonalInfoFields({ value, onChange, disabled = false, showConsent = true }: {
  value: PersonalInfoDraft; onChange: (value: PersonalInfoDraft) => void; disabled?: boolean; showConsent?: boolean;
}) {
  const { tr } = useLanguage();
  const GENDER_OPTIONS = [...Object.entries(PERSONAL_INFO_GENDERS).map(([value, label]) => ({ value, label })), { value: '', get label() { return tr("선택 안 함"); } }];
  const theme = useTheme(), clay = useClay();
  const { play } = useInteractionFeedback();
  const [touched, setTouched] = useState(false);
  const [choseNone, setChoseNone] = useState(false);
  const error = validatePersonalInfo(value.fullName, value.dateOfBirth, value.gender);
  const age = !error && value.dateOfBirth ? ageOnDate(value.dateOfBirth) : null;
  const toggleConsent = () => { if (!disabled) { play('selection'); onChange({ ...value, accepted: !value.accepted }); } };
  return <View style={styles.section}>
    <ThemedText type="smallBold" accessibilityRole="header" aria-level={2}>{tr("비공개 계정 정보 · 선택")}</ThemedText>
    {/* The consent notice below says the same and more, so the short version shows only without it (QA A-set-08). */}
    {!showConsent && <ThemedText type="small" themeColor="textSecondary">{tr("생년월일은 모임마다 권장 나이대를 알려 드릴 때 써요. 이름은 계정 확인에 쓰고 공개하지 않아요. 안 적어도 가입하고 모임에 신청할 수 있어요.")}</ThemedText>}
    <View style={styles.field}>
      <ThemedText type="smallBold">{tr("이름")}</ThemedText>
      <TextInput value={value.fullName} onChangeText={(fullName) => onChange({ ...value, fullName })} onBlur={() => setTouched(true)}
        editable={!disabled} accessibilityLabel={tr("비공개 이름")} placeholder={tr("이름 입력")} placeholderTextColor={theme.textSecondary}
        autoComplete="off" autoCorrect={false} maxLength={200}
        style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.line }]} />
    </View>
    <View style={styles.field}>
      <ThemedText type="smallBold">{tr("생년월일")}</ThemedText>
      <TextInput value={value.dateOfBirth} onChangeText={(dateOfBirth) => onChange({ ...value, dateOfBirth: formatDateOfBirth(dateOfBirth) })} onBlur={() => setTouched(true)}
        editable={!disabled} accessibilityLabel={tr("비공개 생년월일, 연도 네 자리-월 두 자리-일 두 자리")} placeholder="YYYY-MM-DD" placeholderTextColor={theme.textSecondary}
        keyboardType="number-pad" autoComplete="off" autoCorrect={false} autoCapitalize="none" maxLength={10}
        style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.line }]} />
      {age != null && <ThemedText type="small" themeColor="textSecondary">{tr('만 {0}세 · 직접 입력 · 확인 안 됨', age)}</ThemedText>}
    </View>
    {touched && error && <ThemedText type="small" accessibilityRole="alert" style={{ color: theme.danger }}>{tr(error)}</ThemedText>}
    <View style={styles.field}>
      <ThemedText type="smallBold">{tr("성별 · 선택")}</ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel={tr("성별")} style={styles.genderRow}>
        {GENDER_OPTIONS.map((option) => {
          // 빈 값은 '안 고름'과 '선택 안 함'이 같은 값이라, '선택 안 함'은 이번에 직접 눌렀을 때만 채운다(QA dz-gender-chip).
          const selected = option.value ? value.gender === option.value : choseNone && !value.gender;
          return <Pressable lens key={option.value || 'none'} analyticsId={`components_personal-info-fields.pressable.gender-${option.value || 'none'}`}
            disabled={disabled} onPress={() => { play('selection'); setChoseNone(!option.value); onChange({ ...value, gender: option.value }); }} accessibilityRole="radio" aria-checked={selected}
            accessibilityState={{ checked: selected, disabled }}
            style={({ pressed }) => [styles.genderOption, clay ? styles.genderClay : { borderColor: selected ? theme.accent : theme.line, backgroundColor: theme.card }, { opacity: disabled ? 0.55 : pressed ? 0.7 : 1 }]}>
            {clay && <ClayPillFill kind={selected ? 'on' : 'white'} />}
            <ThemedText type="small" style={selected ? { color: clay ? theme.accentInk : theme.accent } : undefined}>{tr(option.label)}</ThemedText>
          </Pressable>;
        })}
      </View>
    </View>
    {showConsent && <>
    <ThemedText type="small" themeColor="textSecondary">{tr(PERSONAL_INFO_NOTICE)}</ThemedText>
    <Pressable analyticsId="components_personal-info-fields.pressable.1" disabled={disabled} onPress={toggleConsent} accessibilityRole="checkbox" aria-checked={value.accepted} accessibilityState={{ checked: value.accepted, disabled }}
      {...(Platform.OS === 'web' ? { onKeyDown: (event: KeyDownEvent) => { if (event.nativeEvent.key === ' ') { event.preventDefault(); toggleConsent(); } } } : {})}
      style={({ pressed }) => [styles.consent, { borderColor: value.accepted ? theme.accent : theme.textSecondary, backgroundColor: theme.card, opacity: disabled ? 0.55 : pressed ? 0.7 : 1 }]}>
      <View aria-hidden accessibilityElementsHidden style={[styles.checkbox, { borderColor: value.accepted ? theme.accent : theme.line, backgroundColor: value.accepted ? theme.accent : theme.card }]}>
        {value.accepted && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} tintColor={theme.accentInk} />}
      </View>
      <ThemedText type="small" style={styles.consentText}>{tr("[선택] 이름·생년월일·성별 수집·이용에 동의합니다.")}</ThemedText>
    </Pressable>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three }, field: { gap: Spacing.two },
  genderRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  genderClay: { borderWidth: 0, overflow: 'visible' },
  // Two even columns: four choices never leave one alone on a second line (QA A-set-08).
  genderOption: { minHeight: 44, flexGrow: 1, flexBasis: '40%', paddingHorizontal: Spacing.three, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 10 },
  input: { minHeight: 48, paddingHorizontal: Spacing.three, borderWidth: 1, borderRadius: 8, fontSize: 16 },
  consent: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderWidth: 1, borderRadius: 10 },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  consentText: { flex: 1 },
});
