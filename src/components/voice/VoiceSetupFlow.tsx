import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, StyleSheet, Platform, Linking } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { Text } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { GlassCard } from '../glass/GlassCard';
import { JarvisOrb } from '../JarvisOrb';
import { ds } from '../../theme/colors';
import {
  agreeToVoiceConsent,
  newCheckPhrase,
  saveCheckClip,
  saveVoiceSample,
  useMyVoice,
} from '../../config/myVoice';

// Set up "your own voice": agree, prove it's you, then record a sample.

const SAMPLE_SCRIPT =
  'Hi, I’m setting up my voice for PostStreak. I make videos about the things I love, and I want my voiceovers to sound just like me. When I post, I like to keep it real, keep it simple, and show up even on the slow days.';
const MIN_CHECK_SECS = 3;
const MIN_SAMPLE_SECS = 15;
const PRIVACY_URL = 'https://poststreak.app/privacy-policy';

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const buzz = (kind: 'tap' | 'ok' | 'warn') => {
  if (Platform.OS === 'web') return;
  if (kind === 'tap') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  else Haptics.notificationAsync(kind === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
};

type Step = 'agree' | 'check' | 'sample' | 'preparing';

/** Live input level, 0–1, from the recorder's metering (dB) */
function Level({ db, active }: { db?: number; active: boolean }) {
  const level = active && typeof db === 'number' ? Math.max(0, Math.min(1, (db + 60) / 60)) : 0;
  return (
    <View style={styles.levelRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: 18 }).map((_, i) => {
        const on = level > i / 18;
        return <View key={i} style={[styles.levelBar, { height: 8 + Math.abs(Math.sin(i * 0.7)) * 22 }, on && styles.levelBarOn]} />;
      })}
    </View>
  );
}

