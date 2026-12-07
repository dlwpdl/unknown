import { useRef, type ComponentProps } from 'react';
import { Platform, View, Switch as NativeSwitch, SectionList as NativeSectionList, type SectionListProps, Pressable as NativePressable, ScrollView as NativeScrollView, FlatList as NativeFlatList, type FlatListProps, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
import { behavior, behaviorView, scrollThresholds } from '@/lib/behavior-analytics';
import { FlatPressable } from '@/components/flat-pressable';
import { useTheme } from '@/hooks/use-theme';
import { ControlMotion } from '@/constants/design-system';

type Tracking = { analyticsId: string };
export function Pressable({ analyticsId, onPress, style, lens: _legacyLens, ...props }: ComponentProps<typeof NativePressable> & Tracking & { lens?: boolean }) {
  return <FlatPressable {...props}
    style={style}
    onPress={onPress ? (event) => { behavior('press', analyticsId); onPress(event); } : undefined} />;
}
function useScroll(id: string, horizontal?: boolean | null, original?: ScrollViewProps['onScroll']) {
  const reached = useRef(0);
  const view = useRef(behaviorView());
  return (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    original?.(event);
    if (view.current !== behaviorView()) { view.current = behaviorView(); reached.current = 0; }
    if (horizontal) return;
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    for (const depth of scrollThresholds(contentOffset.y, layoutMeasurement.height, contentSize.height, reached.current)) {
      reached.current = depth;
      behavior('scroll', id, depth);
    }
  };
}
export function ScrollView({ analyticsId, onScroll, ref, ...props }: ComponentProps<typeof NativeScrollView> & Tracking) {
  const record = useScroll(analyticsId, props.horizontal, onScroll);
  return <NativeScrollView {...props} ref={ref} onScroll={record} scrollEventThrottle={props.scrollEventThrottle ?? 250} />;
}
export function FlatList<T>({ analyticsId, onScroll, ...props }: FlatListProps<T> & Tracking & { ref?: React.Ref<NativeFlatList<T>> }) {
  const record = useScroll(analyticsId, props.horizontal, onScroll);
  return <NativeFlatList {...props} onScroll={record} scrollEventThrottle={props.scrollEventThrottle ?? 250} />;
}

// One look on every screen: on = accent, off = line, white thumb. Without these Android and web fall back to their default teal.
// Android's off switch has no shadow or edge, so a white thumb on the pale track vanished on white cards (QA F34-2): it gets the secondary text grey, as Android's own off thumb does.
export function Switch({ analyticsId, onValueChange, ...props }: Omit<ComponentProps<typeof NativeSwitch>, 'trackColor' | 'thumbColor' | 'ios_backgroundColor'> & Tracking) {
  const look = useSwitchLook(props.value, props.disabled);
  return <NativeSwitch {...props} {...look} style={[props.style, look.style]} onValueChange={(value) => { behavior('press', `${analyticsId}.${value ? 'on' : 'off'}`); onValueChange?.(value); }} />;
}
/** The same switch drawn inside a row whose own press is the control and carries the analytics (map 지금 영업 중); it takes no touches and screen readers hear the row. */
export function SwitchMark({ value }: { value: boolean }) {
  const look = useSwitchLook(value, false);
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><NativeSwitch value={value} {...look} /></View>;
}
function useSwitchLook(value: boolean | undefined, disabled: boolean | null | undefined) {
  const theme = useTheme();
  // Android keeps these colours when the switch is disabled, so a switch that cannot change looked live (QA A-noti-01); it fades like other disabled controls. iOS dims its own.
  const style = Platform.OS === 'android' && disabled ? { opacity: ControlMotion.disabledOpacity } : null;
  return { style, trackColor: { false: theme.line, true: theme.accent }, thumbColor: Platform.OS === 'android' && !value ? theme.textSecondary : '#FFFFFF', ios_backgroundColor: theme.line, ...(Platform.OS === 'web' ? { activeThumbColor: '#FFFFFF' } : {}) };
}
export function SectionList<T, S>({ analyticsId, onScroll, ...props }: SectionListProps<T, S> & Tracking) {
  const record = useScroll(analyticsId, props.horizontal, onScroll);
  return <NativeSectionList {...props} onScroll={record} scrollEventThrottle={props.scrollEventThrottle ?? 250} />;
}
