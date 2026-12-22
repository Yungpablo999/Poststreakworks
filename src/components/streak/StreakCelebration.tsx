import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BackHandler, Image, Platform, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../ui/AppText';
import { DESIGN_MODE } from '../../config/designMode';
import { asIs } from '../../theme/appearance';
import { isTourActive } from '../../tour/tour';
import { MILESTONES, MILESTONE_DAYS, nextMilestone, previousMilestone, shareText, type MilestoneDay } from '../../streak/milestones';
import { feel, playPulses } from '../../streak/feel';
import { BURST, CHARGE, ENTRY, HOP, beatsFor, pulsesFor } from '../../streak/timeline';
import { anyPopupOpen, subscribeToPopups } from '../../streak/popups';
import {
  clearCelebration,
  getPendingCelebration,
  markCelebrationShown,
  subscribeToCelebration,
  watchStreakCelebrations,
} from '../../streak/celebration';

// The full-screen moment when a creator's streak reaches a big day. Their last ghost hops in,
// charges up (it shakes, glows white and pulls light in), then bursts into the new one. The number
// rolls over and lands, and the words and buttons rise in. Big days have their own entrance: weights
// and throne slam down, the rocket launches, the galaxy spins in. After that the ghost breathes and
// hops until they carry on.
//
// Every beat, and the vibration that goes with it, is in src/streak/timeline.ts. One clock drives
// the whole picture. A tap skips ahead: first to the burst, then to the end. Reduce Motion shows
// the finished picture straight away.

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

// The same shapes as pure light. Ready-made, because recolouring a picture while it moves stutters.
const LIGHT_IMAGES: Record<MilestoneDay, number> = {
  1: require('../../../assets/streak/light-1.webp'),
  3: require('../../../assets/streak/light-3.webp'),
  7: require('../../../assets/streak/light-7.webp'),
  14: require('../../../assets/streak/light-14.webp'),
  30: require('../../../assets/streak/light-30.webp'),
  50: require('../../../assets/streak/light-50.webp'),
  100: require('../../../assets/streak/light-100.webp'),
  200: require('../../../assets/streak/light-200.webp'),
  365: require('../../../assets/streak/light-365.webp'),
};

// Dark mode and the Studio look repaint colours (theme/appearance.ts). This screen is a night sky in
// every look, so its elements are marked and its styles stay out of StyleSheet.create.
const KEEP_COLORS = { 'data-keep-colors': true } as object;

const asWritten = <T extends StyleSheet.NamedStyles<T>>(styles: T & StyleSheet.NamedStyles<any>): T => {
  Object.values(styles).forEach((s) => asIs(s as object));
  return styles;
};

const out = Easing.out(Easing.cubic);
const PIECES = 44;
const MOTES = 16;
const STARS = 26;
const TAU = Math.PI * 2;

/** How far t is from a to b, 0 to 1 */
function seg(t: number, a: number, b: number) {
  'worklet';
  return Math.min(1, Math.max(0, (t - a) / (b - a)));
}
const easeOut = (x: number) => {
  'worklet';
  return 1 - Math.pow(1 - x, 3);
};
/** 0 to 1 past the mark and back, like something with weight. `ms` since it was let go. */
function settle(ms: number, damping = 5.5, speed = 15) {
  'worklet';
  if (ms <= 0) return 0;
  return 1 - Math.exp((-damping * ms) / 1000) * Math.cos((speed * ms) / 1000);
}
/** 1 fading to 0 while it swings: the wobble after a knock */
function wobble(ms: number, damping = 7, speed = 20) {
  'worklet';
  if (ms <= 0) return 0;
  return Math.exp((-damping * ms) / 1000) * Math.cos((speed * ms) / 1000);
}

