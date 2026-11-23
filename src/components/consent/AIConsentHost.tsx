import React, { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { JarvisOrb } from '../JarvisOrb';
import { PurpleGoldSwitch } from '../PurpleGoldSwitch';
import { ds } from '../../theme/colors';
import { answerAIConsent, useConsent } from '../../config/consent';
import { useStripPad } from '../glass/dialog';

// The one-time "Before Jarvis starts" sheet. Mounted once at the root of the
// app; it appears whenever an AI action asks for consent (see config/consent).

const PRIVACY_URL = 'https://poststreak.app/privacy-policy';

export function AIConsentHost() {
  // Pop-ups stay clear of a side camera strip (iPhone Duo outer screen)
  const stripPad = useStripPad();
  const { asking, analytics } = useConsent();
  const [shareStats, setShareStats] = useState(analytics);
  useEffect(() => {
    if (asking) setShareStats(analytics);
  }, [asking, analytics]);

  const choose = (ok: boolean) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    answerAIConsent(ok, shareStats);
  };

  return (
    <Modal visible={asking} transparent animationType="slide" onRequestClose={() => choose(false)}>
      <View style={[styles.backdrop, stripPad]}>
        <View style={styles.sheet}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <View style={styles.orb}>
              <JarvisOrb size={52} />
            </View>
            <Text style={styles.title}>Before Jarvis starts</Text>
            <Text style={styles.body}>
              To write your ideas, hooks, captions and voice-overs, PostStreak sends the text, video or voice{' '}
              <Text style={styles.bold}>you choose</Text> to trusted AI partners (like Anthropic, OpenAI, Google and
              ElevenLabs).
            </Text>
            <Text style={styles.body}>We only send what's needed for the result you asked for, and we never sell your data.</Text>
            <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" hitSlop={6}>
              <Text style={styles.link}>Read our privacy policy</Text>
            </Pressable>

            <View style={styles.statsRow}>
              <View style={styles.flex}>
                <Text style={styles.statsTitle}>Help improve PostStreak</Text>
                <Text style={styles.statsSub}>Share anonymous usage stats. You can change this any time in Privacy settings.</Text>
              </View>
              <PurpleGoldSwitch value={shareStats} onValueChange={setShareStats} />
            </View>

            <AppButton title="Continue" onPress={() => choose(true)} />
            <Pressable onPress={() => choose(false)} hitSlop={8} style={styles.notNow} accessibilityRole="button">
              <Text style={styles.notNowText}>Not now</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(20, 16, 40, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: ds.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 34,
    width: '100%',
    maxWidth: 520,
    maxHeight: '92%',
    alignSelf: 'center',
  },
  orb: { alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '800', color: ds.ink, textAlign: 'center', marginBottom: 12 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '500', color: ds.ink, marginBottom: 10 },
  bold: { fontWeight: '800' },
  link: { fontSize: 14, fontWeight: '700', color: ds.purple, marginBottom: 16 },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(120, 110, 160, 0.18)',
    marginBottom: 18,
  },
  statsTitle: { fontSize: 14.5, fontWeight: '800', color: ds.ink },
  statsSub: { fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: ds.text3, marginTop: 2 },
  notNow: { alignSelf: 'center', marginTop: 14 },
  notNowText: { fontSize: 14.5, fontWeight: '700', color: ds.text3 },
});
