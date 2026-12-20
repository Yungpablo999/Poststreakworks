import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '../ui/AppText';
import { ds } from '../../theme/colors';
import { TIKTOK_PUBLIC_POSTING } from '../../config/features';

/**
 * TikTok keeps every post from an app it hasn't approved yet private, whatever
 * privacy level the creator picks in the TikTok settings card. Shown
 * when PostStreak will post to TikTok for the creator (not when they finish
 * the post in TikTok themselves), until our audit is approved.
 */
export function TikTokPrivateNote({ platforms, postsForYou = true }: { platforms: string[]; postsForYou?: boolean }) {
  if (TIKTOK_PUBLIC_POSTING || !postsForYou || !platforms.includes('tiktok')) return null;
  return (
    <View style={styles.note} accessibilityRole="text">
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
        <Path d="M6 11V8a6 6 0 0112 0v3M5 11h14v10H5z" stroke={ds.purple} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
      <Text style={styles.text}>
        Until TikTok approves PostStreak, TikTok keeps posts we send private (only you can see them), whoever you choose to share with. Once they approve, your choice applies. We'll let you know as soon as they do.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(237, 233, 254, 0.7)',
  },
  text: { flex: 1, fontSize: 12.5, lineHeight: 18, color: ds.text2, fontWeight: '600' },
});
