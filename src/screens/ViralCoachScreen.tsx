import React, { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StatusBar, StyleSheet, TextInput, View } from 'react-native';
import Reanimated, { Easing, FadeIn, FadeInUp, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from '../components/SafeArea';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { FitLines } from '../components/ui/FitLines';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { JarvisOrb } from '../components/JarvisOrb';
import { FreeAppHeader } from '../components/FreeAppHeader';
import { FloatingTabBar, type TabType } from '../components/FloatingTabBar';
import { UserProfileModal, type UserProfileData } from '../components/UserProfileModal';
import { captureWithCamera, pickFromLibrary, type PickedMedia } from '../utils/media';
import { blobFromUri } from '../api/media';
import { AREA_LABELS, checkVideo, describeViralCoachError, type ViralCoachResult } from '../api/aiViralCoach';
import { ds } from '../theme/colors';

// Viral Coach (v1): pick or film a short video, add the caption if there is
// one, and Gemini watches it and scores it before posting. Calm and honest:
// one score, a few clear areas, the three fixes that matter most. It compares
// with what tends to work and never promises views.

interface ViralCoachScreenProps {
  onBack: () => void;
  onNavigateTab?: (tab: TabType) => void;
  onOpenJarvisPro?: () => void;
  onSwitchToFree?: () => void;
  userProfile?: UserProfileData;
  onSaveProfile?: (updated: UserProfileData) => void;
  onLogout?: () => void;
}

type Phase = 'pick' | 'uploading' | 'watching' | 'done';

const ease = Easing.bezier(0.22, 1, 0.36, 1);
const tap = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

/** A number that glides to its value */
function useGlide(target: number, ms = 1100) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      setShown(target * (1 - Math.pow(1 - k, 4)));
      if (k >= 1) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [target, ms]);
  return shown;
}

/** One thin ring with the score in the middle */
function Ring({ score, size = 140 }: { score: number; size?: number }) {
  const shown = useGlide(score);
  const stroke = 6;
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`Score ${score} of 100`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(23, 20, 32, 0.07)" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={ds.purple}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(c * shown) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={styles.ringNum}>{Math.round(shown)}</Text>
      <Text style={styles.ringOf}>of 100</Text>
    </View>
  );
}

/** Thin bar that eases to its value */
function Bar({ value, delay = 0 }: { value: number; delay?: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withDelay(delay, withTiming(value, { duration: 800, easing: ease }));
  }, [value, delay, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={styles.barTrack}>
      <Reanimated.View style={[styles.barFill, style]} />
    </View>
  );
}

/** Slim moving line while the video is read */
function Sweep() {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false);
  }, [x]);
  const style = useAnimatedStyle(() => ({ left: `${-30 + x.value * 130}%` }));
  return (
    <View style={styles.sweepTrack}>
      <Reanimated.View style={[styles.sweepBar, style]} />
    </View>
  );
}

const formatLength = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : undefined);

const VIDEO_OPEN_FAILED = "That video couldn't be opened. If it's stored in iCloud, check your connection and try again, or choose another video.";

