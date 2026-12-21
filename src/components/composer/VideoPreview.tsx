import React from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../ui/AppText';
import { ds } from '../../theme/colors';

// The exact file that will be posted, shown before Post / Schedule (TikTok's Direct Post rules
// require a preview of the content). No video library is a dependency of this app, so:
//   web    -> the browser's own <video controls> player (plays the file the creator picked)
//   native -> a still frame of the file (Android draws one for local videos; iOS may show the
//             dark placeholder). Full in-app playback on native needs expo-video.

export const PREVIEW_TEST_ID = 'composer-media-preview';

const formatDuration = (sec?: number) =>
  sec ? `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}` : null;

export function VideoPreview({ uri, duration }: { uri: string; duration?: number }) {
  const length = formatDuration(duration);
  const label = `Preview of the video you're posting${length ? `, ${length}` : ''}`;
  return (
    <View style={styles.wrap} testID={PREVIEW_TEST_ID} accessibilityLabel={label}>
      {Platform.OS === 'web' ? (
        React.createElement('video', {
          src: uri,
          controls: true,
          playsInline: true,
          preload: 'metadata',
          'aria-label': label,
          style: { width: '100%', maxHeight: 420, borderRadius: 16, backgroundColor: '#000', display: 'block' },
        })
      ) : (
        <Image source={{ uri }} style={styles.frame} resizeMode="contain" accessibilityIgnoresInvertColors />
      )}
      <Text style={styles.caption}>
        Preview: this is the video that will be posted{length ? ` (${length})` : ''}.
      </Text>
    </View>
  );
}

export function ImagePreview({ uri }: { uri: string }) {
  return (
    <View style={styles.wrap} testID={PREVIEW_TEST_ID} accessibilityLabel="Preview of the photo you're posting">
      <Image source={{ uri }} style={styles.frame} resizeMode="contain" accessibilityIgnoresInvertColors />
      <Text style={styles.caption}>Preview: this is the photo that will be posted.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, gap: 8 },
  frame: { width: '100%', height: 320, borderRadius: 16, backgroundColor: '#111' },
  caption: { fontSize: 12.5, color: ds.text3 },
});
