import React from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import { ds } from '../../theme/colors';
import { Text } from '../ui/AppText';

/** A pill button for actions inside a card. 44 points tall, so it is easy to hit. */
export function SmallButton({ title, label, onPress, disabled = false, main, danger, plain }: { title: string; label?: string; onPress: () => void; disabled?: boolean; main?: boolean; danger?: boolean; plain?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        main && styles.main,
        danger && styles.danger,
        plain && styles.plain,
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      <Text style={[styles.text, main && styles.mainText, danger && styles.dangerText, plain && styles.plainText]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 64, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: ds.line, backgroundColor: ds.surface },
  main: { backgroundColor: ds.purple, borderColor: ds.purple },
  danger: { backgroundColor: 'rgba(254, 242, 242, 0.9)', borderColor: '#FECACA' },
  plain: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 10 },
  text: { fontSize: 13.5, fontWeight: '800', color: ds.ink },
  mainText: { color: '#FFFFFF' },
  dangerText: { color: '#B91C1C' },
  plainText: { color: ds.purple },
});
