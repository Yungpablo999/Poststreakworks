import React, { useContext } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext, initialWindowMetrics } from 'react-native-safe-area-context';
import { Moon, Palette, Sun } from 'lucide-react-native';
import { asIs, currentAppearance, cycleAppearance, nextAppearance } from '../theme/appearance';
import { useJarvisChat } from '../jarvis/chat';

/*
 * TEMPORARY: a round button that steps through the three looks, Light →
 * Dark → Studio, so the team can compare them while the design is chosen.
 * Remove it (and its use in ThemedRoot) when a look is picked.
 */
const NAMES = { light: 'Light', dark: 'Dark', studio: 'Studio' } as const;

export function ThemeSwitch() {
  const now = currentAppearance();
  const dark = now === 'dark';
  // Drawn above the app's SafeAreaProvider, so read the insets softly
  const insets = useContext(SafeAreaInsetsContext) ?? initialWindowMetrics?.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const { width } = useWindowDimensions();
  // A small round button in a corner nothing else uses: bottom-left on
  // phones (under the tab bar, beside the home bar) and on wide screens (the
  // side tab bar sits higher). Web app with the side menu: in the top bar,
  // just left of the bell (the bar is laid out from the right edge).
  const web = Platform.OS === 'web';
  const wide = width >= 700;
  const place = web
    ? wide
      ? { top: 22, right: 246 }
      : { bottom: 12, left: 12 }
    : { bottom: wide ? insets.bottom + 16 : insets.bottom > 0 ? 12 : 8, left: insets.left + 14 };
  // Out of the way while the Jarvis chat is open (it would sit on the input)
  const { open: chatOpen } = useJarvisChat();
  if (chatOpen) return null;
  return (
    <View pointerEvents="box-none" style={[styles.layer, place]}>
      <Pressable
        onPress={() => cycleAppearance()}
        accessibilityRole="button"
        accessibilityLabel={`${NAMES[now]} look on. Switch to ${NAMES[nextAppearance(now)]}`}
        hitSlop={8}
        style={({ pressed }) => [styles.dot, dark && styles.dotDark, pressed && { transform: [{ scale: 0.9 }] }]}
      >
        {now === 'studio' ? (
          <Palette size={15} color="#1D1D1C" strokeWidth={2.2} />
        ) : dark ? (
          <Moon size={14} color="#B9A8FF" fill="#B9A8FF" />
        ) : (
          <Sun size={15} color="#E0A82E" strokeWidth={2.4} />
        )}
      </Pressable>
    </View>
  );
}

// These colours are picked per mode by hand, so they skip the automatic
// dark conversion (asIs)
const raw = {
  layer: { position: 'absolute' as const, zIndex: 9999 },
  dot: {
    width: 30, height: 30, borderRadius: 15, alignItems: 'center' as const, justifyContent: 'center' as const,
    backgroundColor: 'rgba(255, 255, 255, 0.9)', borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.08)',
    shadowColor: '#3F25BF', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  dotDark: { backgroundColor: 'rgba(30, 25, 46, 0.92)', borderColor: 'rgba(255, 255, 255, 0.12)', shadowColor: '#000' },
};
const styles = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, asIs(v)])) as typeof raw;
