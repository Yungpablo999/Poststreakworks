import React, { createContext, useContext, useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import { ds } from '../../theme/colors';
import { getLook } from '../../theme/appearance';

// The app's glass "light source": the cream background with a few large, very
// soft brand-purple glows that drift slowly. Frosted glass surfaces placed on top
// blur these glows, which is what makes them read as glass.
// Motion is skipped when the device has Reduce Motion turned on.
// The Studio look (Settings → Appearance) has a plain page instead: no glows.

type Glow = { color: string; opacity: number; size: number; x: number; y: number; drift: number; duration: number };

const GLOWS: Glow[] = [
  { color: ds.purple, opacity: 0.22, size: 1.1, x: -0.25, y: -0.1, drift: 28, duration: 9000 },
  { color: '#A78BFA', opacity: 0.26, size: 0.9, x: 0.55, y: 0.25, drift: 34, duration: 11000 },
  { color: '#C4B5FD', opacity: 0.3, size: 1.0, x: -0.1, y: 0.7, drift: 24, duration: 13000 },
];

function DriftingGlow({ glow, index, width, height }: { glow: Glow; index: number; width: number; height: number }) {
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(0);
  const size = width * glow.size;

  useEffect(() => {
    if (reduceMotion) return;
    t.value = withRepeat(withTiming(1, { duration: glow.duration, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduceMotion, glow.duration, t]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: (t.value - 0.5) * glow.drift * (index % 2 === 0 ? 1 : -1) },
      { translateY: (t.value - 0.5) * glow.drift },
      { scale: 1 + t.value * 0.06 },
    ],
  }));

  const id = `glassGlow${index}`;
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: glow.x * width, top: glow.y * height, width: size, height: size }, style]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={glow.color} stopOpacity={glow.opacity} />
            <Stop offset="60%" stopColor={glow.color} stopOpacity={glow.opacity * 0.35} />
            <Stop offset="100%" stopColor={glow.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/**
 * How far a page's backdrop should reach past its own box to meet the screen
 * edges: the safe-area spacing around it (camera strip, home bar) and, on big
 * screens, the space either side of the centred page column. `gap` is that
 * side space alone, which the tab bar uses to sit beside the page.
 */
export type Bleed = { top: number; right: number; bottom: number; left: number; gap: number };
export const BleedContext = createContext<Bleed>({ top: 0, right: 0, bottom: 0, left: 0, gap: 0 });

export function GlassBackdrop() {
  const { width, height } = useWindowDimensions();
  const b = useContext(BleedContext);
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.base, { top: -b.top, right: -b.right, bottom: -b.bottom, left: -b.left }]}
      pointerEvents="none"
    >
      {getLook() === 'studio'
        ? null
        : GLOWS.map((glow, i) => <DriftingGlow key={i} glow={glow} index={i} width={width} height={height} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: ds.bg,
    overflow: 'hidden',
  },
});
