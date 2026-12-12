import React, { useRef, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Platform, BackHandler, ViewStyle, StyleProp } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, {
  Easing,
  LayoutAnimationConfig,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

interface EdgeSwipeBackWrapperProps {
  enabled?: boolean;
  /** Called after the page has slid away (swipe) or on Android's back button */
  onSwipeBack?: (bySwipe: boolean) => void;
  /** Draws the earlier page, shown underneath while you swipe */
  renderUnderlay?: () => React.ReactNode;
  /** Layout for the page inside the full-width swipe area (e.g. a centred column) */
  contentStyle?: StyleProp<ViewStyle>;
  /** The screen on show; the page snaps back into place when it changes */
  screenKey?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  edgeWidth?: number; // Left edge trigger zone in pixels (default: 32px)
}

// The no-bounce spring iOS uses for pages
const SETTLE = { stiffness: 1000, damping: 500, mass: 3, overshootClamping: true };

/**
 * iPhone-style swipe back. Drag from the left edge: the page follows your
 * finger on the UI thread, with the earlier page sliding out from underneath.
 * Let go past about a third of the way (or flick) and it goes back; let go
 * earlier and it settles into place.
 */
export const EdgeSwipeBackWrapper: React.FC<EdgeSwipeBackWrapperProps> = ({
  enabled = true,
  onSwipeBack,
  renderUnderlay,
  contentStyle,
  screenKey,
  children,
  style,
  edgeWidth = 32,
}) => {
  const onSwipeBackRef = useRef(onSwipeBack);
  onSwipeBackRef.current = onSwipeBack;

  const dragX = useSharedValue(0);
  const width = useSharedValue(390);
  const leaving = useSharedValue(false);
  // The earlier page is only drawn while a swipe is under way
  const [under, setUnder] = useState(false);

  // A new screen is on show: put the page back where it belongs
  useLayoutEffect(() => {
    cancelAnimation(dragX);
    dragX.value = 0;
    leaving.value = false;
    // Keep the copy underneath for two more frames, so it covers the swap
    // while the real page draws
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setUnder(false));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [screenKey, dragX, leaving]);

  // Android system and hardware back button
  useEffect(() => {
    if (Platform.OS !== 'android' || !enabled || !onSwipeBack) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onSwipeBack(false);
      return true;
    });
    return () => sub.remove();
  }, [enabled, onSwipeBack]);

  const goBack = () => onSwipeBackRef.current?.(true);
  const showUnder = () => setUnder(true);
  const hideUnder = () => setUnder(false);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled && Boolean(onSwipeBack))
        // Only a sideways drag that starts at the left edge
        .hitSlop({ left: 0, width: edgeWidth })
        .activeOffsetX(10)
        .failOffsetY([-14, 14])
        .onStart(() => {
          if (leaving.value) return;
          cancelAnimation(dragX);
          scheduleOnRN(showUnder);
        })
        .onUpdate((e) => {
          if (leaving.value) return;
          dragX.value = Math.max(0, e.translationX);
        })
        .onEnd((e) => {
          if (leaving.value) return;
          const w = width.value;
          const back = e.translationX > w * 0.35 || (e.velocityX > 500 && e.translationX > 20);
          if (back) {
            leaving.value = true;
            const remaining = Math.max(0, w - e.translationX);
            const ms = Math.max(140, Math.min(320, (remaining / Math.max(e.velocityX, 1100)) * 1000));
            dragX.value = withTiming(w, { duration: ms, easing: Easing.out(Easing.cubic) }, (done) => {
              if (done) scheduleOnRN(goBack);
            });
          } else {
            dragX.value = withSpring(0, { ...SETTLE, velocity: e.velocityX }, (done) => {
              if (done) scheduleOnRN(hideUnder);
            });
          }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, Boolean(onSwipeBack), edgeWidth],
  );

  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: dragX.value }] }));
  // The earlier page starts a third of the way to the left and slides into place
  const underStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(dragX.value, [0, width.value], [-width.value * 0.3, 0], 'clamp') }],
  }));
  // A light shade over the earlier page that lifts as the top page leaves
  const shadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragX.value, [0, width.value], [0.1, 0], 'clamp'),
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.container, style]}
        onLayout={(e) => {
          width.value = e.nativeEvent.layout.width;
        }}
      >
        {under && renderUnderlay ? (
          <Reanimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, underStyle]}>
            <View style={[styles.page, contentStyle]}>
              <LayoutAnimationConfig skipEntering>{renderUnderlay()}</LayoutAnimationConfig>
            </View>
            <Reanimated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]} />
          </Reanimated.View>
        ) : null}
        <Reanimated.View style={[styles.page, under && styles.lifted, pageStyle]}>
          <View style={[styles.page, contentStyle]}>{children}</View>
        </Reanimated.View>
      </View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  shade: {
    backgroundColor: '#000000',
  },
  page: {
    flex: 1,
  },
  // Soft shadow down the left edge of the page while it is being swiped
  lifted: {
    shadowColor: '#000000',
    shadowOffset: { width: -6, height: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
  },
});
