import React, { useContext } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext, initialWindowMetrics } from 'react-native-safe-area-context';
import { Moon, Sun } from 'lucide-react-native';
import { asIs, getMode, setMode } from '../theme/appearance';
import { useJarvisChat } from '../jarvis/chat';

/*
 * TEMPORARY: a light/dark switch so the team can review both designs while
 * the app is built. Remove it (and its use in ThemedRoot) when dark mode
 * ships as a real setting.
 */
export function ThemeSwitch() {
  const dark = getMode() === 'dark';
  // Drawn above the app's SafeAreaProvider, so read the insets softly
  const insets = useContext(SafeAreaInsetsContext) ?? initialWindowMetrics?.insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const { width } = useWindowDimensions();
  // Wide screens (iPhone Duo open, tablets) use the side tab bar, so the
  // bottom-left corner is free. Phones: in the strip between the tab bar and
  // the home bar, which stays clear on every page (tab bar or not).
  const wide = Platform.OS !== 'web' && width >= 700;
  const place = wide
    ? { bottom: insets.bottom + 16, left: insets.left + 16, right: undefined, alignItems: 'flex-start' as const }
    : Platform.OS === 'web'
      ? null
      : { bottom: insets.bottom > 0 ? 18 : 8, left: insets.left, right: insets.right };
  // Out of the way while the Jarvis chat is open (it would sit on the input)
  const { open: chatOpen } = useJarvisChat();
  if (chatOpen) return null;
  return (
    <View pointerEvents="box-none" style={[styles.layer, place]}>
      <Pressable
        onPress={() => setMode(dark ? 'light' : 'dark')}
        accessibilityRole="switch"
        accessibilityState={{ checked: dark }}
        accessibilityLabel="Dark mode"
        style={({ pressed }) => [styles.pill, dark && styles.pillDark, pressed && { transform: [{ scale: 0.96 }] }]}
      >
        <View style={[styles.track, dark && styles.trackDark]}>
          <View style={[styles.knob, dark && styles.knobDark]}>
            {dark ? <Moon size={11} color="#5B3EE8" fill="#5B3EE8" /> : <Sun size={11} color="#F2C14E" strokeWidth={2.6} />}
          </View>
        </View>
        <Text style={[styles.label, dark && styles.labelDark]}>{dark ? 'Dark' : 'Light'}</Text>
      </Pressable>
    </View>
  );
}

// These colours are picked per mode by hand, so they skip the automatic
// dark conversion (asIs)
const raw = {
  // Bottom centre, above the phone tab bar
  layer: { position: 'absolute' as const, left: 0, right: 0, bottom: 104, alignItems: 'center' as const, zIndex: 9999 },
  pill: {
    flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingVertical: 5, paddingLeft: 5, paddingRight: 10,
    borderRadius: 999, backgroundColor: 'rgba(255, 255, 255, 0.85)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#3F25BF', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  pillDark: { backgroundColor: 'rgba(30, 25, 46, 0.9)', borderColor: 'rgba(255, 255, 255, 0.1)', shadowColor: '#000' },
  track: { width: 34, height: 20, borderRadius: 999, backgroundColor: '#E6E1F3', justifyContent: 'center' as const, paddingHorizontal: 2 },
  trackDark: { backgroundColor: '#5B3EE8', alignItems: 'flex-end' as const },
  knob: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#FFFFFF', alignItems: 'center' as const, justifyContent: 'center' as const },
  knobDark: {},
  label: { fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 12, color: '#171420' },
  labelDark: { color: '#F5F3FA' },
};
const styles = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, asIs(v)])) as typeof raw;
