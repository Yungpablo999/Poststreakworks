import React, { useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, ViewStyle, Platform, StyleProp, View, useWindowDimensions } from 'react-native';
import Reanimated, { Easing, LayoutAnimationConfig, withSpring, withTiming } from 'react-native-reanimated';

export type ScreenTransitionType = 'tab' | 'modal' | 'push' | 'fade';
/** 'swipe' = the page was already swiped away, so the earlier one just fades up */
export type ScreenDirection = 'forward' | 'back' | 'swipe';

interface ScreenTransitionContainerProps {
  screenKey: string;
  previousScreenKey?: string;
  transitionType?: ScreenTransitionType;
  direction?: ScreenDirection;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

const TAB_INDEX_MAP: Record<string, number> = {
  dashboard: 0,
  home: 0,
  create: 1,
  quests: 2,
  growth: 3,
  schedule: 4,
};

// The spring iOS uses for pushing a page: no bounce, quick start, soft landing
const IOS_SPRING = { stiffness: 1000, damping: 500, mass: 3, overshootClamping: true };
// Same feel on the web, as a curve
const WEB_PUSH = 'cubic-bezier(0.32, 0.72, 0, 1)';
const WEB_TAB = 'cubic-bezier(0.16, 1, 0.3, 1)';

type Motion = { x: number; opacity: number; kind: 'push' | 'tab' | 'fade' };

function motionFor(
  screenKey: string,
  previousScreenKey: string | undefined,
  transitionType: ScreenTransitionType,
  direction: ScreenDirection,
  pushX: number,
): Motion {
  if (direction === 'back') return { x: -pushX, opacity: 1, kind: 'push' };
  if (transitionType === 'tab') {
    const prev = previousScreenKey && previousScreenKey in TAB_INDEX_MAP ? TAB_INDEX_MAP[previousScreenKey] : 0;
    const curr = screenKey in TAB_INDEX_MAP ? TAB_INDEX_MAP[screenKey] : 0;
    return { x: curr > prev ? 40 : curr < prev ? -40 : 0, opacity: 0.9, kind: 'tab' };
  }
  if (transitionType === 'push') return { x: pushX, opacity: 1, kind: 'push' };
  return { x: 0, opacity: 0.6, kind: 'fade' };
}

/**
 * Plays the screen-change animation. On phones it runs on the UI thread
 * (Reanimated) and starts from the very first frame, so nothing jumps.
 */
export const ScreenTransitionContainer: React.FC<ScreenTransitionContainerProps> = ({
  screenKey,
  previousScreenKey,
  transitionType = 'tab',
  direction = 'forward',
  children,
  style,
}) => {
  const { width } = useWindowDimensions();
  // How far a pushed page travels: about a third of a phone screen, like iOS
  const pushX = Math.round(Math.min(width, 520) * 0.3);

  // The first screen of a fresh start just appears
  const firstKey = useRef(screenKey);
  const moved = useRef(false);
  if (screenKey !== firstKey.current) moved.current = true;
  // After a swipe the earlier page was already on show underneath, so it
  // just stays put (an entering animation would hide it for a frame)
  const motion = moved.current && direction !== 'swipe'
    ? motionFor(screenKey, previousScreenKey, transitionType, direction, pushX)
    : null;

  if (Platform.OS === 'web') {
    return (
      <WebTransition key={screenKey} motion={motion} style={style}>
        <LayoutAnimationConfig skipEntering={Boolean(motion)}>{children}</LayoutAnimationConfig>
      </WebTransition>
    );
  }

  // Runs on the UI thread once, when the new screen mounts
  const x = motion?.x ?? 0;
  const opacity = motion?.opacity ?? 1;
  const kind = motion?.kind ?? 'fade';
  const entering = motion
    ? () => {
        'worklet';
        return {
          initialValues: { opacity, transform: [{ translateX: x }] },
          animations: {
            opacity: withTiming(1, { duration: kind === 'fade' ? 220 : 260 }),
            transform: [
              {
                translateX:
                  kind === 'push'
                    ? withSpring(0, IOS_SPRING)
                    : withTiming(0, { duration: 280, easing: Easing.bezier(0.16, 1, 0.3, 1) }),
              },
            ],
          },
        };
      }
    : undefined;

  return (
    <Reanimated.View key={screenKey} entering={entering} style={[styles.container, style]}>
      {/* The page moves as one piece: cards don't play their own fade-up on top of the slide */}
      <LayoutAnimationConfig skipEntering={Boolean(motion)}>{children}</LayoutAnimationConfig>
    </Reanimated.View>
  );
};

/** Web: a CSS transition on the GPU, in its start position before the first paint */
function WebTransition({
  motion,
  style,
  children,
}: {
  motion: Motion | null;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const [css, setCss] = useState({
    transform: motion ? `translate3d(${motion.x}px, 0, 0)` : 'translate3d(0, 0, 0)',
    opacity: motion ? motion.opacity : 1,
    transition: 'none',
  });

  useLayoutEffect(() => {
    if (!motion) return;
    const ms = motion.kind === 'push' ? 420 : motion.kind === 'fade' ? 220 : 280;
    const curve = motion.kind === 'push' ? WEB_PUSH : WEB_TAB;
    const raf = requestAnimationFrame(() => {
      setCss({
        transform: 'translate3d(0, 0, 0)',
        opacity: 1,
        transition: `transform ${ms}ms ${curve}, opacity ${Math.min(ms, 260)}ms ${WEB_TAB}`,
      });
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      style={[
        styles.container,
        { opacity: css.opacity, ...({ transform: css.transform, transition: css.transition, willChange: 'transform, opacity' } as any) },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FAF8F5',
  },
});
