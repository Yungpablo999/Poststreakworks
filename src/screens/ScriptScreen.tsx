import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  Platform,
  StatusBar,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from '../components/SafeArea';
import { Text } from '../components/ui/AppText';
import * as Haptics from 'expo-haptics';
import Svg, { Path, Rect } from 'react-native-svg';
import { FloatingTabBar, TabType } from '../components/FloatingTabBar';
import { UserProfileModal, UserProfileData } from '../components/UserProfileModal';
import { FreeAppHeader } from '../components/FreeAppHeader';
import { sFont } from '../utils/responsive';
import Reanimated, { FadeInUp } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { FitLines } from '../components/ui/FitLines';
import { AppButton } from '../components/ui/AppButton';
import { JarvisOrb } from '../components/JarvisOrb';
import { ScriptTimeline, PartCard, ReadThrough, ShotList, secondsFor, type PartKey } from '../components/script/ScriptBlocks';
import { ComposerToast } from '../components/composer/ComposerBlocks';
import { ChipRow } from '../components/ideas/IdeasBlocks';
import { ds } from '../theme/colors';
import { isHiddenScreen } from '../config/features';
import { AI_MESSAGES, platformIdFor } from '../api/ai';
import { SCRIPT_LENGTHS, defaultLength, describeScriptError, draftFormat, nearestLength, rewriteScriptPart, scriptDraft, scriptToText, writeScript, type Script, type SavedScript, type ScriptPart, type Shot } from '../api/aiScript';
import { describeDraftError, draftsApi } from '../api/drafts';
import { draftsStore } from '../hooks/useDrafts';

interface ScriptScreenProps {
  ideaTitle?: string;
  /** A script opened from drafts: shown as saved, and saving updates that draft */
  saved?: SavedScript & { draftId: string };
  format?: string;
  onBack: () => void;
  onLogout?: () => void;
  onOpenSchedule?: () => void;
  onOpenJarvisPro?: () => void;
  onNavigateTab?: (tab: TabType) => void;
  onUseAsPost?: (scriptData: { hook: string; body: string; takeaway: string; cta: string }) => void;
  userProfile?: UserProfileData;
  onSaveProfile?: (updated: UserProfileData) => void;
  /** Pro members: "Make a voiceover" (Voice Studio is out of v1). */
  tier?: 'free' | 'pro';
  onSwitchToFree?: () => void;
  onOpenVoiceStudio?: (script: string, title: string) => void;
}

/** What a carousel or a text post is measured in; null for a video, which has a length the creator picks */
export const notAVideo = (format?: string): string | null => {
  const f = (format || '').toLowerCase();
  if (f.includes('carousel')) return '6–8 slides · Carousel';
  if (f.includes('text') || f.includes('thread')) return 'Text-first · Thread';
  return null;
};