export function ViralCoachScreen({ onBack, onNavigateTab, onOpenJarvisPro, onSwitchToFree, userProfile, onSaveProfile, onLogout }: ViralCoachScreenProps) {
  const [video, setVideo] = useState<PickedMedia | null>(null);
  const [caption, setCaption] = useState('');
  const [phase, setPhase] = useState<Phase>('pick');
  const [result, setResult] = useState<ViralCoachResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  // The picker has closed but the video is still coming (from iCloud, or a big file)
  const [fetching, setFetching] = useState(false);
  const checking = phase === 'uploading' || phase === 'watching';
  const busy = checking || fetching;

  const choose = async (from: 'library' | 'camera') => {
    tap();
    setError(null);
    setFetching(true);
    try {
      const picked = from === 'library' ? await pickFromLibrary('video') : await captureWithCamera('video');
      if (picked) {
        setVideo(picked);
        setResult(null);
        setPhase('pick');
      }
    } catch {
      setError(VIDEO_OPEN_FAILED);
    } finally {
      setFetching(false);
    }
  };

  const run = async () => {
    if (!video || busy) return;
    tap();
    setError(null);
    setResult(null);
    setPhase('uploading');
    try {
      const blob = await blobFromUri(video.uri);
      const typed = blob.type ? blob : new Blob([blob], { type: video.mimeType ?? 'video/mp4' });
      // The upload is the slow part on a phone; the watching starts once it is in
      const watch = setTimeout(() => setPhase((p) => (p === 'uploading' ? 'watching' : p)), 4000);
      const r = await checkVideo({ video: typed, caption });
      clearTimeout(watch);
      setResult(r);
      setPhase('done');
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 50);
    } catch (e) {
      setError(describeViralCoachError(e));
      setPhase('pick');
    }
  };

  const reset = () => {
    tap();
    setVideo(null);
    setCaption('');
    setResult(null);
    setError(null);
    setPhase('pick');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FAF8F5" />
      <View style={styles.container}>
        <GlassBackdrop />
        <FreeAppHeader
          backgroundColor="transparent"
          onBack={onBack}
          onOpenJarvisPro={onOpenJarvisPro}
          onSwitchToFree={onSwitchToFree}
          onOpenProfile={() => setShowProfile(true)}
          userProfile={userProfile}
        />

        <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <Reanimated.View entering={FadeInUp.duration(500)} style={styles.headline}>
            <FitLines
              lines={['Check your video', <Text key="a" style={styles.headlineAccent}>before you post</Text>]}
              textStyle={styles.headlineText}
              maxFontSize={34}
              align="left"
              accessibilityLabel="Check your video before you post"
            />
          </Reanimated.View>

          {result ? (
            <Reanimated.View entering={FadeIn.duration(400)}>
              <GlassCard strong radius={26} padding={20}>
                <View style={styles.resultTop}>
                  <Ring score={result.score} />
                  <View style={styles.resultSide}>
                    <View style={styles.verdictChip}>
                      <Text style={styles.verdictText}>{result.verdict}</Text>
                    </View>
                    {result.summary ? <Text style={styles.summary}>{result.summary}</Text> : null}
                  </View>
                </View>

                {result.checks.length > 0 && (
                  <View style={styles.checks}>
                    {result.checks.map((c, i) => (
                      <View key={c.area} style={styles.checkRow}>
                        <View style={styles.checkHead}>
                          <Text style={styles.checkLabel}>{AREA_LABELS[c.area]}</Text>
                          <Text style={styles.checkScore}>{c.score}</Text>
                        </View>
                        <Bar value={c.score} delay={150 + i * 90} />
                        <Text style={styles.checkNote}>{c.note}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </GlassCard>

              <View style={styles.section}>
                <GlassCard radius={24} padding={18}>
                  <View style={styles.eyebrowRow}>
                    <JarvisOrb size={22} />
                    <Text style={styles.eyebrow}>THREE FIXES THAT MATTER MOST</Text>
                  </View>
                  {result.tips.map((t, i) => (
                    <View key={i} style={styles.tipRow}>
                      <View style={styles.tipNum}>
                        <Text style={styles.tipNumText}>{i + 1}</Text>
                      </View>
                      <Text style={styles.tipText}>{t}</Text>
                    </View>
                  ))}
                </GlassCard>
              </View>

              <View style={styles.section}>
                <AppButton title="Check another video" variant="glass" onPress={reset} />
              </View>
            </Reanimated.View>
          ) : (
            <Reanimated.View entering={FadeInUp.delay(80).duration(500)}>
              <GlassCard strong radius={24} padding={18}>
                <View style={styles.eyebrowRow}>
                  <JarvisOrb size={22} />
                  <Text style={styles.eyebrow}>YOUR VIDEO</Text>
                </View>

                {video ? (
                  <View style={styles.picked}>
                    <Text style={styles.pickedTitle}>Video ready</Text>
                    <Text style={styles.pickedMeta}>
                      {[formatLength(video.duration), video.sizeBytes ? (video.sizeBytes < 1024 * 1024 ? 'under 1 MB' : `${Math.round(video.sizeBytes / (1024 * 1024))} MB`) : undefined].filter(Boolean).join(' · ') || 'Selected'}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.intro}>Jarvis watches your video and scores the hook, pacing, visuals, sound and caption, then gives you the three fixes that matter most.</Text>
                )}

                <View style={styles.pickRow}>
                  <View style={styles.flex}>
                    <AppButton title={video ? 'Choose another' : 'Choose a video'} variant="glass" onPress={() => choose('library')} disabled={busy} />
                  </View>
                  <View style={styles.flex}>
                    <AppButton title="Film one" variant="glass" onPress={() => choose('camera')} disabled={busy} />
                  </View>
                </View>

                {fetching && <Text style={styles.busyHint}>Getting your video ready…</Text>}

                <Text style={styles.label}>Caption (optional)</Text>
                <TextInput
                  value={caption}
                  onChangeText={setCaption}
                  placeholder="Paste the caption you plan to use"
                  placeholderTextColor={ds.text3}
                  style={styles.input}
                  multiline
                  maxLength={2200}
                  editable={!busy}
                  accessibilityLabel="Caption"
                />
              </GlassCard>

              {checking && (
                <Reanimated.View entering={FadeIn.duration(300)} style={styles.section}>
                  <GlassCard radius={20} padding={16}>
                    <Text style={styles.busyText}>{phase === 'uploading' ? 'Sending your video securely…' : 'Jarvis is watching your video…'}</Text>
                    <Sweep />
                    <Text style={styles.busyHint}>This usually takes under a minute.</Text>
                  </GlassCard>
                </Reanimated.View>
              )}

              {error && (
                <Text style={styles.error} accessibilityRole="alert">
                  {error}
                </Text>
              )}

              <View style={styles.section}>
                <AppButton title={checking ? 'Checking…' : 'Check my video'} onPress={run} disabled={!video || busy} />
              </View>
              <Text style={styles.footnote}>Viral Coach compares your video with what tends to work. It never promises views.</Text>
            </Reanimated.View>
          )}
        </ScrollView>

        <FloatingTabBar
          activeTab="create"
          onTabPress={(tab) => {
            tap();
            onNavigateTab?.(tab);
          }}
        />

        <UserProfileModal visible={showProfile} onClose={() => setShowProfile(false)} onLogout={onLogout} initialProfile={userProfile} onSaveProfile={onSaveProfile} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: ds.bg },
  container: { flex: 1, width: '100%' },
  flex: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 140 },
  headline: { marginTop: 4, marginBottom: 16 },
  headlineText: { fontWeight: '800', letterSpacing: -0.8, color: ds.ink },
  headlineAccent: { color: ds.purple },
  section: { marginTop: 16 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  eyebrow: { flex: 1, fontSize: 11, fontWeight: '800', letterSpacing: 1, color: ds.purple },
  intro: { fontSize: 15, lineHeight: 22, color: ds.text2 },
  picked: { gap: 2 },
  pickedTitle: { fontSize: 17, fontWeight: '800', color: ds.ink },
  pickedMeta: { fontSize: 13.5, color: ds.text3 },
  pickRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  label: { marginTop: 16, marginBottom: 6, fontSize: 12.5, fontWeight: '700', color: ds.text2 },
  input: {
    minHeight: 72,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ds.line,
    backgroundColor: ds.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: ds.ink,
    textAlignVertical: 'top',
  },
  busyText: { fontSize: 15, fontWeight: '700', color: ds.ink },
  busyHint: { marginTop: 8, fontSize: 12.5, color: ds.text3 },
  sweepTrack: { marginTop: 12, height: 4, borderRadius: 4, backgroundColor: ds.lavender, overflow: 'hidden' },
  sweepBar: { position: 'absolute', top: 0, bottom: 0, width: '30%', borderRadius: 4, backgroundColor: ds.purple },
  error: { marginTop: 14, fontSize: 14, lineHeight: 20, color: '#B42318', fontWeight: '600' },
  footnote: { marginTop: 12, fontSize: 12.5, lineHeight: 18, color: ds.text3, textAlign: 'center' },
  resultTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  resultSide: { flex: 1, gap: 8 },
  ringNum: { fontSize: 38, fontWeight: '800', color: ds.ink, letterSpacing: -1 },
  ringOf: { fontSize: 12, color: ds.text3, marginTop: -2 },
  verdictChip: { alignSelf: 'flex-start', paddingHorizontal: 12, height: 30, justifyContent: 'center', borderRadius: 999, backgroundColor: ds.lavender },
  verdictText: { fontSize: 13, fontWeight: '800', color: ds.purple },
  summary: { fontSize: 14.5, lineHeight: 20, color: ds.text2 },
  checks: { marginTop: 18, gap: 14 },
  checkRow: { gap: 6 },
  checkHead: { flexDirection: 'row', justifyContent: 'space-between' },
  checkLabel: { fontSize: 14, fontWeight: '700', color: ds.ink },
  checkScore: { fontSize: 14, fontWeight: '800', color: ds.purple },
  checkNote: { fontSize: 13, lineHeight: 18, color: ds.text2 },
  barTrack: { height: 4, borderRadius: 4, backgroundColor: 'rgba(23, 20, 32, 0.07)', overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 4, backgroundColor: ds.purple },
  tipRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 10 },
  tipNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: ds.purple, alignItems: 'center', justifyContent: 'center' },
  tipNumText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  tipText: { flex: 1, fontSize: 15, lineHeight: 21, color: ds.ink },
});
