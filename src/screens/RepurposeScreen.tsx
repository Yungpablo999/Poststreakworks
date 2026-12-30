import React, { useEffect, useRef, useState } from 'react';
import { usePageWidth } from '../hooks/useBreakpoint';
import { View, ScrollView, Pressable, StyleSheet, Platform, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from '../components/SafeArea';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { Text, TextInput } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { AutoGrowInput } from '../components/ui/AutoGrowInput';
import { FitLines } from '../components/ui/FitLines';
import { AppToast } from '../components/ui/AppToast';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { JarvisOrb } from '../components/JarvisOrb';
import { FreeAppHeader } from '../components/FreeAppHeader';
import { FloatingTabBar, TabType } from '../components/FloatingTabBar';
import { PlatformChip } from '../components/composer/ComposerBlocks';
import { PlatformLogo, type PlatformLogoType } from '../components/onboarding/PlatformLogo';
import type { UserProfileData } from '../components/UserProfileModal';
import type { UserPersona } from '../components/HeaderDualModePills';
import type { FilmStyle, StudioVideo } from '../data';
import { usePlatforms } from '../hooks/usePlatforms';
import {
  describeRepurposeError,
  isLink,
  isUnreadableLinkError,
  MAX_REPURPOSE_PLATFORMS,
  repurpose,
  toRepurposePlatforms,
  type RepurposedVersion,
} from '../api/aiRepurpose';
import {
  fullCaption,
  readSavedRepurposeVideo, repurposeVideo, repurposeVideoDeps,
  type PlatformPlan,
  type RepurposeVideoResult,
} from '../api/aiRepurposeVideo';
import { describeViralCoachError, isYouTubeLink } from '../api/aiViralCoach';
import { blobFromUri } from '../api/media';
import { captureWithCamera, pickFromLibrary, type PickedMedia } from '../utils/media';
import { IdeaDeck, MomentTimeline, RecipeGrid, VideoPicker, clock } from '../components/repurpose/VideoStudio';
import { PastChecks } from '../components/checks/PastChecks';
import { ds } from '../theme/colors';

// Repurpose: the creator brings something they made and picks platforms.
//  - A video (picked or filmed) or a YouTube link to their own video: Jarvis watches it and plans
//    a version for each platform: which part to cut, how long, text on screen, sound, caption and
//    hashtags (POST /api/ai/repurpose/video, src/api/aiRepurposeVideo.ts).
//  - Text (a post, caption, script or transcript) or a link to a page: Jarvis writes a caption
//    for each platform (POST /api/ai/repurpose, src/api/aiRepurpose.ts).
// Limits are the server's: its 429 message is shown as sent.

const NAMES: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  threads: 'Threads',
  facebook: 'Facebook',
  x: 'X',
};

/** The chips on screen, most-used first (each one is a platform the backend can write for) */
const CHIP_PLATFORMS = ['tiktok', 'instagram', 'youtube', 'linkedin', 'threads', 'facebook'] as const;
const DEFAULT_PLATFORMS = ['tiktok', 'instagram', 'youtube', 'threads'];

type InputMode = 'video' | 'text' | 'link';
type VideoPhase = 'idle' | 'uploading' | 'watching';

const VIDEO_OPEN_FAILED = "That video couldn't be opened. If it's stored in iCloud, check your connection and try again, or choose another video.";

/** The closest film style for "Film this" on an idea */
function styleFor(formatLabel?: string): FilmStyle {
  const f = (formatLabel ?? '').toLowerCase();
  if (f.includes('dance') || f.includes('trend') || f.includes('aesthetic')) return 'dance';
  if (f.includes('comedy') || f.includes('skit')) return 'skit';
  return 'talking';
}

const tap = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};

function PlanRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.planRow}>
      <Text style={styles.planLabel}>{label}</Text>
      {children}
    </View>
  );
}