export const ScriptScreen: React.FC<ScriptScreenProps> = ({
  ideaTitle = '',
  saved,
  format,
  onBack,
  onLogout,
  onOpenJarvisPro,
  onNavigateTab,
  onUseAsPost,
  userProfile,
  onSaveProfile,
  tier = 'free',
  onSwitchToFree,
  onOpenVoiceStudio,
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('create');
  const isPro = tier === 'pro';
  const platform = platformIdFor(format);

  // The script Jarvis writes for this idea (hook, body, ask). The key lesson is the creator's own line.
  const [selectedHook, setSelectedHook] = useState(saved?.hook ?? '');
  const [bodyText, setBodyText] = useState(saved?.body ?? '');
  const [takeawayText, setTakeawayText] = useState(saved?.lesson ?? '');
  const [selectedCtaText, setSelectedCtaText] = useState(saved?.cta ?? '');
  const [shots, setShots] = useState<Shot[]>(saved?.shots ?? []);
  // The length picked, and the length the script on screen was written for
  const savedLength = saved ? nearestLength(secondsFor([saved.hook, saved.body, saved.lesson, saved.cta].join(' '))) : null;
  const [length, setLength] = useState(() => savedLength ?? defaultLength(format));
  const [writtenFor, setWrittenFor] = useState<number | null>(savedLength);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 2400);
  };

  // What Jarvis is working on: the whole script ('all') or one part. Driven by the request, not a timer.
  const [busy, setBusy] = useState<'all' | ScriptPart | null>(ideaTitle.trim() && !saved ? 'all' : null);
  // Saving again updates the same draft
  const savedDraftId = useRef<string | null>(saved?.draftId ?? null);
  // An answer that arrives after a newer request was made is dropped
  const latest = useRef(0);

  const applyScript = (s: Script) => {
    setSelectedHook(s.hook);
    setBodyText(s.body);
    setSelectedCtaText(s.cta);
    setShots(s.shots ?? []);
  };

  const writeWholeScript = () => {
    const mine = ++latest.current;
    const seconds = length;
    setBusy('all');
    writeScript(ideaTitle, { platform, seconds })
      .then((s) => {
        if (mine !== latest.current) return;
        applyScript(s);
        setWrittenFor(seconds);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      })
      .catch((e) => {
        if (mine === latest.current) showToast(describeScriptError(e));
      })
      .finally(() => {
        if (mine === latest.current) setBusy(null);
      });
  };

  // Jarvis writes the script when the screen opens (and again for a new idea)
  useEffect(() => {
    if (saved && ideaTitle === saved.title) return;
    if (!ideaTitle.trim()) {
      showToast(AI_MESSAGES.noTopic);
      return;
    }
    savedDraftId.current = null; // a new idea is a new draft
    writeWholeScript();
    // showToast and writeWholeScript only read the latest idea; the request starts when the idea changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaTitle, platform]);

  // Rewrite one part with Jarvis. The server keeps count of rewrites and says when the creator is out (429).
  const rewritePart = (k: ScriptPart) => {
    if (busy) return;
    // Nothing written yet (the first try failed): write the whole script instead
    if (!selectedHook.trim() && !bodyText.trim() && !selectedCtaText.trim()) {
      writeWholeScript();
      return;
    }
    const mine = ++latest.current;
    setBusy(k);
    rewriteScriptPart(ideaTitle, k, { hook: selectedHook, body: bodyText, cta: selectedCtaText }, platform)
      .then((s) => {
        if (mine !== latest.current) return;
        // Only the part asked for changes, so edits to the other parts are kept
        if (k === 'hook') setSelectedHook(s.hook);
        else if (k === 'body') setBodyText(s.body);
        else setSelectedCtaText(s.cta);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      })
      .catch((e) => {
        if (mine !== latest.current) return;
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        showToast(describeScriptError(e));
      })
      .finally(() => {
        if (mine === latest.current) setBusy(null);
      });
  };

  const handleTabPress = (tab: TabType) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setActiveTab(tab);
    if (onNavigateTab) {
      onNavigateTab(tab);
    }
  };

  const handleUseAsPost = () => {
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    if (onUseAsPost) {
      onUseAsPost({
        hook: selectedHook,
        body: bodyText,
        takeaway: takeawayText,
        cta: selectedCtaText,
      });
    }
  };

  const [justSaved, setJustSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const wholeScript = () => scriptToText({ hook: selectedHook, body: bodyText, lesson: takeawayText, cta: selectedCtaText, shots });
  const saveScriptDraft = async () => {
    if (saving || busy) return;
    if (!bodyText.trim()) {
      showToast('There is no script to save yet.');
      return;
    }
    setSaving(true);
    try {
      const input = { content: scriptDraft(ideaTitle, { hook: selectedHook, body: bodyText, lesson: takeawayText, cta: selectedCtaText, shots }), format: draftFormat(format) };
      const draft = savedDraftId.current ? await draftsApi.update(savedDraftId.current, input) : await draftsApi.create(input);
      savedDraftId.current = draft.id;
      void draftsStore.refresh();
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setJustSaved(true);
      showToast('Saved to drafts. Find it on Create.');
      setTimeout(() => setJustSaved(false), 2200);
    } catch (e) {
      showToast(describeDraftError(e));
    } finally {
      setSaving(false);
    }
  };
  const partRefs = useRef<{ [k: string]: View | null }>({});
  const scrollRef = useRef<ScrollView>(null);

  const jumpTo = (k: PartKey) => {
    const target = partRefs.current[k];
    const sv = scrollRef.current as (ScrollView & { getInnerViewRef?: () => unknown; getInnerViewNode?: () => unknown }) | null;
    const content = sv?.getInnerViewRef?.() ?? sv?.getInnerViewNode?.();
    if (target && sv && content) {
      target.measureLayout(content as never, (_x, y) => sv.scrollTo({ y: Math.max(0, y - 12), animated: true }), () => {});
    }
  };

  const copyScript = async () => {
    try {
      await Clipboard.setStringAsync(wholeScript());
      showToast('Script copied. Paste it into your notes or teleprompter.');
    } catch {
      showToast('Couldn’t copy. Try again.');
    }
  };

  const parts = [
    { key: 'hook' as PartKey, label: 'Hook', seconds: secondsFor(selectedHook) },
    { key: 'body' as PartKey, label: 'Body', seconds: secondsFor(bodyText) },
    ...(takeawayText.trim() ? [{ key: 'lesson' as PartKey, label: 'Lesson', seconds: secondsFor(takeawayText) }] : []),
    { key: 'cta' as PartKey, label: 'Ask', seconds: secondsFor(selectedCtaText) },
  ];

  const busyFor = (k: ScriptPart) => busy === 'all' || busy === k;
  const busyLabel = busy === 'all' ? 'Jarvis is writing…' : 'Jarvis is rewriting…';

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FAF8F5" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <View style={styles.container}>
          <GlassBackdrop />
          {/* 1. TOP AIRY HEADER BAR */}
          <FreeAppHeader
            backgroundColor="transparent"
            onBack={onBack}
            onOpenJarvisPro={onOpenJarvisPro}
            onSwitchToFree={onSwitchToFree}
            onOpenProfile={() => setShowProfileModal(true)}
            userProfile={userProfile}
          />

          {/* 2. MAIN SCROLLABLE CONTENT */}
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces={true}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {/* HEADLINE — same two-line structure on every screen size */}
            <Reanimated.View entering={FadeInUp.duration(500)} style={styles.headline}>
              <FitLines
                lines={['Turn your idea', <Text key="s" style={styles.headlineAccent}>into a script</Text>]}
                textStyle={styles.headlineText}
                maxFontSize={34}
                align="left"
                accessibilityLabel="Turn your idea into a script"
              />
            </Reanimated.View>

            {/* IDEA */}
            <Reanimated.View entering={FadeInUp.delay(80).duration(500)}>
              <GlassCard strong radius={24} padding={16}>
                <View style={styles.ideaTop}>
                  <JarvisOrb size={24} />
                  <Text style={styles.ideaEyebrow}>YOUR IDEA</Text>
                </View>
                <Text style={styles.ideaTitle}>“{ideaTitle}”</Text>
                {notAVideo(format) ? (
                  <View style={styles.durationChip}>
                    <Text style={styles.durationText}>{notAVideo(format)}</Text>
                  </View>
                ) : (
                  <View style={styles.lengths}>
                    <ChipRow
                      label="How long is the video?"
                      items={SCRIPT_LENGTHS.map((l) => ({ id: String(l.seconds), label: l.label }))}
                      selected={[String(length)]}
                      onToggle={(id) => setLength(Number(id))}
                    />
                    {writtenFor !== null && writtenFor !== length && (
                      <AppButton
                        title={`Write it for ${SCRIPT_LENGTHS.find((l) => l.seconds === length)?.label ?? 'this length'}`}
                        variant="glass"
                        disabled={busy !== null}
                        onPress={writeWholeScript}
                      />
                    )}
                  </View>
                )}
              </GlassCard>
            </Reanimated.View>

            {/* TIMELINE */}
            <Reanimated.View entering={FadeInUp.delay(160).duration(500)} style={styles.section}>
              <ScriptTimeline parts={parts} onJump={jumpTo} />
            </Reanimated.View>


            {/* PARTS */}
            <View style={styles.partsStack}>
              <PartCard
                n={1}
                partKey="hook"
                title="Hook"
                hint="The first 3 seconds: make them stop scrolling"
                value={selectedHook}
                onChange={setSelectedHook}
                rewriting={busyFor('hook')}
                busyLabel={busyLabel}
                onRewrite={() => rewritePart('hook')}
                viewRef={(v) => (partRefs.current.hook = v)}
              />
              <PartCard
                n={2}
                partKey="body"
                title="Body"
                hint="The story or tips, in your own words"
                value={bodyText}
                onChange={setBodyText}
                rewriting={busyFor('body')}
                busyLabel={busyLabel}
                onRewrite={() => rewritePart('body')}
                viewRef={(v) => (partRefs.current.body = v)}
              />
              <PartCard
                n={3}
                partKey="lesson"
                title="Key lesson"
                optional
                hint="One line people will remember"
                value={takeawayText}
                onChange={setTakeawayText}
                rewriting={false}
                viewRef={(v) => (partRefs.current.lesson = v)}
              />
              <PartCard
                n={4}
                partKey="cta"
                title="Ask viewers"
                hint="End with one thing for them to do"
                value={selectedCtaText}
                onChange={setSelectedCtaText}
                rewriting={busyFor('cta')}
                busyLabel={busyLabel}
                onRewrite={() => rewritePart('cta')}
                viewRef={(v) => (partRefs.current.cta = v)}
              />
            </View>

            {/* WHAT TO FILM */}
            {shots.length > 0 && (
              <View style={styles.section}>
                <ShotList shots={shots} />
              </View>
            )}

            {/* READ-THROUGH */}
            <View style={styles.section}>
              <ReadThrough
                parts={[
                  { label: 'Hook', text: selectedHook },
                  { label: 'Body', text: bodyText },
                  { label: 'Key lesson', text: takeawayText },
                  { label: 'Ask viewers', text: selectedCtaText },
                ]}
                onCopy={copyScript}
              />
            </View>

            {/* ACTIONS */}
            <View style={styles.actions}>
              <AppButton
                title="Use as post"
                size="lg"
                onPress={handleUseAsPost}
                iconRight={
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path d="M5 12h14M13 6l6 6-6 6" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                }
              />
              {/* Voice Studio is out of v1 (src/config/features.ts) */}
              {isPro && !isHiddenScreen('voice-studio') && (
                <AppButton
                  title="Make a voiceover"
                  variant="glass"
                  onPress={() =>
                    onOpenVoiceStudio?.([selectedHook, bodyText, takeawayText, selectedCtaText].filter(Boolean).join(' '), ideaTitle ?? '')
                  }
                  iconRight={
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                      <Rect x="9" y="2" width="6" height="12" rx="3" stroke={ds.purple} strokeWidth={2.2} />
                      <Path d="M5 11a7 7 0 0014 0M12 18v4" stroke={ds.purple} strokeWidth={2.2} strokeLinecap="round" />
                    </Svg>
                  }
                />
              )}
              <AppButton
                title={justSaved ? 'Saved to drafts' : 'Save draft'}
                variant="glass"
                onPress={saveScriptDraft}
                iconRight={
                  justSaved ? (
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                      <Path d="M20 6L9 17l-5-5" stroke={ds.greenFill} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
                    </Svg>
                  ) : undefined
                }
              />
            </View>
          </ScrollView>

          {toast && <ComposerToast message={toast} />}

          {/* UNIFIED SIGNATURE FLOATING TAB BAR */}
          <FloatingTabBar activeTab={activeTab} onTabPress={handleTabPress} />

          {/* CREATOR PROFILE */}
          <UserProfileModal
            visible={showProfileModal}
            onClose={() => setShowProfileModal(false)}
            onLogout={onLogout}
            initialProfile={userProfile}
            onSaveProfile={onSaveProfile}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: ds.bg,
  },
  container: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 120,
  },
  headline: { marginTop: 4, marginBottom: 16 },
  headlineText: { fontWeight: '800', letterSpacing: -0.8, color: ds.ink },
  headlineAccent: { color: ds.purple },
  ideaTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ideaEyebrow: { flex: 1, fontSize: 11, fontWeight: '800', letterSpacing: 1, color: ds.purple },
  durationChip: { alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 10, height: 26, justifyContent: 'center', borderRadius: 999, backgroundColor: ds.lavender },
  durationText: { fontSize: 11.5, fontWeight: '800', color: ds.purple },
  lengths: { marginTop: 14, gap: 12 },
  ideaTitle: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: ds.ink, letterSpacing: -0.4, marginTop: 10 },
  section: { marginTop: 16 },
  partsStack: { gap: 14, marginTop: 16 },
  actions: { gap: 10, marginTop: 18 },
  btnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },

  // 1. TOP HEADER
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 8 : 12,
    paddingBottom: 12,
    backgroundColor: '#FAF8F5',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EFEBF8',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  headerLogoWrapper: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerGhostLogo: {
    width: 40,
    height: 40,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    position: 'relative',
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(235, 230, 248, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  notificationDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#EF4444',
    borderWidth: 1.2,
    borderColor: '#FFFFFF',
  },

  // Top Pill Badges
  topBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 4,
  },
  freeScriptPill: {
    backgroundColor: '#FAF8FC',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingVertical: 4.5,
    paddingHorizontal: 11,
    borderRadius: 100,
  },
  freeScriptPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.4,
  },

  mainTitle: {
    fontSize: Platform.OS === 'web' ? ('clamp(15px, 3.8vw, 17px)' as any) : sFont(16),
    fontWeight: '700',
    color: '#171420',
    letterSpacing: -0.35,
    lineHeight: 22,
    marginBottom: 10,
    marginTop: 4,
  },

  // Selected Idea Card
  selectedIdeaCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 16,
    marginBottom: 14,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  selectedIdeaHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  selectedIdeaLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6D28D9',
    letterSpacing: 0.6,
  },
  selectedIdeaDuration: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
  },
  selectedIdeaTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#171420',
    lineHeight: 22,
    marginBottom: 12,
  },
  selectedIdeaTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    rowGap: 6,
  },
  ideaTagPill: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#EFECE6',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 100,
    flexShrink: 0,
  },
  ideaTagPillText: {
    fontSize: sFont(11),
    fontWeight: '700',
    color: '#475569',
  },
  streakSaverPill: {
    backgroundColor: '#EDE9FE',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 100,
    flexShrink: 0,
  },
  streakSaverPillText: {
    fontSize: sFont(11),
    fontWeight: '800',
    color: '#6D28D9',
  },

  // 2. Phase Buttons Row (4 Buttons)
  phaseTabsRow: {
    flexDirection: 'row',
    gap: 5,
    marginBottom: 14,
  },
  phaseTabBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  phaseTabBtnPrimary: {
    backgroundColor: '#582CDB',
    borderColor: '#582CDB',
  },
  phaseTabInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
  },
  phaseTabEmoji: {
    fontSize: 11,
  },
  phaseTabBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#582CDB',
    letterSpacing: 0,
  },
  phaseTabBtnTextPrimary: {
    color: '#FFFFFF',
  },

  // Section Cards
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 16,
    marginBottom: 14,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  sectionIcon: {
    fontSize: 15,
  },
  sectionTitle: {
    fontSize: sFont(15),
    fontWeight: '800',
    color: '#171420',
  },
  editableHintMicro: {
    fontSize: 9.5,
    color: '#7F7894',
    fontWeight: '700',
    backgroundColor: '#F3EEFB',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 5,
    overflow: 'hidden',
  },
  editsBadge: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    flexShrink: 0,
  },
  editsBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#6D28D9',
  },
  editSectionLink: {
    fontSize: sFont(12),
    fontWeight: '800',
    color: '#582CDB',
    marginLeft: 8,
    flexShrink: 0,
  },

  // Active Phase Studio Box
  activePhaseContainer: {
    marginBottom: 10,
  },
  currentSectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  studioActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  aiRewriteBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  aiRewriteBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#582CDB',
  },
  studioModalBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  studioModalBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#475569',
  },
  altHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 2,
  },
  freeBadgeMicro: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
  freeBadgeMicroText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: 0.4,
  },
  altListContainer: {
    gap: 8,
  },

  // Hook Boxes
  activeHookBox: {
    backgroundColor: '#FAF8FE',
    borderLeftWidth: 3.5,
    borderLeftColor: '#582CDB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EDE9FE',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 4,
  },
  hookInput: {
    fontSize: 14,
    fontWeight: '700',
    color: '#171420',
    lineHeight: 20,
    minHeight: 40,
    padding: 0,
    paddingLeft: 2,
    margin: 0,
  },
  alternativeHooksLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  altHookBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFECE6',
    padding: 12,
  },
  altHookType: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
    marginBottom: 2,
  },
  altHookText: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },

  // Body Content
  bodyContentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EFECE6',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  bodyInput: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 20,
    minHeight: 70,
    padding: 0,
    margin: 0,
  },
  bodyQuickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  bodyQuickActionChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  bodyQuickActionChipActive: {
    backgroundColor: '#582CDB',
    borderColor: '#582CDB',
  },
  bodyQuickActionIcon: {
    fontSize: 11,
  },
  bodyQuickActionText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
  },
  bodyQuickActionTextActive: {
    color: '#FFFFFF',
  },

  // Jarvis Creative Assistant Banner
  jarvisBannerCard: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  jarvisBannerHeaderRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginBottom: 14,
  },
  jarvisBannerFlameRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  jarvisBannerFlame: {
    width: 20,
    height: 20,
  },
  jarvisBannerText: {
    flex: 1,
    fontSize: 12.5,
    color: '#FFFFFF',
    lineHeight: 19,
    fontWeight: '600',
  },
  jarvisBannerChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    rowGap: 8,
  },
  jarvisBannerChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  jarvisBannerChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },

  // Takeaway Card
  takeawayBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFECE6',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  takeawayInput: {
    fontSize: 13,
    color: '#171420',
    lineHeight: 19,
    minHeight: 36,
    padding: 0,
    margin: 0,
  },
  takeawayActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  improveTakeawayBtn: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  improveTakeawayBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#582CDB',
    letterSpacing: 0.2,
  },

  // Call to Action Card
  ctaContentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EFECE6',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  ctaInput: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
    minHeight: 36,
  },
  ctaActionRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  useCtaBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#582CDB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  useCtaBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  shuffleCtaBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Streak Impact Card
  streakImpactCard: {
    backgroundColor: '#FEF3C7',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 14,
    marginBottom: 14,
  },
  streakImpactHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  streakImpactLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
    letterSpacing: 0.6,
  },
  streakImpactSub: {
    fontSize: 12.5,
    color: '#B45309',
    fontWeight: '600',
    marginTop: 2,
  },
  streakImpactXp: {
    fontSize: 16,
    fontWeight: '700',
    color: '#D97706',
  },
  streakProgressBarTrack: {
    height: 6,
    backgroundColor: '#FEF3C7',
    borderRadius: 3,
    overflow: 'hidden',
  },
  streakProgressBarFill: {
    width: '75%',
    height: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: 3,
  },

  // Script Preview Container
  scriptPreviewCard: {
    backgroundColor: '#F1F5F9',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
  },
  scriptPreviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  scriptPreviewLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  scriptPreviewPillsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  scriptPreviewPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  scriptPreviewInnerBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EFECE6',
    padding: 14,
    marginBottom: 12,
  },
  previewLineText: {
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 18,
  },
  previewLineBold: {
    fontWeight: '800',
    color: '#171420',
  },
  copyScriptBtn: {
    flexDirection: 'row',
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#582CDB',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  copyScriptBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#582CDB',
    letterSpacing: 0.5,
  },

  // Primary Bottom Actions
  useAsPostBtn: {
    height: 50,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 5,
    marginBottom: 10,
  },
  useAsPostGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  useAsPostBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  secondaryActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#582CDB',
    letterSpacing: 0.4,
  },

  // Large Modal Containers
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(23, 20, 32, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 20,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 8,
  },
  modalCardLarge: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 20,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 8,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#171420',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  modalCloseCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseCross: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
  },

  // Hook Modal Item Cards
  hookModalItemCard: {
    backgroundColor: '#FAF8FE',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 13,
    marginBottom: 10,
    overflow: 'hidden',
  },
  hookModalItemCardActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#582CDB',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  hookModalItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  hookModalItemType: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6D28D9',
    flex: 1,
    marginRight: 6,
  },
  hookModalItemTypeActive: {
    color: '#582CDB',
  },
  selectedCheckBadge: {
    backgroundColor: '#582CDB',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 5,
    flexShrink: 0,
    alignSelf: 'center',
  },
  selectedCheckText: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  modalTagRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  hookModalItemText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#171420',
    lineHeight: 19,
    marginBottom: 4,
  },
  hookModalItemDesc: {
    fontSize: 11,
    color: '#64748B',
  },

  // Body Modal Item Cards
  bodyModalItemCard: {
    backgroundColor: '#FAF8FE',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 13,
    marginBottom: 10,
    overflow: 'hidden',
  },
  bodyModalItemCardActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#582CDB',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  bodyModalItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  bodyModalItemTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#171420',
    flex: 1,
    marginRight: 6,
  },
  bodyModalItemTitleActive: {
    color: '#582CDB',
  },
  bodyModalTagPill: {
    backgroundColor: '#EDE9FE',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 5,
    flexShrink: 0,
  },
  bodyModalTagPillActive: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  bodyModalTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#6D28D9',
  },
  bodyModalTagTextActive: {
    color: '#582CDB',
  },
  bodyModalItemText: {
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 18,
  },

  // Lightweight Takeaway Menu Item Cards
  takeawayMenuItemCard: {
    backgroundColor: '#FAF8FE',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 12,
    marginBottom: 8,
    overflow: 'hidden',
  },
  takeawayMenuItemCardActive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#582CDB',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  takeawayMenuItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  takeawayMenuItemTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 6,
  },
  takeawayMenuIcon: {
    fontSize: 13,
  },
  takeawayMenuItemTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#171420',
    flexShrink: 1,
  },
  takeawayMenuItemTitleActive: {
    color: '#582CDB',
  },
  takeawayMenuTagPill: {
    backgroundColor: '#EDE9FE',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 5,
    flexShrink: 0,
  },
  takeawayMenuTagPillActive: {
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  takeawayMenuTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#6D28D9',
  },
  takeawayMenuTagTextActive: {
    color: '#582CDB',
  },
  takeawayMenuItemText: {
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 18,
  },
  takeawayMenuAiBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FAF5FF',
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
  },
  takeawayMenuAiBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#582CDB',
  },

  // CTA Modal Item Cards
  ctaModalItemCard: {
    backgroundColor: '#FAF8FE',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 13,
    marginBottom: 10,
    overflow: 'hidden',
  },
  ctaModalItemCardActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#582CDB',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  ctaModalItemHeader: {
    flexDirection: 'column',
    gap: 3,
    marginBottom: 6,
  },
  ctaModalHeaderTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    gap: 6,
  },
  ctaModalItemType: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6D28D9',
    flex: 1,
    marginRight: 6,
  },
  ctaModalItemTypeActive: {
    color: '#582CDB',
  },
  ctaModalGoal: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 2,
  },
  ctaModalItemText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#171420',
    lineHeight: 18,
  },

  modalFullBtn: {
    backgroundColor: '#582CDB',
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  modalFullBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  notifCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#F5F2EC',
  },
  notifCardUnread: {
    backgroundColor: '#F5F3FF',
    borderColor: '#DDD6FE',
  },
  notifBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#171420',
    marginBottom: 2,
  },
  notifBody: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
  },
  notifTime: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 4,
  },
  profileModalCardInner: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  profileModalIconRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EDE9FE',
    borderWidth: 2,
    borderColor: '#582CDB',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  profileModalName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#171420',
  },
  profileModalNiche: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 8,
  },
  profileModalLevelPill: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  profileModalLevelText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
  },
  chatCard: {
    backgroundColor: '#FAF8F5',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 12,
    marginBottom: 10,
  },
  chatSpeaker: {
    fontSize: 10,
    fontWeight: '700',
    color: '#582CDB',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  chatMsg: {
    fontSize: 12.5,
    color: '#171420',
    lineHeight: 18,
  },
});
