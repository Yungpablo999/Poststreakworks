import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Text } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { GlassSheet } from '../glass/GlassSheet';
import { Chip, LabIcon, VideoFrame, labStyles, pointer, tick, type LabIconName } from './LabKit';
import { ds, goldTokens } from '../../theme/colors';

// Free plan: a peek at a Video Lab tool before unlocking. A sample of what
// it makes, three lines on what you get, and one gold button. You can flip
// between the four tools inside the sheet.

export type PreviewTool = 'clip-maker' | 'video-editor' | 'studio-sound' | 'video-packs';

const TOOLS: Record<PreviewTool, { tab: string; icon: LabIconName; title: string; line: string; points: string[] }> = {
  'clip-maker': {
    tab: 'Clips',
    icon: 'clip',
    title: 'Clip Maker',
    line: 'One long video in, a week of shorts out.',
    points: ['Finds the best moments', 'Says why each works', 'Vertical-ready'],
  },
  'video-editor': {
    tab: 'Edit',
    icon: 'edit',
    title: 'Edit & Captions',
    line: 'Edit without the editing.',
    points: ['Cuts silences and “ums”', 'B-roll and music', '6 caption styles'],
  },
  'studio-sound': {
    tab: 'Sound',
    icon: 'sound',
    title: 'Studio Sound',
    line: 'Sound like you own a mic.',
    points: ['No echo or hum', 'Even volume', 'Still sounds like you'],
  },
  'video-packs': {
    tab: 'Dub',
    icon: 'globe',
    title: 'Dub & Avatar',
    line: 'Go global in your own voice.',
    points: ['6 languages', 'Lip-sync', 'AI avatar (add-on)'],
  },
};

const ORDER: PreviewTool[] = ['clip-maker', 'video-editor', 'studio-sound', 'video-packs'];

const noisy = Array.from({ length: 28 }, (_, i) => 0.35 + Math.abs(Math.sin(i * 0.55)) * 0.45 + ((i * 37) % 11) / 45);
const clean = Array.from({ length: 28 }, (_, i) => 0.12 + Math.abs(Math.sin(i * 0.55)) * 0.75);

function Sample({ tool }: { tool: PreviewTool }) {
  if (tool === 'clip-maker')
    return (
      <View style={styles.clipRow}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={styles.flex}>
            <VideoFrame frame={i} seconds={[41, 33, 52][i]} height={150} />
            <View style={{ marginTop: 6, alignItems: 'flex-start' }}>
              <Chip label={['HOOK', 'FUNNY', 'TIP'][i]} />
            </View>
          </View>
        ))}
      </View>
    );
  if (tool === 'video-editor')
    return (
      <VideoFrame frame={1} seconds={41} height={240} caption="Batch film on Sundays" captionStyle="pop" style={styles.tall}>
        <View style={styles.frameChips}>
          <Chip label="−11s" tone="green" />
          <Chip label="JUMP CUTS" />
        </View>
      </VideoFrame>
    );
  if (tool === 'studio-sound')
    return (
      <View style={{ gap: 10 }}>
        {[
          { label: 'Before', bars: noisy, color: 'rgba(196, 181, 253, 0.45)' },
          { label: 'After', bars: clean, color: '#A78BFA' },
        ].map((w) => (
          <View key={w.label} style={labStyles.row}>
            <Text style={styles.waveLabel}>{w.label}</Text>
            <View style={styles.wave}>
              {w.bars.map((h, i) => (
                <View key={i} style={[styles.bar, { height: `${Math.min(100, h * 100)}%`, backgroundColor: w.color }]} />
              ))}
            </View>
          </View>
        ))}
      </View>
    );
  return (
    <VideoFrame frame={1} seconds={38} height={240} caption="Grabo una semana de posts en 2 horas" captionStyle="clean" style={styles.tall}>
      <View style={styles.frameChips}>
        <Chip label="ES" />
        <Chip label="FR" />
        <Chip label="LIP-SYNC" tone="green" />
      </View>
    </VideoFrame>
  );
}

