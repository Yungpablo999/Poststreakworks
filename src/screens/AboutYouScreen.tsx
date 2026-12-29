import React, { useState } from 'react';
import { StyleSheet, View, ScrollView, Pressable, Platform } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import { BlurView } from 'expo-blur';
import { MascotSays } from '../components/mascot/MascotSays';
import { useWebFrame, useWideFrame } from '../components/web/WebAuthHeader';
import { SafeAreaView } from '../components/SafeArea';
import { Text, TextInput } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { FitLines } from '../components/ui/FitLines';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { OnboardingProgress } from '../components/onboarding/OnboardingProgress';
import { ds } from '../theme/colors';
import {
  GOALS,
  MAX_TOPICS,
  MAX_VOICES,
  VOICES,
  saveCreatorBrain,
  topicSuggestions,
  useCreatorBrain,
  type Goal,
  type Voice,
} from '../config/creatorBrain';
import { track } from '../config/analytics';

// Sign-up step 1, part two: the Creator Brain. Topics, goal and voice, all by
// tapping, so every idea, script and caption Jarvis writes sounds like them.

interface AboutYouScreenProps {
  niches: string[];
  onBack: () => void;
  onContinue: () => void;
}

const tap = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && { transform: [{ scale: 0.96 }] }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
    >
      {selected && (
        <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
          <Path d="M2.5 6.2L4.8 8.5L9.5 3.5" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
        </Svg>
      )}
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Choice({
  title,
  body,
  selected,
  onPress,
  role,
}: {
  title: string;
  body: string;
  selected: boolean;
  onPress: () => void;
  role: 'radio' | 'checkbox';
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.choiceOn, pressed && { opacity: 0.85 }]}
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={title}
    >
      <Text style={[styles.choiceTitle, selected && styles.choiceTitleOn]}>{title}</Text>
      <Text style={styles.choiceBody}>{body}</Text>
    </Pressable>
  );
}

