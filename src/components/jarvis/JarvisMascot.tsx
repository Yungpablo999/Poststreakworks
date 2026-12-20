import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Bloub, type BloubExpression, type BloubState } from '../Bloub';
import { SHAPE_BY_ID } from '../../bloub/skins';
import { unionOfCirclesProfile } from '../../bloub/shape';

// Jarvis, drawn as a soft blob with eyes (Bloub, github.com/jeremy-prt/bloub,
// MIT). Two layers of life:
//  - the Bloub engine (react-native-svg) breathes, blinks, glances around and
//    morphs its eyes between moods;
//  - this file adds the body language with Reanimated: an idle bob, a faster
//    "busy" bounce and a glowing halo while Jarvis works, and a hop when it's
//    done.
// With Reduce Motion on, everything stands still and only the face changes.

export type JarvisMood = 'idle' | 'thinking' | 'working' | 'happy' | 'sleepy';
/**
 * 'square' (the rounded square) is Jarvis's main look, used everywhere by default.
 * 'blob' (the cloudy pebble) is the logo look: the PostStreak logo badge and the big
 * mascot on the Home welcome card. The others are there for later.
 */
export type JarvisShape = 'square' | 'blob' | 'round' | 'droplet' | 'bean';

export const JARVIS_MOODS: JarvisMood[] = ['idle', 'thinking', 'working', 'happy', 'sleepy'];
export const JARVIS_SHAPES: JarvisShape[] = ['square', 'blob', 'round', 'droplet', 'bean'];
export const DEFAULT_JARVIS_SHAPE: JarvisShape = 'square';
/** The cloudy blob used for the logo and the Home welcome card */
export const LOGO_JARVIS_SHAPE: JarvisShape = 'blob';

/** Below this, the mascot is an icon: no halo, tighter crop */
export const BIG_MASCOT = 48;

/** A bean: two overlapping lobes, so one side curves in a little */
const BEAN = normalize(
  unionOfCirclesProfile([
    { x: -0.34, y: 0.1, r: 0.66 },
    { x: 0.36, y: -0.08, r: 0.6 },
  ]),
  1.06,
);

function normalize(radii: number[], max: number): number[] {
  const peak = Math.max(...radii);
  return peak > 0 ? radii.map((r) => (r * max) / peak) : radii;
}

export function shapeRadii(shape: JarvisShape): number[] {
  if (shape === 'bean') return BEAN;
  const id = shape === 'square' ? 'squircle' : shape === 'round' ? 'cercle' : shape === 'droplet' ? 'goutte' : 'galet';
  return SHAPE_BY_ID.get(id)!.radii;
}

/**
 * What the face does for each mood. Every mood keeps the body and its eyes: the engine's
 * own "thinking" and "sleep" states shrink Jarvis into dots, and "orbit" drops the shape,
 * so they aren't used here.
 */
export function moodFace(mood: JarvisMood): { state: BloubState; expression: BloubExpression } {
  switch (mood) {
    case 'thinking':
      return { state: 'idle', expression: 'curieux' };
    case 'working':
      return { state: 'wide', expression: 'excite' };
    case 'happy':
      return { state: 'idle', expression: 'heureux' };
    case 'sleepy':
      return { state: 'idle', expression: 'blase' };
    default:
      return { state: 'idle', expression: 'attentif' };
  }
}

/** How the body moves: bob height (share of size) and one bob's duration */
export function moodMotion(mood: JarvisMood): { lift: number; period: number; halo: boolean } {
  switch (mood) {
    case 'working':
      return { lift: 0.06, period: 520, halo: true };
    case 'thinking':
      return { lift: 0.04, period: 900, halo: true };
    case 'sleepy':
      return { lift: 0.015, period: 2600, halo: false };
    default:
      return { lift: 0.03, period: 1700, halo: false };
  }
}

/** The system's Reduce Motion setting (iOS, Android and web), kept up to date */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((on) => live && setReduce(!!on))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (on: boolean) => setReduce(!!on));
    return () => {
      live = false;
      sub?.remove?.();
    };
  }, []);
  return reduce;
}

const sine = Easing.inOut(Easing.sin);

export function JarvisMascot({
  size = 48,
  mood = 'idle',
  shape = DEFAULT_JARVIS_SHAPE,
  animated = true,
  halo,
  testID,
}: {
  size?: number;
  mood?: JarvisMood;
  shape?: JarvisShape;
  /** false: one still frame (lists of many avatars) */
  animated?: boolean;
  /** The soft purple glow behind it. Default: on for big mascots */
  halo?: boolean;
  testID?: string;
}) {
  const reduce = useReduceMotion();
  const live = animated && !reduce;
  const big = size >= BIG_MASCOT;
  const showHalo = halo ?? big;
  const face = moodFace(mood);
  const motion = moodMotion(mood);

  const bob = useSharedValue(0);
  const hop = useSharedValue(0);
  const glow = useSharedValue(0);

  // Idle bob / busy bounce
  useEffect(() => {
    cancelAnimation(bob);
    if (!live) {
      bob.value = 0;
      return;
    }
    bob.value = withRepeat(withTiming(1, { duration: motion.period, easing: sine }), -1, true);
    return () => cancelAnimation(bob);
  }, [live, motion.period, bob]);

  // The halo breathes while Jarvis is busy, rests faintly otherwise
  useEffect(() => {
    cancelAnimation(glow);
    if (!live || !motion.halo) {
      glow.value = withTiming(motion.halo ? 1 : 0, { duration: live ? 300 : 0 });
      return;
    }
    glow.value = withRepeat(withTiming(1, { duration: motion.period * 1.6, easing: sine }), -1, true);
    return () => cancelAnimation(glow);
  }, [live, motion.halo, motion.period, glow]);

  // Done: a little hop
  const prev = useRef(mood);
  useEffect(() => {
    if (mood === 'happy' && prev.current !== 'happy' && live) {
      hop.value = withSequence(
        withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 260, easing: Easing.bounce }),
      );
    }
    prev.current = mood;
  }, [mood, live, hop]);

  const lift = motion.lift * size;
  const body = useAnimatedStyle(() => ({
    transform: [
      { translateY: -lift * bob.value - size * 0.14 * hop.value },
      // breathe a touch wider at the bottom of the bob, taller at the top
      { scaleX: 1 + 0.025 * (1 - bob.value) - 0.04 * hop.value },
      { scaleY: 1 - 0.02 * (1 - bob.value) + 0.06 * hop.value },
    ],
  }));
  const ring = useAnimatedStyle(() => ({
    opacity: 0.35 + 0.45 * glow.value,
    transform: [{ scale: 0.86 + 0.14 * glow.value }],
  }));

  return (
    <View
      testID={testID}
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {showHalo ? (
        <Animated.View
          testID={testID ? `${testID}-halo` : undefined}
          pointerEvents="none"
          style={[styles.halo, { width: size, height: size, borderRadius: size / 2 }, ring]}
        />
      ) : null}
      <Animated.View style={body}>
        <Bloub
          size={size}
          radii={shapeRadii(shape)}
          state={face.state}
          expression={face.expression}
          framed={big ? 132 : 'tight'}
          animated={live}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    shadowColor: '#8B5CF6',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
});
