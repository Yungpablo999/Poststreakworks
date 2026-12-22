import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { BackHandler, Image, Platform, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../ui/AppText';
import { DESIGN_MODE } from '../../config/designMode';
import { asIs } from '../../theme/appearance';
import { isTourActive } from '../../tour/tour';
import { MILESTONES, MILESTONE_DAYS, nextMilestone, shareText, type MilestoneDay } from '../../streak/milestones';
import { anyPopupOpen, subscribeToPopups } from '../../streak/popups';
import {
  clearCelebration,
  getPendingCelebration,
  markCelebrationShown,
  subscribeToCelebration,
  watchStreakCelebrations,
} from '../../streak/celebration';

// The full-screen moment when a creator's streak reaches a big day. In about two seconds: the
// ghost dashes in from the left with its speed lines, lands, light and confetti burst out, the
// number flips to the new day, then the words and buttons rise in. After that it floats gently
// until they carry on. Motion glides (no springy bounce); Reduce Motion shows the finished
// picture straight away.

export const STREAK_IMAGES: Record<MilestoneDay, number> = {
  1: require('../../../assets/streak/day-1.webp'),
  3: require('../../../assets/streak/day-3.webp'),
  7: require('../../../assets/streak/day-7.webp'),
  14: require('../../../assets/streak/day-14.webp'),
  30: require('../../../assets/streak/day-30.webp'),
  50: require('../../../assets/streak/day-50.webp'),
  100: require('../../../assets/streak/day-100.webp'),
  200: require('../../../assets/streak/day-200.webp'),
  365: require('../../../assets/streak/day-365.webp'),
};

// Dark mode and the Studio look repaint colours (theme/appearance.ts). This screen is a night sky in
// every look, so its elements are marked and its styles stay out of StyleSheet.create.
const KEEP_COLORS = { 'data-keep-colors': true } as object;

const asWritten = <T extends StyleSheet.NamedStyles<T>>(styles: T & StyleSheet.NamedStyles<any>): T => {
  Object.values(styles).forEach((s) => asIs(s as object));
  return styles;
};

const out = Easing.out(Easing.cubic);
const glide = Easing.inOut(Easing.sin);
const DASH_AT = 220;
const DASH_MS = 620;
const LAND = DASH_AT + DASH_MS;
const PIECES = 34;

// ─── Pieces ─────────────────────────────────────────────────────────────────
function Confetto({ i, t, reach, color }: { i: number; t: SharedValue<number>; reach: number; color: string }) {
  // Spread evenly round a circle, with a fixed wobble so it doesn't look like a wheel
  const angle = (i / PIECES) * Math.PI * 2 + ((i * 37) % 10) / 14;
  const dist = reach * (0.5 + ((i * 53) % 100) / 180);
  const spin = (i % 2 ? 1 : -1) * (240 + (i % 5) * 90);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.04, 0.6, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: Math.cos(angle) * dist * (1 - Math.pow(1 - t.value, 3)) },
      { translateY: Math.sin(angle) * dist * (1 - Math.pow(1 - t.value, 3)) + reach * 0.75 * t.value * t.value },
      { rotate: `${spin * t.value}deg` },
    ],
  }));
  const round = i % 4 === 0;
  return (
    <Animated.View style={[styles.confetto, style]}>
      {/* The colour sits on a plain View: animated styles are merged, which would lose asIs */}
      <View
        {...KEEP_COLORS}
        style={asIs({ backgroundColor: color, width: round ? 9 : 8, height: round ? 9 : 14, borderRadius: round ? 5 : 2 })}
      />
    </Animated.View>
  );
}

/** Soft light rays turning slowly behind the character */
function Rays({ size, color }: { size: number; color: string }) {
  const wedge = (a: number) => {
    const w = 0.12;
    const p = (x: number) => `${50 + 50 * Math.cos(x)} ${50 + 50 * Math.sin(x)}`;
    return `M50 50 L${p(a - w)} L${p(a + w)} Z`;
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="ray" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
          <Stop {...KEEP_COLORS} offset="0.15" stopColor={color} stopOpacity={0.5} />
          <Stop {...KEEP_COLORS} offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <G>
        {Array.from({ length: 12 }).map((_, i) => (
          <Path key={i} d={wedge((i / 12) * Math.PI * 2)} fill="url(#ray)" />
        ))}
      </G>
    </Svg>
  );
}

function Glow({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="glow" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
          <Stop {...KEEP_COLORS} offset="0" stopColor={color} stopOpacity={0.85} />
          <Stop {...KEEP_COLORS} offset="0.45" stopColor={color} stopOpacity={0.35} />
          <Stop {...KEEP_COLORS} offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={100} height={100} fill="url(#glow)" />
    </Svg>
  );
}