export function LabPreviewSheet({
  visible,
  tool,
  onClose,
  onUnlock,
}: {
  visible: boolean;
  tool: PreviewTool;
  onClose: () => void;
  onUnlock: () => void;
}) {
  const [current, setCurrent] = useState<PreviewTool>(tool);
  useEffect(() => {
    if (visible) setCurrent(tool);
  }, [visible, tool]);
  const t = TOOLS[current];

  return (
    <GlassSheet
      visible={visible}
      onClose={onClose}
      title="Video Lab"
      badge={
        <View style={styles.badge}>
          <LabIcon name="lock" size={10} color={goldTokens.dark} />
          <Text style={styles.badgeText}>CREATOR & UP</Text>
        </View>
      }
      footer={
        <View style={{ gap: 6 }}>
          <AppButton title="Unlock from $9.99/mo" variant="gold" size="lg" onPress={onUnlock} />
          <Text style={styles.footNote}>Cancel any time</Text>
        </View>
      }
    >
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* Slim tool switcher */}
        <View style={styles.pills}>
          {ORDER.map((id) => {
            const on = id === current;
            return (
              <Pressable
                key={id}
                onPress={() => {
                  tick();
                  setCurrent(id);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={TOOLS[id].title}
                style={[styles.pill, on && styles.pillOn, pointer]}
              >
                <LabIcon name={TOOLS[id].icon} size={14} color={on ? '#FFFFFF' : ds.text2} />
                <Text style={[styles.pillText, on && { color: '#FFFFFF' }]}>{TOOLS[id].tab}</Text>
              </Pressable>
            );
          })}
        </View>

        <Animated.View key={current} entering={FadeIn.duration(260)}>
          {/* Dark stage for the sample */}
          <View style={styles.stage} data-keep-colors>
            <LinearGradient data-keep-colors colors={['#1B1530', '#120E20']} style={StyleSheet.absoluteFill} />
            <Sample tool={current} />
          </View>
          <Text style={styles.title}>{t.title}</Text>
          <Text style={styles.line}>{t.line}</Text>
          <View style={styles.points}>
            {t.points.map((p) => (
              <View key={p} style={styles.point}>
                <LabIcon name="check" size={11} color={ds.purple} />
                <Text style={styles.pointText}>{p}</Text>
              </View>
            ))}
          </View>
        </Animated.View>
      </ScrollView>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 999, backgroundColor: goldTokens.light, borderWidth: 1, borderColor: goldTokens.border },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, color: goldTokens.dark },
  pills: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  pill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, borderRadius: 999, backgroundColor: 'rgba(23, 20, 32, 0.05)' },
  pillOn: { backgroundColor: ds.purple },
  pillText: { fontSize: 12.5, fontWeight: '800', color: ds.text2 },
  stage: { borderRadius: 22, overflow: 'hidden', padding: 16, minHeight: 230, justifyContent: 'center', backgroundColor: '#151024' },
  line: { fontSize: 14.5, lineHeight: 20, color: ds.text2, marginTop: 2 },
  points: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 28, borderRadius: 999, backgroundColor: ds.lavenderSoft, borderWidth: 1, borderColor: ds.lavender },
  pointText: { fontSize: 12.5, fontWeight: '700', color: ds.ink },
  flex: { flex: 1 },
  body: { paddingHorizontal: 20, paddingBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4, color: ds.ink, marginTop: 16 },
  sample: { marginVertical: 16 },
  clipRow: { flexDirection: 'row', gap: 10 },
  tall: { alignSelf: 'center', width: '100%', maxWidth: 260 },
  frameChips: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', gap: 6 },
  waveLabel: { width: 52, fontSize: 12.5, fontWeight: '800', color: 'rgba(255, 255, 255, 0.7)' },
  wave: { flex: 1, height: 64, flexDirection: 'row', alignItems: 'center', gap: 3 },
  bar: { flex: 1, borderRadius: 3 },
  tick: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: goldTokens.light },
  footNote: { fontSize: 12, color: ds.text3, textAlign: 'center' },
});
