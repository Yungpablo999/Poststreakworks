import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { switchCreator } from '../../creators/switchCreator';
import { useActiveCreator } from '../../creators/activeCreator';
import { ds } from '../../theme/colors';
import { Text } from '../ui/AppText';

/**
 * Wraps the signed-in pages. While a Studio owner works on one of their creators, a bar across the top of every page
 * says whose things these are, with one tap back. The bar takes the space beside the camera, so the pages under it
 * don't leave that space a second time.
 */
export function CreatorFrame({ show, children }: { show: boolean; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const creator = useActiveCreator();
  const [busy, setBusy] = useState(false);
  const bar = show && creator ? creator : null;
  // The same tree with or without the bar, so opening the app's pages never redraws them
  return (
    <View style={styles.fill}>
      {bar ? (
        <View style={[styles.bar, { paddingTop: insets.top, paddingLeft: insets.left + 16, paddingRight: insets.right + 6 }]}>
          <Text style={styles.text} numberOfLines={1} accessibilityRole="text">
            You’re working as <Text style={styles.name}>{bar.name}</Text>
          </Text>
          <Pressable
            onPress={() => {
              if (busy) return;
              setBusy(true);
              void switchCreator(null).finally(() => setBusy(false));
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to your own profile"
            accessibilityState={{ busy }}
            style={({ pressed }) => [styles.back, Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null, pressed && { opacity: 0.7 }]}
          >
            {busy ? <ActivityIndicator size="small" color={ds.purple} /> : <Text style={styles.backText}>Switch back</Text>}
          </Pressable>
        </View>
      ) : null}
      <SafeAreaInsetsContext.Provider value={bar ? { ...insets, top: 0 } : insets}>
        <View style={styles.fill}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: ds.lavender, borderBottomWidth: 1, borderBottomColor: ds.line },
  text: { flex: 1, fontSize: 14, fontWeight: '600', color: ds.text2 },
  name: { fontSize: 14, fontWeight: '800', color: ds.ink },
  back: { minHeight: 44, minWidth: 96, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 14, fontWeight: '800', color: ds.purple },
});