/** The day number: yesterday's rolls up and out, today's rolls in */
function FlipNumber({ day, t, size }: { day: number; t: SharedValue<number>; size: number }) {
  const h = Math.round(size * 1.2);
  const before = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ translateY: -h * 0.7 * t.value }] }));
  const after = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ translateY: h * 0.7 * (1 - t.value) }, { scale: 0.7 + 0.3 * t.value }],
  }));
  const number = [styles.number, { fontSize: size, lineHeight: h }];
  return (
    <View style={{ height: h, alignSelf: 'stretch', overflow: 'hidden' }}>
      <Animated.View style={[styles.numberRow, before]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Text keepColors {...KEEP_COLORS} style={number}>{day - 1}</Text>
      </Animated.View>
      <Animated.View style={[styles.numberRow, after]}>
        <Text keepColors {...KEEP_COLORS} style={number}>{day}</Text>
      </Animated.View>
    </View>
  );
}

// ─── The celebration ────────────────────────────────────────────────────────
export function StreakCelebrationView({
  day,
  currentDays = day,
  onDone,
}: {
  day: MilestoneDay;
  currentDays?: number;
  onDone: () => void;
}) {
  const m = MILESTONES[day];
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const tiny = height < 620; // the smallest phones, and phones on their side
  const ghost = Math.round(Math.min(width * 0.74, height * (tiny ? 0.3 : 0.38), 360));
  const [copied, setCopied] = useState(false);

  const start = reduce ? 1 : 0;
  const sky = useSharedValue(start);
  const dash = useSharedValue(start);
  const squash = useSharedValue(0);
  const light = useSharedValue(start);
  const ring = useSharedValue(0);
  const burst = useSharedValue(0);
  const flip = useSharedValue(start);
  const words = useSharedValue(start);
  const actions = useSharedValue(start);
  const float = useSharedValue(0);
  const turn = useSharedValue(0);
  const wiggle = useSharedValue(0);
  const leave = useSharedValue(1);

  useEffect(() => {
    if (reduce) return;
    sky.value = withTiming(1, { duration: 280, easing: out });
    dash.value = withDelay(DASH_AT, withTiming(1, { duration: DASH_MS, easing: out }));
    squash.value = withDelay(LAND - 90, withSequence(withTiming(1, { duration: 120, easing: out }), withTiming(0, { duration: 380, easing: glide })));
    light.value = withDelay(LAND - 60, withTiming(1, { duration: 600, easing: out }));
    ring.value = withDelay(LAND - 60, withTiming(1, { duration: 800, easing: out }));
    burst.value = withDelay(LAND - 40, withTiming(1, { duration: 2400, easing: Easing.linear }));
    flip.value = withDelay(LAND + 120, withTiming(1, { duration: 460, easing: out }));
    words.value = withDelay(LAND + 480, withTiming(1, { duration: 420, easing: out }));
    actions.value = withDelay(LAND + 800, withTiming(1, { duration: 420, easing: out }));
    float.value = withDelay(LAND + 450, withRepeat(withTiming(1, { duration: 2400, easing: glide }), -1, true));
    turn.value = withRepeat(withTiming(1, { duration: 40000, easing: Easing.linear }), -1, false);
    if (Platform.OS === 'web') return;
    const id = setTimeout(() => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), LAND);
    return () => clearTimeout(id);
    // Plays once for this milestone
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback(() => {
    if (reduce) return onDone();
    leave.value = withTiming(0, { duration: 240, easing: out }, (finished) => {
      if (finished) runOnJS(onDone)();
    });
  }, [leave, onDone, reduce]);

  // Android's back button and the Escape key carry on, like the button
  useEffect(() => {
    if (Platform.OS === 'web') {
      const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);

  const share = async () => {
    const message = shareText(day);
    try {
      if (Platform.OS !== 'web') return void (await Share.share({ message }));
      if (typeof navigator !== 'undefined' && navigator.share) return void (await navigator.share({ text: message }));
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return; // they closed the share sheet
    }
    await Clipboard.setStringAsync(message).then(() => setCopied(true)).catch(() => undefined);
  };

  const tap = () => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (reduce) return;
    wiggle.value = withSequence(
      withTiming(-8, { duration: 90, easing: out }),
      withTiming(8, { duration: 130, easing: glide }),
      withTiming(0, { duration: 180, easing: glide }),
    );
  };

  const rootStyle = useAnimatedStyle(() => ({ opacity: sky.value * leave.value }));
  const ghostStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dash.value, [0, 0.15], [0, 1], 'clamp'),
    transform: [
      { translateX: -width * 0.75 * (1 - dash.value) },
      { translateY: ghost * 0.5 * (1 - dash.value) - 10 * float.value },
      { rotate: `${14 * (1 - dash.value) - 1.5 + 3 * float.value + wiggle.value}deg` },
      { scaleX: (0.35 + 0.65 * dash.value) * (1 + 0.07 * squash.value) },
      { scaleY: (0.35 + 0.65 * dash.value) * (1 - 0.08 * squash.value + 0.012 * float.value) },
    ],
  }));
  const linesStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dash.value, [0, 0.2, 0.75, 1], [0, 0.9, 0.7, 0]),
    transform: [{ translateX: -width * 0.75 * (1 - dash.value) - ghost * 0.55 }, { translateY: ghost * 0.5 * (1 - dash.value) }, { scaleX: 1.6 - dash.value }],
  }));
  const lightStyle = useAnimatedStyle(() => ({ opacity: light.value * (0.85 + 0.15 * float.value), transform: [{ scale: 0.5 + 0.5 * light.value }] }));
  const raysStyle = useAnimatedStyle(() => ({ opacity: 0.7 * light.value, transform: [{ scale: 0.6 + 0.4 * light.value }, { rotate: `${turn.value * 360}deg` }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: interpolate(ring.value, [0, 0.05, 1], [0, 0.7, 0]), transform: [{ scale: 0.4 + 1.5 * ring.value }] }));
  const wordsStyle = useAnimatedStyle(() => ({ opacity: words.value, transform: [{ translateY: 16 * (1 - words.value) }] }));
  const actionsStyle = useAnimatedStyle(() => ({ opacity: actions.value, transform: [{ translateY: 16 * (1 - actions.value) }] }));

  const next = nextMilestone(currentDays);
  const left = next ? next - currentDays : 0;
  const centre = (size: number) => ({ position: 'absolute' as const, width: size, height: size, left: (width - size) / 2, top: (ghost - size) / 2 });

  return (
    <Animated.View
      testID="streak-celebration"
      accessibilityViewIsModal
      role="dialog"
      aria-modal
      aria-label={`${day} day streak. ${m.title}`}
      style={[styles.root, rootStyle]}
      {...KEEP_COLORS}
    >
      <LinearGradient {...KEEP_COLORS} colors={m.sky} style={StyleSheet.absoluteFill} />
      <View style={[styles.page, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }]}>
        <View style={{ width, height: ghost, zIndex: 1 }}>
          <Animated.View pointerEvents="none" style={[centre(ghost * 2.4), raysStyle]}>
            <Rays {...KEEP_COLORS} size={ghost * 2.4} color={m.glow} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[centre(ghost * 1.7), lightStyle]}>
            <Glow {...KEEP_COLORS} size={ghost * 1.7} color={m.glow} />
          </Animated.View>
          <Animated.View {...KEEP_COLORS} pointerEvents="none" style={[centre(ghost), styles.ring, asIs({ borderRadius: ghost / 2, borderColor: m.glow }), ringStyle]} />
          <Animated.View pointerEvents="none" style={[centre(ghost), styles.lines, linesStyle]}>
            {[0.5, 0.75, 0.42].map((w, i) => (
              <View key={i} {...KEEP_COLORS} style={[styles.line, asIs({ width: ghost * w, backgroundColor: m.glow })]} />
            ))}
          </Animated.View>
          <Animated.View style={[centre(ghost), ghostStyle]}>
            <Pressable onPress={tap} accessible={false} tabIndex={-1} style={StyleSheet.absoluteFill}>
              <Image source={STREAK_IMAGES[day]} style={styles.fill} resizeMode="contain" accessibilityIgnoresInvertColors />
            </Pressable>
          </Animated.View>
          {!reduce && (
            <View pointerEvents="none" style={{ position: 'absolute', left: width / 2, top: ghost / 2 }}>
              {Array.from({ length: PIECES }).map((_, i) => (
                <Confetto key={i} {...KEEP_COLORS} i={i} t={burst} reach={Math.min(width, 520) * 0.62} color={m.confetti[i % m.confetti.length]} />
              ))}
            </View>
          )}
        </View>

        <View style={styles.words}>
          <FlipNumber day={day} t={flip} size={tiny ? 60 : height < 700 ? 72 : 92} />
          <Text keepColors {...KEEP_COLORS} style={styles.unit}>{day === 1 ? 'day streak' : 'days in a row'}</Text>
          <Animated.View style={wordsStyle}>
            <Text keepColors {...KEEP_COLORS} accessibilityRole="header" style={[styles.title, tiny && { marginTop: 8 }]}>{m.title}</Text>
            <Text keepColors {...KEEP_COLORS} style={styles.body}>{m.body}</Text>
          </Animated.View>
        </View>

        <Animated.View style={[styles.actions, actionsStyle]}>
          {next && !tiny ? (
            <View style={styles.next}>
              <Image source={STREAK_IMAGES[next]} {...KEEP_COLORS} tintColor="#FFFFFF" style={styles.nextGhost} resizeMode="contain" accessibilityElementsHidden aria-hidden />
              <Text keepColors {...KEEP_COLORS} style={styles.nextText}>
                {left === 1 ? '1 more day' : `${left} more days`} to meet the next ghost
              </Text>
            </View>
          ) : null}
          {/* White in light and dark mode alike: this screen is always a night sky */}
          <Pressable
            onPress={close}
            accessibilityRole="button"
            style={({ pressed }) => [styles.go, pressed && styles.goPressed]}
            {...KEEP_COLORS}
          >
            <Text keepColors {...KEEP_COLORS} style={[styles.goText, asIs({ color: m.sky[0] })]}>Continue</Text>
          </Pressable>
          <Pressable
            onPress={() => void share()}
            accessibilityRole="button"
            style={({ pressed }) => [styles.share, pressed && { opacity: 0.6 }]}
          >
            <Text keepColors {...KEEP_COLORS} style={styles.shareText} accessibilityLiveRegion="polite">{copied ? 'Copied! Paste it anywhere' : 'Share my streak'}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/** Design previews on the web: /?celebrate=7 plays day 7. Never in live builds. */
