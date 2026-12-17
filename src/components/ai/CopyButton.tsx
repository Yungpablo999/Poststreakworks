import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Text } from '../ui/AppText';
import { ds } from '../../theme/colors';
import { toPlainText } from '../../utils/plainText';

// One tap copies something the AI wrote (a Jarvis reply, a hook, an idea) as plain text.
// The icon turns into a check and says "Copied" for a moment. expo-clipboard works on
// iOS, Android and the web build.

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
export const COPIED_MS = 1600;

/** Copies `text` without markdown symbols. Resolves false when the clipboard said no. */
export async function copyPlainText(text: string): Promise<boolean> {
  const plain = toPlainText(text);
  if (!plain) return false;
  try {
    await Clipboard.setStringAsync(plain);
    return true;
  } catch {
    return false;
  }
}

type State = 'idle' | 'copied' | 'failed';

export function CopyButton({ text, label = 'Copy', what = 'text' }: { text: string; /** Shown after the icon, e.g. "Copy" */ label?: string | null; /** For screen readers: "Copy reply" */ what?: string }) {
  const [state, setState] = useState<State>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const press = async () => {
    const ok = await copyPlainText(text);
    if (ok && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setState(ok ? 'copied' : 'failed');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), COPIED_MS);
  };

  const shown = state === 'copied' ? 'Copied' : state === 'failed' ? 'Couldn’t copy' : label;
  const color = state === 'copied' ? ds.green : ds.text3;
  return (
    <Pressable
      onPress={press}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={state === 'copied' ? 'Copied' : `Copy ${what}`}
      style={({ pressed }) => [styles.btn, !!shown && styles.withLabel, pointer, pressed && styles.pressed]}
    >
      {state === 'copied' ? (
        <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
          <Path d="M20 6L9 17l-5-5" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : (
        <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
          <Rect x={9} y={9} width={12} height={12} rx={2.5} stroke={color} strokeWidth={2} />
          <Path d="M5 15H4.5A1.5 1.5 0 013 13.5v-9A1.5 1.5 0 014.5 3h9A1.5 1.5 0 0115 4.5V5" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      )}
      {!!shown && <Text style={[styles.label, { color }]}>{shown}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 34,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(120, 110, 160, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  withLabel: { paddingHorizontal: 10 },
  pressed: { transform: [{ scale: 0.94 }] },
  label: { fontSize: 12.5, fontWeight: '700' },
});
