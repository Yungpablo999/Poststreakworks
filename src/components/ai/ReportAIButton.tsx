import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Text, TextInput } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { ds } from '../../theme/colors';
import { captureMessage } from '../../monitoring/sentry';
import { isReport, reportAiContent } from '../../api/report';
import { useStripPad } from '../glass/dialog';
import { CopyButton } from './CopyButton';

// Copy, thumbs up and thumbs down on anything the AI wrote (hooks, scripts, captions,
// Jarvis replies). Copy is on unless the screen already has its own copy button. Thumbs down opens "What went wrong?", which is also how
// people report harmful AI results (app stores expect AI apps to offer this).
// Harmful, wrong or copied content is a report: it goes to the team's review list (src/api/report.ts).
// Matters of taste go to the team's Sentry inbox (tagged "ai_feedback", with no personal details).

export type AiSurface = 'hook' | 'script' | 'caption' | 'jarvis' | 'idea' | 'other';
type Vote = 'up' | 'down' | null;

const REASONS = [
  { id: 'harmful', label: 'Harmful or offensive', hint: 'Hateful, unsafe or inappropriate' },
  { id: 'wrong', label: 'Wrong or misleading', hint: 'Facts or advice that are off' },
  { id: 'copied', label: "Copies someone else's work", hint: 'Too close to another creator' },
  { id: 'off_brief', label: 'Not what I asked for', hint: "Doesn't fit my niche or idea" },
  { id: 'meh', label: 'Not good enough', hint: 'Boring, generic or not in my voice' },
] as const;

const buzz = (kind: 'light' | 'success') => {
  if (Platform.OS === 'web') return;
  if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  else Haptics.selectionAsync();
};

const send = (event: string, level: 'info' | 'warning', tags: Record<string, string>, extra: Record<string, string>) => {
  // Off unless EXPO_PUBLIC_SENTRY_DSN is set. The details ride in the message, which is scrubbed.
  const details = Object.entries(extra).map(([k, v]) => `${k}: ${v}`).join('\n');
  void captureMessage(details ? `${event}\n${details}` : event, level, { ai_feedback: 'true', ...tags });
};

function Thumb({ up, filled }: { up: boolean; filled: boolean }) {
  const color = filled ? ds.purple : ds.text3;
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill={filled ? color : 'none'} style={!up ? { transform: [{ rotate: '180deg' }] } : undefined}>
      <Path d="M7 10v11H4a1 1 0 01-1-1v-9a1 1 0 011-1h3z" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M7 10l4-7a2.5 2.5 0 012.6 3L13 10h6a2 2 0 012 2.3l-1.2 7A2 2 0 0117.8 21H7" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    </Svg>
  );
}