export const AboutYouScreen: React.FC<AboutYouScreenProps> = ({ niches, onBack, onContinue }) => {
  const webFrame = useWebFrame();
  const wideFrame = useWideFrame();
  const saved = useCreatorBrain();
  const [topics, setTopics] = useState<string[]>(saved.topics);
  const [goal, setGoal] = useState<Goal | null>(saved.goal);
  const [voices, setVoices] = useState<Voice[]>(saved.voices);
  const [custom, setCustom] = useState('');
  const [adding, setAdding] = useState(false);

  const suggestions = topicSuggestions(niches);
  const shownTopics = [...suggestions, ...topics.filter((t) => !suggestions.includes(t))];

  const toggleTopic = (t: string) => {
    tap();
    setTopics((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length < MAX_TOPICS ? [...cur, t] : cur));
  };
  const addCustom = () => {
    const t = custom.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (t && !topics.includes(t) && topics.length < MAX_TOPICS) setTopics([...topics, t]);
    setCustom('');
    setAdding(false);
  };
  const toggleVoice = (v: Voice) => {
    tap();
    setVoices((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : cur.length < MAX_VOICES ? [...cur, v] : [cur[1], v]));
  };

  const ready = topics.length > 0 && goal !== null && voices.length > 0;
  const missing = topics.length === 0 ? 'a topic' : goal === null ? 'a goal' : voices.length === 0 ? 'how you sound' : '';

  const finish = () => {
    if (!ready) return;
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    saveCreatorBrain({ topics, goal, voices });
    track('about_you_done', { topics: topics.length, voices: voices.length, goal });
    onContinue();
  };

  const cta = (
    <View style={styles.ctaStack}>
      <AppButton
        title={ready ? 'Continue' : `Pick ${missing}`}
        size="lg"
        disabled={!ready}
        onPress={finish}
        iconRight={
          ready ? (
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
              <Path d="M5 12h14M13 6l6 6-6 6" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          ) : undefined
        }
      />
      <Pressable
        onPress={() => {
          track('about_you_skipped');
          onContinue();
        }}
        hitSlop={8}
        accessibilityRole="button"
        style={styles.skip}
      >
        <Text style={styles.skipText}>Skip for now</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {!webFrame && (
          <View style={styles.header}>
            <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn}>
              <BlurView intensity={30} tint="light" style={[StyleSheet.absoluteFill, { borderRadius: 20, overflow: 'hidden' }]} />
              <View>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path d="M15 18l-6-6 6-6" stroke={ds.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </View>
            </Pressable>
            <Animated.View entering={FadeInUp.duration(500)}>
              <OnboardingProgress current={0} />
            </Animated.View>
          </View>
        )}

        <ScrollView contentContainerStyle={[styles.scroll, wideFrame && webStyles.scroll]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <MascotSays text={'Now tell me a bit about you, so I sound like you.'} />
          <Animated.View entering={FadeInUp.delay(120).duration(550)}>
            <FitLines
              lines={['A little more about', <Text key="you" style={styles.titleAccent}>you</Text>]}
              textStyle={styles.title}
              maxFontSize={40}
              accessibilityLabel="A little more about you"
            />
            <Text style={styles.subtitle}>Three quick taps. Jarvis uses them so every idea, script and caption sounds like you.</Text>
            <Text style={styles.learnNote}>Jarvis also learns from your posts, to get closer to your style. You can switch that off in Settings.</Text>
          </Animated.View>

          {/* Topics */}
          <Animated.View entering={FadeInUp.delay(220).duration(500)} style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>What do you post about?</Text>
              <Text style={styles.sectionCount}>
                {topics.length} of {MAX_TOPICS}
              </Text>
            </View>
            <View style={styles.chips}>
              {shownTopics.map((t) => (
                <Chip key={t} label={t} selected={topics.includes(t)} onPress={() => toggleTopic(t)} />
              ))}
              {!adding && topics.length < MAX_TOPICS && (
                <Pressable onPress={() => setAdding(true)} style={[styles.chip, styles.chipAdd]} accessibilityRole="button" accessibilityLabel="Add your own topic">
                  <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                    <Path d="M12 5v14M5 12h14" stroke={ds.purple} strokeWidth={2.6} strokeLinecap="round" />
                  </Svg>
                  <Text style={[styles.chipText, { color: ds.purple }]}>Your own</Text>
                </Pressable>
              )}
            </View>
            {adding && (
              <Animated.View entering={FadeIn.duration(200)} style={styles.addRow}>
                <TextInput
                  value={custom}
                  onChangeText={setCustom}
                  placeholder="e.g. Plant care"
                  placeholderTextColor={ds.text3}
                  autoFocus
                  maxLength={30}
                  returnKeyType="done"
                  onSubmitEditing={addCustom}
                  onKeyPress={(e) => {
                    // Browsers: Enter adds it too
                    if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter') addCustom();
                  }}
                  style={styles.addInput}
                  accessibilityLabel="Your own topic"
                />
                <View style={styles.addBtn}>
                  <AppButton title="Add" onPress={addCustom} disabled={!custom.trim()} />
                </View>
              </Animated.View>
            )}
          </Animated.View>

          {/* Goal */}
          <Animated.View entering={FadeInUp.delay(320).duration(500)} style={styles.section}>
            <Text style={styles.sectionTitle}>What’s your main goal right now?</Text>
            <View style={styles.grid}>
              {GOALS.map((g) => (
                <View key={g.id} style={[styles.gridItem, wideFrame && webStyles.gridItem]}>
                  <Choice
                    role="radio"
                    title={g.title}
                    body={g.body}
                    selected={goal === g.id}
                    onPress={() => {
                      tap();
                      setGoal(g.id);
                    }}
                  />
                </View>
              ))}
            </View>
          </Animated.View>

          {/* Voice */}
          <Animated.View entering={FadeInUp.delay(420).duration(500)} style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>How do you sound?</Text>
              <Text style={styles.sectionCount}>Pick up to {MAX_VOICES}</Text>
            </View>
            <View style={styles.grid}>
              {VOICES.map((v) => (
                <View key={v.id} style={[styles.gridItem, wideFrame && webStyles.gridItem]}>
                  <Choice role="checkbox" title={v.title} body={v.example} selected={voices.includes(v.id)} onPress={() => toggleVoice(v.id)} />
                </View>
              ))}
            </View>
            <GlassCard radius={18} padding={12} style={styles.note}>
              <Text style={styles.noteText}>You can change all of this later in your profile.</Text>
            </GlassCard>
          </Animated.View>

          {wideFrame && <View style={webStyles.cta}>{cta}</View>}
        </ScrollView>

        {!wideFrame && (
          <View style={styles.footer}>
            <BlurView intensity={40} tint="light" style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, styles.footerFill]} />
            <SafeAreaView edges={['bottom']} style={styles.footerInner}>
              {cta}
            </SafeAreaView>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  safeArea: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 6, gap: 12 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
  },
  scroll: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 190, width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontWeight: '800', letterSpacing: -0.6, color: ds.ink },
  titleAccent: { color: ds.purple },
  subtitle: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 10, textAlign: 'center' },
  learnNote: { fontSize: 13, lineHeight: 19, color: ds.text3, marginTop: 8, textAlign: 'center' },
  section: { marginTop: 26 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: ds.ink, letterSpacing: -0.2, marginBottom: 12 },
  sectionCount: { fontSize: 12.5, fontWeight: '700', color: ds.text3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: ds.line,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  chipOn: { backgroundColor: ds.purple, borderColor: ds.purple },
  chipAdd: { borderStyle: 'dashed', borderColor: '#A99BFF', backgroundColor: 'transparent' },
  chipText: { fontSize: 14, fontWeight: '700', color: ds.ink },
  chipTextOn: { color: '#FFFFFF' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  addBtn: { width: 88 },
  addInput: {
    flex: 1,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: ds.purple,
    backgroundColor: '#FFFFFF',
    fontSize: 15,
    color: ds.ink,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  gridItem: { width: '48.5%' },
  choice: {
    minHeight: 76,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: ds.line,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  choiceOn: { borderColor: ds.purple, backgroundColor: 'rgba(237, 233, 254, 0.9)' },
  choiceTitle: { fontSize: 14.5, fontWeight: '800', color: ds.ink },
  choiceTitleOn: { color: ds.purple },
  choiceBody: { fontSize: 12.5, lineHeight: 17, color: ds.text2, marginTop: 4 },
  note: { marginTop: 14 },
  noteText: { fontSize: 13, color: ds.text2, textAlign: 'center' },
  ctaStack: { gap: 10 },
  skip: { alignSelf: 'center', paddingVertical: 2 },
  skipText: { fontSize: 14, fontWeight: '700', color: ds.text2 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.9)',
  },
  footerFill: { backgroundColor: 'rgba(247, 245, 240, 0.6)' },
  footerInner: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, width: '100%', maxWidth: 520, alignSelf: 'center' },
});

const webStyles = StyleSheet.create({
  scroll: { maxWidth: 760, paddingTop: 40, paddingBottom: 56 },
  cta: { width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: 32 },
  gridItem: { width: '32%' },
});