function PlanCard({
  plan,
  caption,
  index,
  onChange,
  onCopy,
  onUse,
}: {
  plan: PlatformPlan;
  caption: string;
  index: number;
  onChange: (text: string) => void;
  onCopy: () => void;
  onUse: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const name = NAMES[plan.platform] ?? plan.platform;
  const meta = [plan.format, plan.length].filter(Boolean).join(' · ');
  return (
    <Animated.View entering={FadeInUp.delay(80 * index).duration(360)}>
      <GlassCard strong radius={24} padding={16}>
        <View style={styles.vHead}>
          {plan.platform === 'x' ? <Text style={styles.xMark}>X</Text> : <PlatformLogo type={plan.platform as PlatformLogoType} size={34} />}
          <View style={styles.flex}>
            <Text style={styles.vName}>{name}</Text>
            {!!meta && <Text style={styles.planMeta}>{meta}</Text>}
          </View>
        </View>

        {plan.clips.length > 0 && (
          <PlanRow label="CUT">
            {plan.clips.map((c, i) => (
              <View key={i} style={styles.clip}>
                <View style={styles.clipTime}>
                  <Text style={styles.clipTimeText}>
                    {clock(c.start)}–{clock(c.end)}
                  </Text>
                </View>
                {!!c.why && <Text style={styles.planText}>{c.why}</Text>}
              </View>
            ))}
          </PlanRow>
        )}
        <PlanRow label="TEXT ON SCREEN">
          <Text style={styles.hookText}>“{plan.hook}”</Text>
        </PlanRow>
        {!!plan.sound && (
          <PlanRow label="SOUND">
            <Text style={styles.planText}>{plan.sound}</Text>
          </PlanRow>
        )}
        <Text style={[styles.planLabel, styles.captionLabel]}>CAPTION</Text>
        <View style={[styles.field, focused && styles.fieldOn]}>
          <AutoGrowInput
            value={caption}
            onChangeText={onChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            minHeight={60}
            style={styles.vBody}
            accessibilityLabel={`${name} caption`}
          />
        </View>
        <View style={styles.vActions}>
          <Pressable
            onPress={onCopy}
            accessibilityRole="button"
            accessibilityLabel={`Copy the ${name} caption`}
            style={({ pressed }) => [styles.copy, pressed && { transform: [{ scale: 0.96 }] }]}
          >
            <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
              <Rect x="8" y="8" width="12" height="12" rx="2.5" stroke={ds.purple} strokeWidth={2.2} />
              <Path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" stroke={ds.purple} strokeWidth={2.2} />
            </Svg>
            <Text style={styles.copyText}>Copy</Text>
          </Pressable>
          <View style={styles.flex}>
            <AppButton title="Use this" onPress={onUse} />
          </View>
        </View>
      </GlassCard>
    </Animated.View>
  );
}

interface RepurposeScreenProps {
  ideaTitle?: string;
  onBack: () => void;
  onNavigateTab?: (tab: TabType) => void;
  onOpenJarvisPro?: () => void;
  onUseVersion?: (caption: string, platform: string, idea: string) => void;
  userProfile?: UserProfileData;
  userPersona?: UserPersona;
  onTogglePersona?: () => void;
  onSwitchToPro?: () => void;
  /** A video picked elsewhere (e.g. from Growth). Jarvis can't watch it, so the screen asks for its transcript. */
  initialVideo?: StudioVideo;
  tier?: 'free' | 'pro';
  onSwitchToFree?: () => void;
  /** Kept for App.tsx; the screen no longer deals out video ideas. */
  onFilmIdea?: (title: string, style: FilmStyle) => void;
  /** Long videos go to Clip Maker in Video Lab */
  onOpenClipMaker?: () => void;
}

function VersionCard({
  v,
  index,
  onChange,
  onCopy,
  onUse,
}: {
  v: RepurposedVersion;
  index: number;
  onChange: (body: string) => void;
  onCopy: () => void;
  onUse: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const name = NAMES[v.platform] ?? v.platform;
  return (
    <Animated.View entering={FadeInUp.delay(80 * index).duration(360)}>
      <GlassCard strong radius={24} padding={16}>
        <View style={styles.vHead}>
          {v.platform !== 'x' && <PlatformLogo type={v.platform as PlatformLogoType} size={34} />}
          <View style={styles.flex}>
            <Text style={styles.vName}>{name}</Text>
          </View>
          <View style={styles.ready}>
            <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
              <Path d="M20 6L9 17l-5-5" stroke={ds.greenFill} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <Text style={styles.readyText}>Ready</Text>
          </View>
        </View>
        <View style={[styles.field, styles.vField, focused && styles.fieldOn]}>
          <AutoGrowInput
            value={v.content}
            onChangeText={onChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            minHeight={60}
            style={styles.vBody}
            accessibilityLabel={`${name} version`}
          />
        </View>
        <View style={styles.vActions}>
          <Pressable
            onPress={onCopy}
            accessibilityRole="button"
            accessibilityLabel={`Copy the ${name} version`}
            style={({ pressed }) => [styles.copy, pressed && { transform: [{ scale: 0.96 }] }]}
          >
            <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
              <Rect x="8" y="8" width="12" height="12" rx="2.5" stroke={ds.purple} strokeWidth={2.2} />
              <Path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" stroke={ds.purple} strokeWidth={2.2} />
            </Svg>
            <Text style={styles.copyText}>Copy</Text>
          </Pressable>
          <View style={styles.flex}>
            <AppButton title="Use this" onPress={onUse} />
          </View>
        </View>
      </GlassCard>
    </Animated.View>
  );
}

export const RepurposeScreen: React.FC<RepurposeScreenProps> = ({
  ideaTitle = '',
  onBack,
  onNavigateTab,
  onOpenJarvisPro,
  onUseVersion,
  userProfile,
  userPersona,
  onTogglePersona,
  onSwitchToPro,
  initialVideo,
  onSwitchToFree,
  onOpenClipMaker,
  onFilmIdea,
}) => {
  const pageWidth = usePageWidth();

  const [mode, setMode] = useState<InputMode>(ideaTitle ? 'text' : 'video');
  const [text, setText] = useState(ideaTitle);
  const [textFocused, setTextFocused] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkFocused, setLinkFocused] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);

  const [platforms, setPlatforms] = useState<string[]>(DEFAULT_PLATFORMS);
  const touchedPlatforms = useRef(false);
  const { platforms: connected } = usePlatforms();

  const [versions, setVersions] = useState<RepurposedVersion[]>([]);
  const [writing, setWriting] = useState<string[]>([]);
  const [usedSource, setUsedSource] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const latest = useRef(0);

  // A video: picked or filmed here, or a YouTube link in the link box
  const [picked, setPicked] = useState<PickedMedia | null>(null);
  const [fetchingVideo, setFetchingVideo] = useState(false);
  const [videoPhase, setVideoPhase] = useState<VideoPhase>('idle');
  const [plan, setPlan] = useState<RepurposeVideoResult | null>(null);
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [videoName, setVideoName] = useState('');
  const scrollRef = useRef<ScrollView>(null);

  // Start from the platforms the creator has connected (until they pick their own)
  const connectedIds = toRepurposePlatforms(connected.map((c) => c.platform)).filter((p) => (CHIP_PLATFORMS as readonly string[]).includes(p));
  const connectedKey = connectedIds.join(',');
  useEffect(() => {
    if (!touchedPlatforms.current && connectedIds.length > 0) setPlatforms(connectedIds.slice(0, MAX_REPURPOSE_PLATFORMS));
    // connectedKey stands for connectedIds
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectedKey]);

  const showToast = (m: string) => {
    setToast(m);
    setTimeout(() => setToast((t) => (t === m ? null : t)), 2800);
  };
  const toggle = (id: string) => {
    touchedPlatforms.current = true;
    setPlatforms((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const link = linkText.trim();
  const linkOk = isLink(link);
  const source = mode === 'link' ? link : text.trim();
  const watchesLink = mode === 'link' && isYouTubeLink(link);
  const watching = videoPhase !== 'idle';
  /** The backend has it: leaving the screen loses nothing */
  const [canLeave, setCanLeave] = useState(false);
  const busy = writing.length > 0 || watching || fetchingVideo;

  const chooseVideo = async (from: 'library' | 'camera') => {
    if (busy) return;
    tap();
    setInputError(null);
    setFetchingVideo(true);
    try {
      const v = from === 'library' ? await pickFromLibrary('video') : await captureWithCamera('video');
      if (v) {
        setPicked({ ...v, fileName: from === 'camera' ? undefined : v.fileName });
        setPlan(null);
      }
    } catch {
      setInputError(VIDEO_OPEN_FAILED);
    } finally {
      setFetchingVideo(false);
    }
  };

  const watch = async () => {
    const mine = ++latest.current;
    setCanLeave(false);
    const deps = repurposeVideoDeps(() => {
      if (mine !== latest.current) return;
      setVideoPhase('watching');
      setCanLeave(true);
    });
    const asked = toRepurposePlatforms(platforms);
    setInputError(null);
    setVersions([]);
    setPlan(null);
    setVideoPhase(watchesLink ? 'watching' : 'uploading');
    // The upload is the slow part on a phone; the watching starts once it is in
    const later = setTimeout(() => setVideoPhase((p) => (p === 'uploading' ? 'watching' : p)), 4000);
    try {
      let result: RepurposeVideoResult;
      if (mode === 'link') {
        result = await repurposeVideo({ youtubeUrl: link }, asked, undefined, deps);
        setVideoName('Your YouTube video');
      } else {
        const blob = await blobFromUri(picked!.uri);
        const typed = blob.type ? blob : new Blob([blob], { type: picked!.mimeType ?? 'video/mp4' });
        result = await repurposeVideo({ video: typed, durationSeconds: picked!.duration }, asked, undefined, deps);
        setVideoName(picked!.fileName ?? 'Your video');
      }
      if (mine !== latest.current) return;
      setPlan(result);
      setCaptions(Object.fromEntries(result.plans.map((p) => [p.platform, fullCaption(p)])));
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      if (mine !== latest.current) return;
      const msg = e instanceof Error && e.message === VIDEO_OPEN_FAILED ? e.message : describeViralCoachError(e);
      if (mode === 'link') setInputError(msg);
      else showToast(msg);
    } finally {
      clearTimeout(later);
      if (mine === latest.current) setVideoPhase('idle');
    }
  };

  const pasteLink = async () => {
    try {
      const t = await Clipboard.getStringAsync();
      if (t) {
        setLinkText(t.trim());
        setInputError(null);
      } else showToast('Nothing copied yet');
    } catch {
      showToast('Couldn’t paste. Try typing it.');
    }
  };

  const make = async () => {
    if (busy) return;
    if (mode === 'video' && !picked) {
      setInputError('Choose a video first.');
      return;
    }
    if (mode !== 'video' && !source) {
      setInputError(mode === 'link' ? 'Paste a link first.' : 'Paste your text first.');
      return;
    }
    if (mode === 'link' && !linkOk) {
      setInputError('That doesn’t look like a link. It should start with https://');
      return;
    }
    if (!platforms.length) {
      showToast('Pick at least one platform');
      return;
    }
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (mode === 'video' || watchesLink) {
      await watch();
      return;
    }
    setPlan(null);
    const mine = ++latest.current;
    const asked = toRepurposePlatforms(platforms);
    setInputError(null);
    setVersions([]);
    setWriting(asked);
    try {
      const next = await repurpose(source, asked);
      if (mine !== latest.current) return;
      setVersions(next);
      setUsedSource(source);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      if (mine !== latest.current) return;
      const msg = describeRepurposeError(e);
      if (isUnreadableLinkError(e)) setInputError(msg);
      else showToast(msg);
    } finally {
      if (mine === latest.current) setWriting([]);
    }
  };

  const copy = async (v: RepurposedVersion) => {
    try {
      await Clipboard.setStringAsync(v.content);
      showToast(`${NAMES[v.platform] ?? v.platform} version copied`);
    } catch {
      showToast('Couldn’t copy. Try again.');
    }
  };

  const copyText = async (platform: string, body: string) => {
    try {
      await Clipboard.setStringAsync(body);
      showToast(`${NAMES[platform] ?? platform} caption copied`);
    } catch {
      showToast('Couldn’t copy. Try again.');
    }
  };

  const order = (plan ? plan.plans.map((p) => p.platform) : versions.map((v) => v.platform)).map((p) => NAMES[p] ?? p);
  const planSeconds = plan
    ? Math.max(1, plan.durationSeconds ?? picked?.duration ?? 0, ...plan.moments.map((m) => m.at + 1))
    : 0;
  const ctaTitle = watching
    ? 'Jarvis is watching…'
    : busy
      ? fetchingVideo
        ? 'Getting your video ready…'
        : 'Jarvis is writing…'
      : mode === 'video' || watchesLink
        ? `Plan ${platforms.length} version${platforms.length === 1 ? '' : 's'}`
        : `Make ${platforms.length} version${platforms.length === 1 ? '' : 's'}`;
  const sparkle = (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2z" fill="#FFFFFF" />
    </Svg>
  );

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <FreeAppHeader
          backgroundColor="transparent"
          onBack={onBack}
          onOpenJarvisPro={onOpenJarvisPro}
          onSwitchToPro={onSwitchToPro}
          onSwitchToFree={onSwitchToFree}
          onTogglePersona={onTogglePersona}
          userPersona={userPersona}
          userProfile={userProfile}
        />
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          <ScrollView ref={scrollRef} contentContainerStyle={[styles.scroll, pageWidth]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Animated.View entering={FadeInUp.duration(500)} style={styles.headline}>
              <FitLines
                lines={['One post,', <Text key="e" style={styles.accent}>every platform</Text>]}
                textStyle={styles.headlineText}
                maxFontSize={34}
                align="left"
                accessibilityLabel="One post, every platform"
              />
            </Animated.View>

            <View style={styles.kindRow} accessibilityRole="radiogroup">
              {([['video', 'A video'], ['text', 'Text'], ['link', 'A link']] as const).map(([k, label]) => {
                const on = mode === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => {
                      if (Platform.OS !== 'web') Haptics.selectionAsync();
                      setMode(k);
                      setInputError(null);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={({ pressed }) => [styles.kindChip, on && styles.kindChipOn, pressed && { transform: [{ scale: 0.96 }] }]}
                  >
                    <Text style={[styles.kindText, on && styles.kindTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {mode === 'video' ? (
              <Animated.View key="video" entering={FadeIn.duration(240)}>
                <VideoPicker
                  video={
                    picked
                      ? { uri: picked.uri, name: picked.fileName ?? 'Your video', seconds: picked.duration ?? 0, source: picked.fileName ? 'upload' : 'camera' }
                      : null
                  }
                  onChoose={() => chooseVideo('library')}
                  onFilm={() => chooseVideo('camera')}
                  onClear={() => chooseVideo('library')}
                />
                {fetchingVideo && <Text style={styles.videoNote}>Getting your video ready…</Text>}
                {inputError && <Text style={styles.inputError} accessibilityLiveRegion="polite">{inputError}</Text>}
                <Text style={styles.ownerNote}>Use your own videos. From TikTok or Instagram, save the video to your phone first.</Text>
              </Animated.View>
            ) : mode === 'text' ? (
              <Animated.View key="text" entering={FadeIn.duration(240)}>
                <GlassCard strong radius={24} padding={16}>
                  <View style={styles.ideaHead}>
                    <JarvisOrb size={24} />
                    <Text style={styles.eyebrow}>YOUR POST</Text>
                  </View>
                  <Text style={styles.linkHelp}>
                    Paste a post, caption, script or idea you wrote. For a video, choose A video and Jarvis will watch it.
                  </Text>
                  {initialVideo && <Text style={styles.videoNote}>To use the video itself, save it to your phone and choose A video.</Text>}
                  <View style={[styles.field, styles.textField, textFocused && styles.fieldOn, inputError && styles.fieldError]}>
                    <AutoGrowInput
                      value={text}
                      onChangeText={(t) => {
                        setText(t);
                        if (inputError) setInputError(null);
                      }}
                      onFocus={() => setTextFocused(true)}
                      onBlur={() => setTextFocused(false)}
                      placeholder="Paste your text or transcript here"
                      minHeight={90}
                      style={styles.textInput}
                      accessibilityLabel="Your text or transcript"
                    />
                  </View>
                  {inputError && <Text style={styles.inputError} accessibilityLiveRegion="polite">{inputError}</Text>}
                </GlassCard>
              </Animated.View>
            ) : (
              <Animated.View key="link" entering={FadeIn.duration(240)}>
                <GlassCard strong radius={24} padding={16}>
                  <Text style={styles.eyebrow}>PASTE A LINK</Text>
                  <Text style={styles.linkHelp}>
                    A link to your article or blog post, or to your own YouTube video. Jarvis reads the page, or watches the video.
                  </Text>
                  <View style={styles.linkRow}>
                    <View style={[styles.field, styles.linkField, linkFocused && styles.fieldOn, inputError && styles.fieldError]}>
                      <TextInput
                        value={linkText}
                        onChangeText={(t) => {
                          setLinkText(t);
                          if (inputError) setInputError(null);
                        }}
                        onFocus={() => setLinkFocused(true)}
                        onBlur={() => setLinkFocused(false)}
                        placeholder="https://"
                        placeholderTextColor={ds.text3}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        selectionColor={ds.purple}
                        style={styles.linkInput}
                        accessibilityLabel="Link"
                      />
                    </View>
                    <Pressable onPress={pasteLink} accessibilityRole="button" style={({ pressed }) => [styles.pasteBtn, pressed && { transform: [{ scale: 0.96 }] }]}>
                      <Text style={styles.pasteText}>Paste</Text>
                    </Pressable>
                  </View>
                  {inputError ? (
                    <Text style={styles.inputError} accessibilityLiveRegion="polite">{inputError}</Text>
                  ) : link.length > 6 && !linkOk ? (
                    <Text style={styles.inputError}>That doesn’t look like a link yet.</Text>
                  ) : watchesLink ? (
                    <Text style={styles.videoNote}>A YouTube video: Jarvis will watch it.</Text>
                  ) : null}
                  <Text style={styles.ownerNote}>Repurpose your own work. Jarvis won’t copy someone else’s words.</Text>
                </GlassCard>
              </Animated.View>
            )}

            <Text style={styles.section}>Where should it go?</Text>
            <View style={styles.chips}>
              {CHIP_PLATFORMS.map((id) => (
                <PlatformChip key={id} id={id} name={NAMES[id]} selected={platforms.includes(id)} onPress={() => toggle(id)} />
              ))}
            </View>

            <View style={styles.cta}>
              <AppButton
                title={ctaTitle}
                size="lg"
                disabled={busy || (mode === 'link' && !linkOk)}
                onPress={make}
                iconRight={sparkle}
              />
            </View>

            {watching && (
              <Animated.View entering={FadeIn.duration(260)} style={styles.watchCard}>
                <GlassCard strong radius={24} padding={16}>
                  <View style={styles.writing}>
                    <JarvisOrb size={30} />
                    <View style={styles.flex}>
                      <Text style={styles.vName}>{videoPhase === 'uploading' ? 'Sending your video…' : 'Jarvis is watching your video'}</Text>
                      <Text style={styles.planText}>
                        {videoPhase === 'uploading'
                          ? 'Big videos take a moment on mobile data.'
                          : canLeave
                            ? 'Finding the best moments and checking what works on each platform right now. You can leave this screen. We’ll keep the result under Past checks.'
                            : 'Finding the best moments and checking what works on each platform right now. This takes about a minute.'}
                      </Text>
                    </View>
                  </View>
                </GlassCard>
              </Animated.View>
            )}

            {!busy && !plan && versions.length === 0 && (
              <View style={styles.watchCard}>
                <PastChecks
                  kind="repurpose_video"
                  refresh={inputError}
                  title={(raw) => {
                    const r = readSavedRepurposeVideo(raw);
                    return r && (r.summary || r.formatLabel || 'Your video');
                  }}
                  onOpen={(raw) => {
                    const saved = readSavedRepurposeVideo(raw);
                    if (!saved) return;
                    latest.current++;
                    setInputError(null);
                    setVideoName('Your video');
                    setPlan(saved);
                    setCaptions(Object.fromEntries(saved.plans.map((p) => [p.platform, fullCaption(p)])));
                  }}
                />
              </View>
            )}

            {plan && !watching && (
              <>
                <Animated.View entering={FadeInUp.duration(360)} style={styles.watchCard}>
                  <GlassCard strong radius={24} padding={16}>
                    <View style={styles.ideaHead}>
                      <JarvisOrb size={24} />
                      <Text style={styles.eyebrow}>JARVIS WATCHED {videoName.toUpperCase().slice(0, 40)}</Text>
                    </View>
                    {!!plan.summary && <Text style={styles.summary}>{plan.summary}</Text>}
                    <View style={styles.tags}>
                      {[plan.formatLabel, plan.niche, plan.sound ? `♪ ${plan.sound.title}${plan.sound.artist ? ` · ${plan.sound.artist}` : ''}` : undefined]
                        .filter((t): t is string => !!t)
                        .map((t) => (
                          <View key={t} style={styles.tag}>
                            <Text style={styles.tagText} numberOfLines={1}>{t}</Text>
                          </View>
                        ))}
                    </View>
                  </GlassCard>
                </Animated.View>

                {plan.moments.length > 0 && (
                  <View style={styles.watchCard}>
                    <MomentTimeline seconds={planSeconds} moments={plan.moments} />
                  </View>
                )}
                {plan.recipe.length > 0 && (
                  <>
                    <Text style={styles.section}>Why it works</Text>
                    <RecipeGrid recipe={plan.recipe} />
                  </>
                )}

                <Text style={styles.section}>Your versions</Text>
                <View style={styles.stack}>
                  {plan.plans.map((p, i) => (
                    <PlanCard
                      key={p.platform}
                      plan={p}
                      index={i}
                      caption={captions[p.platform] ?? fullCaption(p)}
                      onChange={(t) => setCaptions((c) => ({ ...c, [p.platform]: t }))}
                      onCopy={() => copyText(p.platform, captions[p.platform] ?? fullCaption(p))}
                      onUse={() => onUseVersion?.(captions[p.platform] ?? fullCaption(p), p.platform, plan.summary || videoName)}
                    />
                  ))}
                </View>

                {plan.trendNotes.length > 0 && (
                  <View style={styles.watchCard}>
                    <GlassCard radius={24} padding={16}>
                      <Text style={styles.eyebrow}>WORKING RIGHT NOW</Text>
                      {plan.trendNotes.map((n) => (
                        <Text key={n} style={styles.note}>
                          • {n}
                        </Text>
                      ))}
                    </GlassCard>
                  </View>
                )}

                {plan.ideas.length > 0 && (
                  <>
                    <Text style={styles.section}>Make the next one</Text>
                    <IdeaDeck
                      ideas={plan.ideas}
                      platforms={plan.plans.map((p) => p.platform)}
                      onFilm={(idea) => onFilmIdea?.(idea.title, styleFor(plan.formatLabel))}
                    />
                  </>
                )}
              </>
            )}

            {(versions.length > 0 || writing.length > 0) && (
              <>
                <Text style={styles.section}>Your versions</Text>
                <View style={styles.stack}>
                  {versions.map((v, i) => (
                    <VersionCard
                      key={v.platform}
                      v={v}
                      index={i}
                      onChange={(content) => setVersions((prev) => prev.map((x, j) => (j === i ? { ...x, content } : x)))}
                      onCopy={() => copy(v)}
                      onUse={() => onUseVersion?.(v.content, v.platform, usedSource)}
                    />
                  ))}
                  {writing.map((p) => (
                    <Animated.View key={`w-${p}`} entering={FadeIn.duration(200)}>
                      <GlassCard radius={20} padding={14}>
                        <View style={styles.writing}>
                          {p !== 'x' && <PlatformLogo type={p as PlatformLogoType} size={26} />}
                          <JarvisOrb size={20} />
                          <Text style={styles.writingText}>Writing the {NAMES[p] ?? p} version…</Text>
                        </View>
                      </GlassCard>
                    </Animated.View>
                  ))}
                </View>
              </>
            )}

            {(versions.length > 0 || plan) && !busy && order.length > 1 && (
              <Animated.View entering={FadeInUp.duration(350)} style={styles.tip}>
                <JarvisOrb size={24} />
                <Text style={styles.tipText}>
                  Tip: post on <Text style={styles.tipBold}>{order[0]}</Text> first, then{' '}
                  <Text style={styles.tipBold}>{order[1]}</Text> a little later, so each one gets its moment.
                </Text>
              </Animated.View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {toast && <AppToast message={toast} />}
      <FloatingTabBar activeTab="create" onTabPress={(t) => onNavigateTab?.(t)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 120, width: '100%', maxWidth: 560, alignSelf: 'center' },
  headline: { marginTop: 4, marginBottom: 16 },
  headlineText: { fontWeight: '800', letterSpacing: -0.8, color: ds.ink },
  accent: { color: ds.purple },
  kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  kindChip: { paddingHorizontal: 14, height: 38, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.85)', borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.95)' },
  kindChipOn: { backgroundColor: ds.purple, borderColor: ds.purple },
  kindText: { fontSize: 13.5, fontWeight: '800', color: ds.text2 },
  kindTextOn: { color: '#FFFFFF' },
  linkHelp: { fontSize: 13, color: ds.text2, marginTop: 4 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  linkField: { flex: 1, paddingVertical: 0, height: 48, justifyContent: 'center' },
  linkInput: { fontSize: 15, fontWeight: '600', color: ds.ink, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  pasteBtn: { height: 48, paddingHorizontal: 16, borderRadius: 16, justifyContent: 'center', backgroundColor: ds.purple },
  pasteText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  ownerNote: { fontSize: 12.5, lineHeight: 18, color: ds.text2, marginTop: 10 },
  ideaHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: ds.purple },
  field: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    padding: 12,
  },
  fieldOn: { borderColor: ds.purple, backgroundColor: '#FFFFFF' },
  section: { fontSize: 17, fontWeight: '800', color: ds.ink, letterSpacing: -0.2, marginTop: 24, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  cta: { marginTop: 18, gap: 8 },
  stack: { gap: 12 },
  vHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  vName: { fontSize: 16, fontWeight: '800', color: ds.ink },
  ready: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 999, backgroundColor: ds.greenBg },
  readyText: { fontSize: 11, fontWeight: '800', color: ds.greenFill },
  vBody: { fontSize: 14.5, lineHeight: 21 },
  vActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 46, paddingHorizontal: 14, borderRadius: 14, backgroundColor: ds.lavender },
  copyText: { fontSize: 14, fontWeight: '800', color: ds.purple },
  writing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  writingText: { fontSize: 13.5, fontWeight: '700', color: ds.purple },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    padding: 14,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
  },
  tipText: { flex: 1, fontSize: 13.5, lineHeight: 19, color: ds.text2 },
  vField: { marginTop: 12 },
  textField: { marginTop: 10 },
  textInput: { fontSize: 15.5, lineHeight: 22 },
  fieldError: { borderColor: '#B45309' },
  inputError: { fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: '#B45309', marginTop: 8 },
  videoNote: { fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: ds.purple, marginTop: 8 },
  tipBold: { fontWeight: '800', color: ds.ink },
  xMark: { fontSize: 22, fontWeight: '900', color: ds.ink, width: 34, textAlign: 'center' },
  planMeta: { fontSize: 12.5, fontWeight: '700', color: ds.text3, marginTop: 2 },
  planRow: { marginTop: 14 },
  planLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: ds.text3, marginBottom: 6 },
  captionLabel: { marginTop: 14 },
  planText: { fontSize: 13.5, lineHeight: 19, color: ds.text2 },
  hookText: { fontSize: 15, lineHeight: 21, fontWeight: '800', color: ds.ink },
  clip: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
  clipTime: { paddingHorizontal: 8, height: 22, borderRadius: 999, backgroundColor: ds.purple, justifyContent: 'center' },
  clipTimeText: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },
  watchCard: { marginTop: 16 },
  summary: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: ds.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tag: { paddingHorizontal: 10, height: 26, borderRadius: 999, justifyContent: 'center', backgroundColor: ds.lavender, maxWidth: '100%' },
  tagText: { fontSize: 12, fontWeight: '800', color: ds.purple },
  note: { fontSize: 13.5, lineHeight: 20, color: ds.text2, marginTop: 8 },
});
