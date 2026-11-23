import React, { useState } from 'react';
import { StyleSheet, View, Pressable, Platform } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Text, TextInput } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { GlassCard } from '../glass/GlassCard';
import { ds } from '../../theme/colors';
import { DESIGN_MODE } from '../../config/designMode';
import { MIN_AGE, checkBirthYear, isValidYear, resetAgeCheck, useAgeCheck } from '../../config/ageCheck';

/**
 * Sign-up's first question: the birth year. A neutral question (not an
 * "I'm over 16" tick box), as the app stores expect. Under-16s see a kind
 * "see you soon" card instead of the sign-up options.
 */
export function AgeQuestion() {
  const [year, setYear] = useState('');
  const [asking, setAsking] = useState(false);
  const [focused, setFocused] = useState(false);
  const n = Number(year);
  const valid = year.length === 4 && isValidYear(n);
  const showHint = year.length === 4 && !valid;

  const answer = (hadBirthday?: boolean) => {
    const result = checkBirthYear(n, hadBirthday);
    if (result === 'ask') {
      setAsking(true);
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(result === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    }
  };

  return (
    <Animated.View entering={FadeInUp.delay(320).duration(500)}>
      <GlassCard strong radius={24} padding={16}>
        {!asking ? (
          <>
            <Text style={styles.label}>What year were you born?</Text>
            <View style={[styles.inputWrap, focused && styles.inputWrapFocused, showHint && styles.inputWrapHint]}>
              <TextInput
                value={year}
                onChangeText={(t) => setYear(t.replace(/[^0-9]/g, '').slice(0, 4))}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="e.g. 2001"
                placeholderTextColor={ds.text3}
                keyboardType="number-pad"
                maxLength={4}
                returnKeyType="done"
                onSubmitEditing={() => valid && answer()}
                style={styles.input}
                accessibilityLabel="Birth year"
              />
            </View>
            {showHint && <Text style={styles.hint}>Please enter a year like 2001.</Text>}
            <Text style={styles.note}>PostStreak is for creators {MIN_AGE} and over. We only keep the year.</Text>
            <View style={styles.button}>
              <AppButton title="Continue" onPress={() => answer()} disabled={!valid} />
            </View>
          </>
        ) : (
          <Animated.View entering={FadeIn.duration(250)}>
            <Text style={styles.label}>Have you had your birthday yet this year?</Text>
            <View style={styles.choiceRow}>
              <View style={styles.choice}>
                <AppButton title="Yes" onPress={() => answer(true)} />
              </View>
              <View style={styles.choice}>
                <AppButton title="Not yet" variant="outline" onPress={() => answer(false)} />
              </View>
            </View>
          </Animated.View>
        )}
      </GlassCard>
    </Animated.View>
  );
}

/** Shown instead of sign-up when someone is under 16 */
export function TooYoungCard({ onBack }: { onBack: () => void }) {
  const age = useAgeCheck();
  return (
    <Animated.View entering={FadeInUp.delay(200).duration(500)}>
      <GlassCard strong radius={24} padding={20}>
        <Text style={styles.youngTitle}>See you soon</Text>
        <Text style={styles.youngBody}>
          PostStreak is for creators {MIN_AGE} and over. We'd love to have you when you're old enough
          {age.blockedUntil ? `, in ${age.blockedUntil}` : ''}.
        </Text>
        <View style={styles.button}>
          <AppButton title="Go back" variant="outline" onPress={onBack} />
        </View>
        {DESIGN_MODE && (
          <Pressable onPress={resetAgeCheck} hitSlop={8} style={styles.reset} accessibilityRole="button">
            <Text style={styles.resetText}>Design mode: try the age check again</Text>
          </Pressable>
        )}
      </GlassCard>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15, fontWeight: '800', color: ds.ink, marginBottom: 10 },
  inputWrap: {
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 16,
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1.5,
    borderColor: ds.line,
  },
  inputWrapFocused: { borderColor: ds.purple, backgroundColor: '#FFFFFF' },
  inputWrapHint: { borderColor: '#A99BFF' },
  input: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 2,
    color: ds.ink,
    height: '100%',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  hint: { fontSize: 12.5, color: ds.purple, marginTop: 8, fontWeight: '600' },
  note: { fontSize: 12.5, lineHeight: 18, color: ds.text2, marginTop: 10 },
  button: { marginTop: 14 },
  choiceRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  choice: { flex: 1 },
  youngTitle: { fontSize: 22, fontWeight: '800', color: ds.ink, letterSpacing: -0.3 },
  youngBody: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 8 },
  reset: { alignSelf: 'center', marginTop: 14 },
  resetText: { fontSize: 12.5, fontWeight: '700', color: ds.text3, textDecorationLine: 'underline' },
});
