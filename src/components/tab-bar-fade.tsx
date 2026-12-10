import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/hooks/use-theme';

// iOS 26 draws the floating tab bar as see-through glass; list text behind it fades out instead of colliding with the icons (QA dz-tabbar-dark).
// A legibility scrim under the tab bar only, not the screen light: the shared tab base stays plain (owner 2026-11-04).
export function TabBarFade() {
  const theme = useTheme(), { bottom } = useSafeAreaInsets();
  if (Platform.OS !== 'ios' || bottom <= 0) return null;
  return <View pointerEvents="none" style={[styles.fade, { height: bottom, backgroundImage: `linear-gradient(to bottom, ${theme.background}00 0%, ${theme.background}E6 45%, ${theme.background}F7 100%)` }]} />;
}

const styles = StyleSheet.create({ fade: { position: 'absolute', left: 0, right: 0, bottom: 0 } });