// ─── Pieces ─────────────────────────────────────────────────────────────────
function Confetto({ i, clock, from, reach, color }: { i: number; clock: SharedValue<number>; from: number; reach: number; color: string }) {
  // Spread evenly round a circle, with a fixed wobble so it doesn't look like a wheel
  const angle = (i / PIECES) * TAU + ((i * 37) % 10) / 14;
  const dist = reach * (0.55 + ((i * 53) % 100) / 130);
  const spin = (i % 2 ? 1 : -1) * (300 + (i % 5) * 110);
  const style = useAnimatedStyle(() => {
    const t = seg(clock.value, from, from + 2800);
    const out4 = 1 - Math.pow(1 - t, 5); // fast out of the burst, then it hangs and falls
    return {
      opacity: interpolate(t, [0, 0.02, 0.65, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: Math.cos(angle) * dist * out4 + Math.sin(t * 9 + i) * 10 * t },
        { translateY: Math.sin(angle) * dist * out4 + reach * 1.5 * t * t },
        { rotate: `${spin * t}deg` },
        { rotateX: `${spin * 1.7 * t}deg` },
      ],
    };
  });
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

/** A speck of light pulled into the ghost while it charges */
function Mote({ i, clock, reach, color }: { i: number; clock: SharedValue<number>; reach: number; color: string }) {
  const angle = i * 2.4;
  const from = CHARGE + (i / MOTES) * (BURST - CHARGE - 380);
  const size = 5 + (i % 3) * 3;
  const style = useAnimatedStyle(() => {
    const t = seg(clock.value, from, from + 420);
    const d = reach * (1 - t * t);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : Math.min(1, t * 3),
      transform: [{ translateX: Math.cos(angle + t) * d }, { translateY: Math.sin(angle + t) * d }, { scale: 1.2 - 0.7 * t }],
    };
  });
  return (
    <Animated.View style={[styles.confetto, style]}>
      <View {...KEEP_COLORS} style={asIs({ width: size, height: size, borderRadius: size, backgroundColor: color })} />
    </Animated.View>
  );
}

