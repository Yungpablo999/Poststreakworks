import React, { useContext, useMemo } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { BleedContext } from './glass/GlassBackdrop';

type Props = ViewProps & { edges?: readonly Edge[] };

/**
 * Drop-in for react-native-safe-area-context's SafeAreaView. That one applies
 * its spacing natively a frame after a page appears, so a newly opened page
 * jumps down into place mid-slide. This one reads the phone's insets up front
 * (the app's SafeAreaProvider gets them at launch), so the page is in the
 * right place from its first frame. Insets add to the style's own padding,
 * like the original.
 *
 * It also tells the page's backdrop how much spacing it added, so the glow
 * can reach under the camera strip and home bar instead of stopping short.
 */
export function SafeAreaView({ edges, style, children, ...rest }: Props) {
  const insets = useSafeAreaInsets();
  const parent = useContext(BleedContext);
  // Sides always count: they're zero on regular iPhones, but the iPhone Duo's
  // outer screen has its camera strip down the side, and pages that only
  // asked for the top spacing would otherwise run underneath it
  const on = (edge: Edge) => (edge === 'left' || edge === 'right' || !edges ? true : edges.includes(edge));
  const s = (StyleSheet.flatten(style) ?? {}) as Record<string, any>;
  const pad = (side: string, axis: string) => {
    const v = s[side] ?? s[axis] ?? s.padding ?? 0;
    return typeof v === 'number' ? v : 0;
  };

  const top = on('top') ? insets.top : 0;
  const bottom = on('bottom') ? insets.bottom : 0;
  const left = on('left') ? insets.left : 0;
  const right = on('right') ? insets.right : 0;

  const bleed = useMemo(
    () => ({
      top: parent.top + top,
      bottom: parent.bottom + bottom,
      left: parent.left + left,
      right: parent.right + right,
      gap: parent.gap,
    }),
    [parent, top, bottom, left, right],
  );

  return (
    <View
      {...rest}
      style={[
        style,
        {
          paddingTop: on('top') ? pad('paddingTop', 'paddingVertical') + top : s.paddingTop,
          paddingBottom: on('bottom') ? pad('paddingBottom', 'paddingVertical') + bottom : s.paddingBottom,
          paddingLeft: on('left') ? pad('paddingLeft', 'paddingHorizontal') + left : s.paddingLeft,
          paddingRight: on('right') ? pad('paddingRight', 'paddingHorizontal') + right : s.paddingRight,
        },
      ]}
    >
      <BleedContext.Provider value={bleed}>{children}</BleedContext.Provider>
    </View>
  );
}
