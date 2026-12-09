import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Animated, Easing, Platform, type ViewProps } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { TabBarFade } from '@/components/tab-bar-fade';
import { useTheme } from '@/hooks/use-theme';

/** fade: false for a screen that draws its own bottom (the map). */
export function TabContent({ style, children, fade = true, ...props }: ViewProps & { fade?: boolean }) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(1));
  const [moving, setMoving] = useState(false);
  const navigation = useNavigation();
  // True when this tab lost focus to a screen pushed over it (a post, a place), not to another tab.
  const covered = useRef(false);

  useFocusEffect(useCallback(() => {
    // Web already animates its shared TabSlot; native tabs keep their system bar.
    const shownTab = () => { const state = navigation.getState(); return state?.routes[state.index]?.key; }, tab = shownTab();
    // Coming back from a pushed screen shows the tab as it was left; only arriving from another tab fades in (owner 2026-12-08 back-button lag).
    const leave = () => { covered.current = shownTab() === tab; };
    if (Platform.OS === 'web' || reducedMotion || covered.current) { covered.current = false; return leave; }
    progress.setValue(0);
    setMoving(true);
    const animation = Animated.timing(progress, {
      toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start();
    // A native-driven value never reaches the committed props, so closing a sheet or moving the bubble bar repainted the 35% start frame (white veil, owner 2026-11-05). Drop the animated style once it lands.
    const settle = setTimeout(() => { progress.setValue(1); setMoving(false); }, 300);
    return () => { leave(); clearTimeout(settle); animation.stop(); progress.setValue(1); setMoving(false); };
  }, [navigation, progress, reducedMotion]));

  return <Animated.View {...props} style={[
    { backgroundColor: theme.background }, style,
    moving && {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
    },
  ]}>{children}{fade && <TabBarFade />}</Animated.View>;
}
