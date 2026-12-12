import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../ui/AppText';
import { GlassCard } from '../glass/GlassCard';
import { ds } from '../../theme/colors';
import {
  YOUTUBE_PRIVACY_LABELS,
  YOUTUBE_PRIVACY_STATUSES,
  YOUTUBE_TITLE_MAX,
  type YouTubePrivacyStatus,
} from '../../api/youtube';

// YouTube upload settings (YouTube Required Minimum Functionality): the creator types the title and
// chooses Public, Unlisted or Private. Nothing is picked for them. Shown when YouTube is selected.

export function YouTubeSettingsCard({
  title,
  privacyStatus,
  problem,
  onTitle,
  onPrivacy,
}: {
  title: string;
  privacyStatus: YouTubePrivacyStatus | null;
  /** Why Post is blocked, or null */
  problem: string | null;
  onTitle: (t: string) => void;
  onPrivacy: (p: YouTubePrivacyStatus) => void;
}) {
  return (
    <GlassCard strong radius={24} padding={18}>
      <Text style={styles.head}>YouTube settings</Text>
      <View style={styles.field}>
        <Text style={styles.label}>Title (required)</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={onTitle}
          placeholder="Your video's title on YouTube"
          placeholderTextColor={ds.text3}
          maxLength={YOUTUBE_TITLE_MAX}
          accessibilityLabel="YouTube title"
          testID="youtube-title"
        />
        <Text style={styles.help}>
          {title.trim().length}/{YOUTUBE_TITLE_MAX} characters. No &lt; or &gt;.
        </Text>
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Who can see it (required)</Text>
        <View style={styles.options} accessibilityRole="radiogroup">
          {YOUTUBE_PRIVACY_STATUSES.map((p) => {
            const on = privacyStatus === p;
            return (
              <Pressable
                key={p}
                onPress={() => onPrivacy(p)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`YouTube visibility: ${YOUTUBE_PRIVACY_LABELS[p]}`}
                style={[styles.option, on && styles.optionOn]}
              >
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{YOUTUBE_PRIVACY_LABELS[p]}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Text style={styles.help}>Your caption is used as the video description.</Text>
      {problem ? (
        <Text style={styles.reason} accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  head: { fontSize: 14, fontWeight: '800', color: ds.ink, marginBottom: 14 },
  field: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: ds.ink, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: ds.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: ds.ink,
    backgroundColor: '#FFFFFF',
  },
  help: { fontSize: 12, color: ds.text2, marginTop: 6 },
  options: { flexDirection: 'row', gap: 8 },
  option: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ds.line,
    backgroundColor: '#FFFFFF',
  },
  optionOn: { borderColor: ds.purple, backgroundColor: ds.lavenderSoft },
  optionText: { fontSize: 13, fontWeight: '700', color: ds.text2 },
  optionTextOn: { color: ds.purple },
  reason: { fontSize: 12, fontWeight: '600', color: ds.goldLedge, marginTop: 8 },
});