/** Stars that twinkle, and rush outwards with the burst */
function Star({ i, clock, idle, width, height }: { i: number; clock: SharedValue<number>; idle: SharedValue<number>; width: number; height: number }) {
  const x = ((i * 61) % 100) / 100 - 0.5;
  const y = ((i * 37 + 13) % 100) / 100 - 0.42;
  const size = 2 + (i % 3);
  const style = useAnimatedStyle(() => {
    const push = 1 + 0.25 * easeOut(seg(clock.value, BURST, BURST + 900));
    return {
      opacity: seg(clock.value, 0, 400) * (0.35 + 0.3 * Math.sin(idle.value * TAU * (1 + (i % 3)) + i)),
      transform: [{ translateX: x * width * push }, { translateY: y * height * push }],
    };
  });
  return (
    <Animated.View style={[styles.star, { left: width / 2, top: height * 0.42 }, style]}>
      <View {...KEEP_COLORS} style={asIs({ width: size, height: size, borderRadius: size, backgroundColor: '#FFFFFF' })} />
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

/** The day number: yesterday's rolls up and out, today's rolls in and lands with a thump */
function FlipNumber({ day, clock, roll, land, size }: { day: number; clock: SharedValue<number>; roll: number; land: number; size: number }) {
  const h = Math.round(size * 1.2);
  const before = useAnimatedStyle(() => {
    const t = seg(clock.value, roll, land);
    return { opacity: 1 - t * 1.6, transform: [{ translateY: -h * 0.75 * t * t }] };
  });
  const after = useAnimatedStyle(() => {
    const t = seg(clock.value, roll + 60, land);
    return { opacity: Math.min(1, t * 2), transform: [{ translateY: h * 0.75 * (1 - easeOut(t)) }] };
  });
  const thump = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.24 * wobble(clock.value - land, 8, 17) * seg(clock.value, land, land + 1) }] }));
  const number = [styles.number, { fontSize: size, lineHeight: h }];
  return (
    <Animated.View style={[{ height: h, alignSelf: 'stretch' }, thump]}>
     <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[styles.numberRow, before]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <Text keepColors {...KEEP_COLORS} style={number}>{day - 1}</Text>
      </Animated.View>
      <Animated.View style={[styles.numberRow, after]}>
        <Text keepColors {...KEEP_COLORS} style={number}>{day}</Text>
      </Animated.View>
     </View>
    </Animated.View>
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

  const entry = ENTRY[day];
  const beats = beatsFor(entry);
  const { impact, ready, end } = beats;
  const before = previousMilestone(day);

  const clock = useSharedValue(reduce ? end : 0);
  const idle = useSharedValue(0); // loops 0 to 1 for as long as the screen is up
  const turn = useSharedValue(0);
  const poke = useSharedValue(2000); // ms since the ghost was last tapped
  const leave = useSharedValue(1);

  const [loaded, setLoaded] = useState(false);
  const [settled, setSettled] = useState(reduce);
  const started = useRef(0);
  const stop = useRef<() => void>(() => {});

  /** Runs the clock from a point in the timeline to its end */
  const play = useCallback(
    (from: number) => {
      stop.current();
      started.current = Date.now() - from;
      clock.value = from;
      clock.value = withTiming(end, { duration: end - from, easing: Easing.linear });
      const quiet = playPulses(pulsesFor(entry), from);
      const id = setTimeout(() => setSettled(true), Math.max(0, ready - from));
      stop.current = () => {
        quiet();
        clearTimeout(id);
      };
    },
    [clock, end, entry, ready],
  );

  // Start once the picture is in (or shortly after, if it is slow), so nothing plays to an empty stage
  useEffect(() => {
    const id = setTimeout(() => setLoaded(true), 600);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    if (reduce) return feel('success');
    idle.value = withRepeat(withTiming(1, { duration: 4200, easing: Easing.linear }), -1, false);
    turn.value = withRepeat(withTiming(1, { duration: 40000, easing: Easing.linear }), -1, false);
    play(0);
    return () => stop.current();
    // Plays once for this milestone
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const skip = () => {
    if (Date.now() - started.current < BURST - 40) play(BURST - 40);
    else {
      play(ready);
      feel('light');
    }
  };

  const close = useCallback(() => {
    stop.current();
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
    feel('medium');
    if (reduce) return;
    poke.value = 0;
    poke.value = withTiming(1400, { duration: 1400, easing: Easing.linear });
  };

  const rootStyle = useAnimatedStyle(() => ({ opacity: seg(clock.value, 0, 260) * leave.value }));

  // The whole screen jolts on the hit
  const shakeStyle = useAnimatedStyle(() => {
    const ms = clock.value - impact;
    const power = (entry === 'slam' ? 13 : 7) * (ms > 0 ? Math.exp(-ms / 130) : 0);
    return { transform: [{ translateX: power * Math.sin(ms / 13) }, { translateY: power * Math.cos(ms / 17) }] };
  });

  // The last ghost: hops in, crouches, shakes harder and harder, turns to light
  const beforeStyle = useAnimatedStyle(() => {
    const t = clock.value;
    const charge = seg(t, CHARGE, BURST);
    const shake = 9 * charge * charge * Math.sin(t / 11);
    const s = 0.56 * settle(t - HOP, 7, 15) * (1 - 0.2 * charge) + 0.05 * charge * Math.sin(t / 38);
    return {
      opacity: t >= BURST + 40 ? 0 : t < HOP ? 0.01 : 1,
      transform: [
        { translateX: shake },
        { translateY: ghost * 0.5 * (1 - easeOut(seg(t, HOP, HOP + 260))) + ghost * 0.06 * charge },
        { rotate: `${shake * 0.5}deg` },
        { scaleX: s * (1 + 0.1 * charge) },
        { scaleY: s * (1 - 0.1 * charge) },
      ],
    };
  });
  const beforeLight = useAnimatedStyle(() => ({ opacity: before ? 0.01 + 0.99 * Math.pow(seg(clock.value, CHARGE, BURST - 80), 1.6) : 0.92 }));

  const ghostStyle = useAnimatedStyle(() => {
    const t = clock.value;
    const since = t - BURST;
    let x = 0;
    let y = 0;
    let turnBy = 0;
    let s = 0.4 + 0.6 * settle(since);
    if (entry === 'slam') {
      const fall = seg(t, BURST, impact);
      s = 1.12 - 0.12 * fall;
      y = -height * 0.75 * (1 - fall * fall);
      turnBy = -10 * (1 - fall);
    } else if (entry === 'launch') {
      const up = settle(since, 4.6, 10);
      s = 0.55 + 0.45 * easeOut(seg(t, BURST, BURST + 420));
      x = -width * 0.5 * (1 - easeOut(seg(t, BURST, BURST + 520)));
      y = height * 0.6 * (1 - up);
      turnBy = 16 * (1 - up);
    } else if (entry === 'spin') {
      turnBy = -400 * (1 - easeOut(seg(t, BURST, BURST + 780)));
    }
    // Squash on the hit, on a tap, and on the little hop it does while it waits
    const awake = seg(t, ready, ready + 500);
    const p = idle.value;
    const hop = seg(p, 0.7, 0.84);
    const air = Math.sin(hop * Math.PI) * awake;
    const crouch = (Math.sin(seg(p, 0.62, 0.7) * Math.PI) + Math.sin(seg(p, 0.84, 0.94) * Math.PI)) * awake;
    const hit = t > impact ? (entry === 'slam' ? 0.26 : 0.12) * wobble(t - impact, 6.5, 19) : 0;
    const poked = poke.value < 1400 ? 0.2 * wobble(poke.value + 1, 5, 20) : 0;
    const squash = hit + poked + 0.07 * crouch - 0.05 * air - 0.016 * awake * Math.sin(p * TAU * 2);
    return {
      opacity: since > 0 ? 1 : 0.01, // drawn early, so it is ready the moment it is needed
      transform: [
        { translateX: x },
        // Squash from the feet, not the middle
        { translateY: y + ghost * 0.42 * squash - ghost * 0.09 * air - 4 * awake * Math.sin(p * TAU) },
        { rotate: `${turnBy + 2 * awake * Math.sin(p * TAU) + poked * 30 * Math.sin(poke.value / 60)}deg` },
        { scaleX: s * (1 + squash * 0.8) },
        { scaleY: s * (1 - squash) },
      ],
    };
  });
  // It arrives as pure light and cools into its colours
  const ghostLight = useAnimatedStyle(() => ({ opacity: 1 - seg(clock.value, BURST + 90, BURST + 420) }));

  const flashStyle = useAnimatedStyle(() => ({ opacity: interpolate(clock.value, [BURST - 90, BURST, BURST + 380], [0, 0.85, 0], 'clamp') }));
  const lightStyle = useAnimatedStyle(() => {
    const t = clock.value;
    const charge = seg(t, CHARGE, BURST);
    const open = settle(t - BURST, 5, 12);
    return {
      opacity: Math.min(1, 0.75 * charge + seg(t, BURST, BURST + 120)) * (0.88 + 0.12 * Math.sin(idle.value * TAU * 2)),
      transform: [{ scale: t < BURST ? 0.75 - 0.3 * charge : 0.45 + 0.55 * open }],
    };
  });
  const raysStyle = useAnimatedStyle(() => {
    const open = easeOut(seg(clock.value, BURST, BURST + 700));
    return { opacity: 0.7 * open, transform: [{ scale: 0.3 + 0.7 * open }, { rotate: `${turn.value * 360 + 50 * open}deg` }] };
  });
  const ringStyle = useAnimatedStyle(() => {
    const t = seg(clock.value, impact, impact + 700);
    return { opacity: t > 0 ? 0.8 * (1 - t) : 0, transform: [{ scale: 0.3 + 2.1 * easeOut(t) }] };
  });
  const ring2Style = useAnimatedStyle(() => {
    const t = seg(clock.value, impact + 130, impact + 950);
    return { opacity: t > 0 ? 0.5 * (1 - t) : 0, transform: [{ scale: 0.3 + 1.6 * easeOut(t) }] };
  });
  const countStyle = useAnimatedStyle(() => ({ opacity: seg(clock.value, HOP, HOP + 300) }));
  const wordsStyle = useAnimatedStyle(() => {
    const ms = clock.value - beats.words;
    return { opacity: seg(ms, 0, 200), transform: [{ translateY: 26 * (1 - settle(ms, 8, 13)) }] };
  });
  const actionsStyle = useAnimatedStyle(() => {
    const ms = clock.value - beats.actions;
    return { opacity: seg(ms, 0, 220), transform: [{ translateY: 34 * (1 - settle(ms, 8, 12)) }] };
  });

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
      {!reduce && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: STARS }).map((_, i) => (
            <Star key={i} i={i} clock={clock} idle={idle} width={width} height={height} />
          ))}
        </View>
      )}
      <Animated.View style={[styles.page, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }, shakeStyle]}>
        <View style={{ width, height: ghost, zIndex: 1 }}>
          <Animated.View pointerEvents="none" style={[centre(ghost * 2.4), raysStyle]}>
            <Rays {...KEEP_COLORS} size={ghost * 2.4} color={m.glow} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[centre(ghost * 1.7), lightStyle]}>
            <Glow {...KEEP_COLORS} size={ghost * 1.7} color={m.glow} />
          </Animated.View>
          {[ringStyle, ring2Style].map((ring, i) => (
            <Animated.View key={i} pointerEvents="none" style={[centre(ghost), ring]}>
              <View {...KEEP_COLORS} style={[styles.ring, asIs({ borderRadius: ghost / 2, borderColor: m.glow })]} />
            </Animated.View>
          ))}
          {!reduce && (
            <>
              <View pointerEvents="none" style={{ position: 'absolute', left: width / 2, top: ghost / 2 }}>
                {Array.from({ length: MOTES }).map((_, i) => (
                  <Mote key={i} {...KEEP_COLORS} i={i} clock={clock} reach={ghost * 0.85} color={i % 3 ? '#FFFFFF' : m.glow} />
                ))}
              </View>
              {/* Day one has no ghost before it: a little shape made of light */}
              <Animated.View pointerEvents="none" style={[centre(ghost), beforeStyle]}>
                <Image source={STREAK_IMAGES[before ?? day]} style={[StyleSheet.absoluteFill, styles.fill, !before && { opacity: 0 }]} resizeMode="contain" />
                <Animated.View style={[StyleSheet.absoluteFill, beforeLight]}>
                  <Image source={LIGHT_IMAGES[before ?? day]} style={styles.fill} resizeMode="contain" />
                </Animated.View>
              </Animated.View>
            </>
          )}
          {/* Behind the ghost, so it never covers the face */}
          {!reduce && (
            <View pointerEvents="none" style={{ position: 'absolute', left: width / 2, top: ghost / 2 }}>
              {Array.from({ length: PIECES }).map((_, i) => (
                <Confetto key={i} {...KEEP_COLORS} i={i} clock={clock} from={impact} reach={Math.min(width, 520) * 0.62} color={m.confetti[i % m.confetti.length]} />
              ))}
            </View>
          )}
          <Animated.View style={[centre(ghost), ghostStyle]}>
            <Pressable onPress={tap} accessible={false} tabIndex={-1} style={StyleSheet.absoluteFill}>
              <Image source={STREAK_IMAGES[day]} onLoad={() => setLoaded(true)} style={styles.fill} resizeMode="contain" accessibilityIgnoresInvertColors />
            </Pressable>
            {!reduce && (
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ghostLight]}>
                <Image source={LIGHT_IMAGES[day]} style={styles.fill} resizeMode="contain" />
              </Animated.View>
            )}
          </Animated.View>
        </View>

        <Animated.View style={[styles.words, countStyle]}>
          <FlipNumber day={day} clock={clock} roll={beats.roll} land={beats.land} size={tiny ? 60 : height < 700 ? 72 : 92} />
          <Text keepColors {...KEEP_COLORS} style={styles.unit}>{day === 1 ? 'day streak' : 'days in a row'}</Text>
          <Animated.View style={wordsStyle}>
            <Text keepColors {...KEEP_COLORS} accessibilityRole="header" style={[styles.title, tiny && { marginTop: 8 }]}>{m.title}</Text>
            <Text keepColors {...KEEP_COLORS} style={styles.body}>{m.body}</Text>
          </Animated.View>
        </Animated.View>

        <Animated.View style={[styles.actions, actionsStyle]}>
          {next && !tiny ? (
            <View style={styles.next}>
              <Image source={LIGHT_IMAGES[next]} style={styles.nextGhost} resizeMode="contain" accessibilityElementsHidden aria-hidden />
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
      </Animated.View>
      {!reduce && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, flashStyle]}>
          <View {...KEEP_COLORS} style={styles.flash} />
        </Animated.View>
      )}
      {/* Until the buttons are in, a tap anywhere skips ahead */}
      {!settled && <Pressable testID="streak-skip" accessible={false} tabIndex={-1} onPress={skip} style={StyleSheet.absoluteFill} />}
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
  ring: { width: '100%', height: '100%', borderWidth: 4 },
  flash: { flex: 1, backgroundColor: '#FFFFFF' },
  star: { position: 'absolute' },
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
