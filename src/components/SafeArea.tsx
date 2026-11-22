import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

type Props = ViewProps & { edges?: readonly Edge[] };

/**
 * Drop-in for react-native-safe-area-context's SafeAreaView. That one applies
 * its spacing natively a frame after a page appears, so a newly opened page
 * jumps down into place mid-slide. This one reads the phone's insets up front
 * (the app's SafeAreaProvider gets them at launch), so the page is in the
 * right place from its first frame. Insets add to the style's own padding,
 * like the original.
 */
export function SafeAreaView({ edges, style, ...rest }: Props) {
  const insets = useSafeAreaInsets();
  const on = (edge: Edge) => (edges ? edges.includes(edge) : true);
  const s = (StyleSheet.flatten(style) ?? {}) as Record<string, any>;
  const pad = (side: string, axis: string) => {
    const v = s[side] ?? s[axis] ?? s.padding ?? 0;
    return typeof v === 'number' ? v : 0;
  };

  return (
    <View
      {...rest}
      style={[
        style,
        {
          paddingTop: on('top') ? pad('paddingTop', 'paddingVertical') + insets.top : s.paddingTop,
          paddingBottom: on('bottom') ? pad('paddingBottom', 'paddingVertical') + insets.bottom : s.paddingBottom,
          paddingLeft: on('left') ? pad('paddingLeft', 'paddingHorizontal') + insets.left : s.paddingLeft,
          paddingRight: on('right') ? pad('paddingRight', 'paddingHorizontal') + insets.right : s.paddingRight,
        },
      ]}
    />
  );
}