/** One recording: big mic button, timer, level, play back, re-record */
function Recorder({
  minSecs,
  onKeep,
  keepLabel,
}: {
  minSecs: number;
  onKeep: (uri: string, secs: number) => void;
  keepLabel: string;
}) {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, directory: 'document', isMeteringEnabled: true });
  const rec = useAudioRecorderState(recorder, 120);
  const player = useAudioPlayer(null);
  const playing = useAudioPlayerStatus(player).playing;
  const [taken, setTaken] = useState<{ uri: string; secs: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const pulse = useSharedValue(0);
  // Our own recording flag and clock: the recorder's live status can lag
  const [recording, setRecording] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [recording]);
  const secs = recording ? Math.max(0, (now - startedAt) / 1000) : 0;

  useEffect(() => {
    if (recording) pulse.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }), -1, false);
    else {
      cancelAnimation(pulse);
      pulse.value = 0;
    }
  }, [recording, pulse]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - pulse.value), transform: [{ scale: 1 + 0.5 * pulse.value }] }));

  const start = async () => {
    setNote(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setNote(
        perm.canAskAgain
          ? 'PostStreak needs your microphone to hear your voice.'
          : 'Your microphone is off for PostStreak. Turn it on in your phone’s Settings.',
      );
      return;
    }
    buzz('tap');
    player.pause();
    setTaken(null);
    try {
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      const t = Date.now();
      setStartedAt(t);
      setNow(t);
      setRecording(true);
    } catch (e) {
      console.warn('[voice] could not start recording', e);
      setNote('We couldn’t start the microphone. Check nothing else is using it, then try again.');
    }
  };

  const stop = async () => {
    const length = (Date.now() - startedAt) / 1000;
    setRecording(false);
    await recorder.stop();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    if (length < minSecs || !recorder.uri) {
      buzz('warn');
      setNote('That was a little short. Read it all the way through, then stop.');
      return;
    }
    buzz('ok');
    setTaken({ uri: recorder.uri, secs: length });
    player.replace({ uri: recorder.uri });
  };

  const listen = () => {
    if (playing) player.pause();
    else {
      player.seekTo(0);
      player.play();
    }
  };

  return (
    <View>
      <Level db={rec.metering} active={recording} />
      <View style={styles.recRow}>
        <View style={styles.recBtnWrap}>
          {recording && <Animated.View pointerEvents="none" style={[styles.recRing, ring]} />}
          <Pressable
            onPress={recording ? stop : start}
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop recording' : taken ? 'Record again' : 'Start recording'}
            style={({ pressed }) => [styles.recBtn, recording && styles.recBtnOn, pressed && { opacity: 0.85 }, pointer]}
          >
            {recording ? (
              <View style={styles.stopSquare} />
            ) : (
              <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
                <Rect x="9" y="2" width="6" height="12" rx="3" fill="#FFFFFF" />
                <Path d="M5 11a7 7 0 0014 0M12 18v4" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
              </Svg>
            )}
          </Pressable>
        </View>
        <Text style={styles.recHint}>
          {recording
            ? `${clock(secs)} · tap to stop`
            : note ?? (taken ? `Recorded ${clock(taken.secs)}. Tap the mic to record again.` : 'Tap to start. Somewhere quiet works best.')}
        </Text>
      </View>
      {note && /Settings/.test(note) && Platform.OS !== 'web' ? (
        <Pressable onPress={() => Linking.openSettings()} style={[styles.linkBtn, pointer]} accessibilityRole="button">
          <Text style={styles.link}>Open Settings</Text>
        </Pressable>
      ) : null}
      {taken && !recording ? (
        <Animated.View entering={FadeIn.duration(220)} style={styles.actions}>
          <View style={styles.flex}>
            <AppButton title={playing ? 'Pause' : 'Listen back'} variant="outline" onPress={listen} />
          </View>
          <View style={styles.flex}>
            <AppButton
              title={keepLabel}
              onPress={() => {
                player.pause();
                onKeep(taken.uri, taken.secs);
              }}
            />
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function VoiceSetupFlow({ onDone }: { onDone: () => void }) {
  const voice = useMyVoice();
  const [step, setStep] = useState<Step>(voice.consentAt ? 'check' : 'agree');
  const [agreed, setAgreed] = useState(false);
  const phrase = useMemo(newCheckPhrase, []);
  const learn = useSharedValue(0);
  const bar = useAnimatedStyle(() => ({ width: `${learn.value * 100}%` }));

  const stepNo = step === 'agree' ? 1 : step === 'check' ? 2 : 3;

  return (
    <GlassCard strong radius={26} padding={20}>
      <View style={styles.head}>
        <View style={styles.proTag}>
          <Text style={styles.proTagText}>PRO</Text>
        </View>
        <Text style={styles.stepText}>{step === 'preparing' ? 'Almost done' : `Step ${stepNo} of 3`}</Text>
      </View>

      {step === 'agree' && (
        <Animated.View entering={FadeIn.duration(240)}>
          <Text style={styles.title}>Your voice, your choice</Text>
          <View style={styles.points}>
            {[
              'We make an AI copy of your voice so Jarvis can read your scripts as you.',
              'Only you can use it. It’s never shared or sold, and never used for anyone else.',
              'Your recordings are kept safe, and you can delete your voice any time in Settings.',
            ].map((p) => (
              <View key={p} style={styles.point}>
                <View style={styles.dot} />
                <Text style={styles.pointText}>{p}</Text>
              </View>
            ))}
          </View>
          <Pressable
            onPress={() => setAgreed((a) => !a)}
            style={[styles.agreeRow, pointer]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            accessibilityLabel="This is my own voice and I agree to it being used this way"
          >
            <View style={[styles.box, agreed && styles.boxOn]}>
              {agreed && (
                <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
                  <Path d="M2.5 6.2L4.8 8.5L9.5 3.5" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
                </Svg>
              )}
            </View>
            <Text style={styles.agreeText}>This is my own voice, and I agree to it being used this way.</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} style={[styles.linkBtn, pointer]} accessibilityRole="link">
            <Text style={styles.link}>How we look after your voice</Text>
          </Pressable>
          <View style={styles.cta}>
            <AppButton
              title="Agree and continue"
              disabled={!agreed}
              onPress={() => {
                agreeToVoiceConsent();
                setStep('check');
              }}
            />
          </View>
        </Animated.View>
      )}

      {step === 'check' && (
        <Animated.View entering={FadeIn.duration(240)}>
          <Text style={styles.title}>Quick check it’s you</Text>
          <Text style={styles.body}>Read this sentence out loud. It’s new each time, so nobody can use an old clip of someone else.</Text>
          <View style={styles.readBox}>
            <Text style={styles.readText}>{phrase}</Text>
          </View>
          <Recorder
            minSecs={MIN_CHECK_SECS}
            keepLabel="Next"
            onKeep={(uri) => {
              saveCheckClip(phrase, uri);
              setStep('sample');
            }}
          />
        </Animated.View>
      )}

      {step === 'sample' && (
        <Animated.View entering={FadeIn.duration(240)}>
          <Text style={styles.title}>Now read this out loud</Text>
          <Text style={styles.body}>Use your normal posting voice. About 20 seconds is plenty.</Text>
          <View style={styles.readBox}>
            <Text style={styles.readText}>{SAMPLE_SCRIPT}</Text>
          </View>
          <Recorder
            minSecs={MIN_SAMPLE_SECS}
            keepLabel="Use this"
            onKeep={(uri, secs) => {
              saveVoiceSample(uri, secs);
              setStep('preparing');
              learn.value = withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.cubic) });
              setTimeout(onDone, 2800);
            }}
          />
        </Animated.View>
      )}

      {step === 'preparing' && (
        <Animated.View entering={FadeIn.duration(240)}>
          <Text style={styles.title}>Jarvis is learning your voice</Text>
          <View style={styles.learnRow}>
            <JarvisOrb size={34} />
            <Text style={styles.learnText}>Picking up your tone and pace…</Text>
          </View>
          <View style={styles.learnTrack}>
            <Animated.View style={[styles.learnFill, bar]} />
          </View>
        </Animated.View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  proTag: { paddingHorizontal: 8, height: 20, justifyContent: 'center', borderRadius: 999, backgroundColor: '#FEF6E0', borderWidth: 1, borderColor: '#F6DC94' },
  proTagText: { fontSize: 10.5, fontWeight: '800', color: '#946B0F', letterSpacing: 0.6 },
  stepText: { fontSize: 12.5, fontWeight: '700', color: ds.text3 },
  title: { fontSize: 20, fontWeight: '800', color: ds.ink, letterSpacing: -0.3 },
  body: { fontSize: 14, lineHeight: 20, color: ds.text2, marginTop: 6 },
  points: { gap: 10, marginTop: 14 },
  point: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ds.purple, marginTop: 8 },
  pointText: { flex: 1, fontSize: 14, lineHeight: 20, color: ds.text2 },
  agreeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 18, padding: 12, borderRadius: 16, backgroundColor: 'rgba(237, 233, 254, 0.6)' },
  box: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: ds.text3, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  boxOn: { backgroundColor: ds.purple, borderColor: ds.purple },
  agreeText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '700', color: ds.ink },
  linkBtn: { alignSelf: 'flex-start', marginTop: 10 },
  link: { fontSize: 13.5, fontWeight: '700', color: ds.purple, textDecorationLine: 'underline' },
  cta: { marginTop: 16 },
  readBox: { marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: 'rgba(255, 255, 255, 0.8)', borderWidth: 1, borderColor: ds.line },
  readText: { fontSize: 16, lineHeight: 24, fontWeight: '600', color: ds.ink },
  levelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, height: 40, marginTop: 14 },
  levelBar: { width: 5, borderRadius: 3, backgroundColor: 'rgba(91, 62, 232, 0.15)' },
  levelBarOn: { backgroundColor: ds.purple },
  recRow: { alignItems: 'center', marginTop: 10, gap: 10 },
  recBtnWrap: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  recRing: { position: 'absolute', width: 72, height: 72, borderRadius: 36, backgroundColor: '#E5484D' },
  recBtn: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: ds.purple },
  recBtnOn: { backgroundColor: '#E5484D' },
  stopSquare: { width: 20, height: 20, borderRadius: 5, backgroundColor: '#FFFFFF' },
  recHint: { fontSize: 13.5, lineHeight: 19, color: ds.text2, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  learnRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  learnText: { fontSize: 14, color: ds.text2 },
  learnTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(91, 62, 232, 0.12)', marginTop: 14, overflow: 'hidden' },
  learnFill: { height: '100%', borderRadius: 4, backgroundColor: ds.purple },
});