function previewDay(): MilestoneDay | null {
  if (!DESIGN_MODE || Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const n = Number(new URLSearchParams(window.location.search).get('celebrate'));
  return MILESTONE_DAYS.find((d) => d === n) ?? null;
}

/**
 * Sits once at the root of the app. Shows the waiting milestone when `ready` (inside the app,
 * nothing else covering it), after any "posted!" pop-up has been closed.
 */
export function StreakCelebration({ ready }: { ready: boolean }) {
  const pending = useSyncExternalStore(subscribeToCelebration, getPendingCelebration, getPendingCelebration);
  const busy = useSyncExternalStore(subscribeToPopups, anyPopupOpen, anyPopupOpen);
  const [showing, setShowing] = useState<{ day: MilestoneDay; currentDays: number } | null>(() => {
    const day = previewDay();
    return day ? { day, currentDays: day } : null;
  });

  useEffect(() => watchStreakCelebrations(), []);

  useEffect(() => {
    if (!pending || !ready || busy || showing) return;
    // A breath, so it doesn't land on top of the screen still opening. The tour goes first.
    const id = setInterval(() => {
      if (isTourActive()) return;
      clearInterval(id);
      markCelebrationShown();
      setShowing(pending);
    }, 700);
    return () => clearInterval(id);
  }, [pending, ready, busy, showing]);

  const done = useCallback(() => {
    clearCelebration();
    setShowing(null);
  }, []);

  return showing ? <StreakCelebrationView key={showing.day} day={showing.day} currentDays={showing.currentDays} onDone={done} /> : null;
}

const styles = asWritten({
  root: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 40, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  page: { flex: 1, alignItems: 'center', justifyContent: 'space-evenly' },
  ring: { borderWidth: 3 },
  lines: { justifyContent: 'center', alignItems: 'flex-end', gap: 16 },
  line: { height: 7, borderRadius: 4 },
  confetto: { position: 'absolute' },
  words: { alignItems: 'center', paddingHorizontal: 24, width: '100%', maxWidth: 440, zIndex: 2 },
  numberRow: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  number: { fontWeight: '800', letterSpacing: -2, color: '#FFFFFF', textAlign: 'center' },
  unit: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: 'rgba(255, 255, 255, 0.85)', textAlign: 'center' },
  title: { marginTop: 18, fontSize: 27, lineHeight: 34, fontWeight: '800', letterSpacing: -0.5, color: '#FFFFFF', textAlign: 'center' },
  body: { marginTop: 6, fontSize: 16, lineHeight: 23, fontWeight: '500', color: 'rgba(255, 255, 255, 0.88)', textAlign: 'center' },
  actions: { width: '100%', maxWidth: 400, paddingHorizontal: 24, gap: 6, zIndex: 2 },
  next: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 },
  nextGhost: { width: 26, height: 26, opacity: 0.55 },
  nextText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: 'rgba(255, 255, 255, 0.85)' },
  go: {
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(23, 20, 32, 0.28)',
  },
  goPressed: { borderBottomWidth: 0, transform: [{ translateY: 3 }] },
  goText: { fontSize: 17, lineHeight: 24, fontWeight: '800' },
  share: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  shareText: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#FFFFFF' },
});
