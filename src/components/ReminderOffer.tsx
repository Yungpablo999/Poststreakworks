import React, { useState } from 'react';
import { Pressable, StyleSheet, View, Platform } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Text } from './ui/AppText';
import { ds } from '../theme/colors';
import {
  REMINDER_TIMES,
  dismissReminderOffer,
  enableReminder,
  remindersSupported,
  timeLabel,
  useReminder,
} from '../config/reminders';

/**
 * Shown in the check-in card right after a check-in, once: the moment a daily
 * nudge makes sense. Picking a time asks the phone's permission there and then.
 */
export function ReminderOffer() {
  const r = useReminder();
  const [busy, setBusy] = useState(false);
  const [justSet, setJustSet] = useState(false);

  if (!remindersSupported || !r.loaded) return null;
  if (justSet && r.enabled) {
    return (
      <Animated.View entering={FadeIn.duration(250)} style={styles.box}>
        <Text style={styles.done}>Done. We’ll nudge you at {timeLabel(r.hour, r.minute)}. Change it any time in Settings.</Text>
      </Animated.View>
    );
  }
  if (r.enabled || r.dismissed) return null;
  if (r.blocked) {
    return (
      <Animated.View entering={FadeIn.duration(250)} style={styles.box}>
        <Text style={styles.note}>Notifications are off for PostStreak. Turn them on in your phone’s Settings to get a daily nudge.</Text>
      </Animated.View>
    );
  }

  const pick = async (hour: number, minute: number) => {
    if (busy) return;
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    setBusy(true);
    const ok = await enableReminder(hour, minute);
    setBusy(false);
    if (ok) setJustSet(true);
  };

  return (
    <Animated.View entering={FadeInUp.delay(400).duration(400)} style={styles.box}>
      <Text style={styles.title}>Want a gentle nudge tomorrow?</Text>
      <View style={styles.row}>
        {REMINDER_TIMES.map((t) => (
          <Pressable
            key={t.label}
            onPress={() => pick(t.hour, t.minute)}
            disabled={busy}
            style={({ pressed }) => [styles.chip, pressed && { transform: [{ scale: 0.96 }] }]}
            accessibilityRole="button"
            accessibilityLabel={`Remind me at ${timeLabel(t.hour, t.minute)}`}
          >
            <Text style={styles.chipTitle}>{t.label}</Text>
            <Text style={styles.chipTime}>{timeLabel(t.hour, t.minute)}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={dismissReminderOffer} hitSlop={8} style={styles.skip} accessibilityRole="button">
        <Text style={styles.skipText}>No thanks</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14, padding: 14, borderRadius: 18, backgroundColor: 'rgba(237, 233, 254, 0.6)' },
  title: { fontSize: 14, fontWeight: '800', color: ds.ink },
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: ds.line,
  },
  chipTitle: { fontSize: 13, fontWeight: '800', color: ds.ink },
  chipTime: { fontSize: 12, fontWeight: '600', color: ds.text2, marginTop: 2 },
  skip: { alignSelf: 'center', marginTop: 10 },
  skipText: { fontSize: 13, fontWeight: '700', color: ds.text2 },
  done: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: ds.purple },
  note: { fontSize: 13, lineHeight: 18, color: ds.text2 },
});