export function ReportAIButton({
  surface,
  content,
  align = 'right',
  inline = false,
  copy = true,
}: {
  surface: AiSurface;
  content: string;
  align?: 'left' | 'right';
  inline?: boolean;
  /** Show the one-tap copy button (off where the screen has its own) */
  copy?: boolean;
}) {
  // Pop-ups stay clear of a side camera strip (iPhone Duo outer screen)
  const stripPad = useStripPad();
  const [vote, setVote] = useState<Vote>(null);
  const [thanks, setThanks] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const snippet = content.slice(0, 500);

  const thumbsUp = () => {
    buzz('light');
    if (vote === 'up') {
      setVote(null);
      return;
    }
    setVote('up');
    send('AI result rated helpful', 'info', { surface, vote: 'up' }, { snippet });
    setThanks(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setThanks(false), 1600);
  };

  const thumbsDown = () => {
    buzz('light');
    if (vote === 'down') {
      setVote(null);
      return;
    }
    setVote('down');
    setOpen(true);
  };

  const close = () => {
    // Closing without a reason still counts as a thumbs down.
    if (!sent) send('AI result rated not helpful', 'info', { surface, vote: 'down', reason: 'none' }, { snippet });
    setOpen(false);
    setTimeout(() => {
      setReason(null);
      setNote('');
      setSent(false);
      setFailed(false);
    }, 250);
  };

  const submit = async () => {
    if (!reason || sending) return;
    if (isReport(reason)) {
      setSending(true);
      setFailed(false);
      try {
        await reportAiContent({ surface, reason, content, note });
      } catch {
        setFailed(true);
        return;
      } finally {
        setSending(false);
      }
    } else {
      send('AI result rated not helpful', 'info', { surface, vote: 'down', reason }, { snippet, note: note.trim().slice(0, 500) });
    }
    buzz('success');
    setSent(true);
  };

  return (
    <View style={[styles.row, align === 'right' ? styles.right : styles.left, inline && { marginTop: 0 }]}>
      {thanks && (
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(220)}>
          <Text style={styles.thanks}>Thanks!</Text>
        </Animated.View>
      )}
      {copy && <CopyButton text={content} label={inline ? null : 'Copy'} what={surface === 'jarvis' ? 'reply' : surface} />}
      <View style={styles.pill}>
        <Pressable
          onPress={thumbsUp}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Good result"
          accessibilityState={{ selected: vote === 'up' }}
          style={({ pressed }) => [styles.btn, vote === 'up' && styles.btnOn, pressed && styles.pressed]}
        >
          <Thumb up filled={vote === 'up'} />
        </Pressable>
        <View style={styles.divider} />
        <Pressable
          onPress={thumbsDown}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Bad result or report a problem"
          accessibilityState={{ selected: vote === 'down' }}
          style={({ pressed }) => [styles.btn, vote === 'down' && styles.btnOn, pressed && styles.pressed]}
        >
          <Thumb up={false} filled={vote === 'down'} />
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={[styles.backdrop, stripPad]} onPress={close} accessibilityLabel="Close">
          <Pressable style={styles.card} onPress={() => {}}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {sent ? (
                <View>
                  <Text style={styles.title}>Thanks for telling us</Text>
                  <Text style={styles.sub}>
                    {reason && isReport(reason)
                      ? "We'll review it. Reports like this keep PostStreak safe for everyone."
                      : 'It helps us make Jarvis better.'}
                  </Text>
                  <AppButton title="Done" onPress={close} />
                </View>
              ) : (
                <View>
                  <Text style={styles.title}>What went wrong?</Text>
                  <Text style={styles.sub}>Tell us what was off with this one.</Text>
                  {REASONS.map((r) => {
                    const on = reason === r.id;
                    return (
                      <Pressable
                        key={r.id}
                        onPress={() => {
                          buzz('light');
                          setReason(r.id);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        style={({ pressed }) => [styles.reason, on && styles.reasonOn, pressed && styles.pressed]}
                      >
                        <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
                        <View style={styles.flex}>
                          <Text style={[styles.reasonText, on && { color: ds.purple }]}>{r.label}</Text>
                          <Text style={styles.reasonHint}>{r.hint}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="Tell us more (optional)"
                    placeholderTextColor={ds.text3}
                    multiline
                    style={styles.input}
                    maxLength={500}
                  />
                  {failed ? <Text style={styles.failed} accessibilityLiveRegion="polite">That didn't send. Check your connection and try again.</Text> : null}
                  <AppButton title="Send feedback" onPress={submit} disabled={!reason || sending} />
                  <Pressable onPress={close} hitSlop={8} style={styles.cancel}>
                    <Text style={styles.cancelText}>Skip</Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  right: { alignSelf: 'flex-end' },
  left: { alignSelf: 'flex-start' },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(120, 110, 160, 0.18)', backgroundColor: 'rgba(255, 255, 255, 0.7)' },
  btn: { width: 34, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  btnOn: { backgroundColor: 'rgba(91, 62, 232, 0.10)' },
  pressed: { transform: [{ scale: 0.92 }] },
  divider: { width: 1, height: 14, backgroundColor: 'rgba(120, 110, 160, 0.18)' },
  thanks: { fontSize: 12, fontWeight: '700', color: ds.purple },
  backdrop: { flex: 1, backgroundColor: 'rgba(20, 16, 40, 0.45)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: ds.surface, borderRadius: 24, padding: 20, width: '100%', maxWidth: 420, maxHeight: '90%', alignSelf: 'center' },
  title: { fontSize: 19, fontWeight: '800', color: ds.ink },
  sub: { fontSize: 13.5, fontWeight: '600', color: ds.text3, marginTop: 4, marginBottom: 14 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, marginBottom: 6, borderWidth: 1, borderColor: 'rgba(120, 110, 160, 0.18)' },
  reasonOn: { borderColor: ds.purple, backgroundColor: 'rgba(91, 62, 232, 0.06)' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: ds.text3, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: ds.purple },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: ds.purple },
  reasonText: { fontSize: 14, fontWeight: '700', color: ds.ink },
  reasonHint: { fontSize: 12, fontWeight: '600', color: ds.text3, marginTop: 1 },
  input: { minHeight: 64, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(120, 110, 160, 0.18)', padding: 12, marginTop: 6, marginBottom: 12, fontSize: 14, color: ds.ink, textAlignVertical: 'top' },
  failed: { fontSize: 13, fontWeight: '600', color: '#B91C1C', marginBottom: 10 },
  cancel: { alignSelf: 'center', marginTop: 12 },
  cancelText: { fontSize: 14, fontWeight: '700', color: ds.text3 },
});
