import { useContext } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext, initialWindowMetrics } from 'react-native-safe-area-context';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
/** The screen's safe edges, also from pop-ups drawn outside the app's SafeAreaProvider */
function useSoftInsets() {
  return useContext(SafeAreaInsetsContext) ?? initialWindowMetrics?.insets ?? NO_INSETS;
}
import { useBreakpoint } from '../../hooks/useBreakpoint';

// Pop-ups are bottom sheets on phones and tablets. On desktop they become
// centred windows: rounded on every corner, no drag handle, and they fade
// and rise in a little (no slide from the bottom of a big screen, no bounce).

export function useDialogMode(): boolean {
  return useBreakpoint() === 'desktop';
}

export const dialogStyles = StyleSheet.create({
  root: { justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  sheet: { borderRadius: 28, borderBottomWidth: 1, paddingBottom: 18 },
  round: { borderRadius: 28 },
  hidden: { display: 'none' },
});

/**
 * Bottom sheets on a phone with a camera strip down one side (the iPhone
 * Duo's outer screen): the whole sheet stops beside the strip as a neat
 * card, rounded all the way down on the strip side. Elsewhere (regular
 * iPhones, desktop windows) it adds nothing.
 */
export function useSheetSides(dialog: boolean, radius = 32) {
  const insets = useSoftInsets();
  const { width } = useWindowDimensions();
  if (dialog || insets.left + insets.right === 0) return null;
  return {
    width: Math.min(560, width - insets.left - insets.right),
    marginLeft: insets.left,
    marginRight: insets.right,
    alignSelf: 'flex-start' as const,
    ...(insets.right > 0 ? { borderBottomRightRadius: radius, borderBottomWidth: 1 } : {}),
    ...(insets.left > 0 ? { borderBottomLeftRadius: radius, borderBottomWidth: 1 } : {}),
  };
}

/**
 * Side padding for a full-screen pop-up layer (the dimmed backdrop that holds
 * a sheet or card): the dim still covers the whole screen, but what's inside
 * stays clear of a side camera strip (iPhone Duo outer screen). Zero on
 * regular iPhones.
 */
export function useStripPad() {
  const insets = useSoftInsets();
  return insets.left + insets.right === 0 ? null : { paddingLeft: insets.left, paddingRight: insets.right };
}
