import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Text } from '../ui/AppText';
import { AppButton } from '../ui/AppButton';
import { GlassCard } from '../glass/GlassCard';
import { IconBubble, LabHero, LabIcon, LabPage, VideoFrame, enter, pointer, tick, useCheckout, type LabIconName, type LabScreenProps } from './LabKit';
import { LabPreviewSheet, type PreviewTool } from './LabPreview';
import { ds } from '../../theme/colors';

// Video Lab on the Free plan: locked, but it should feel like a place you
// want to get into, not a price list. A calm header and a light showreel, a slim list of
// what's inside, and one way in ("Take a peek").

const TOOLS: { id: PreviewTool; icon: LabIconName; title: string; line: string }[] = [
  { id: 'clip-maker', icon: 'clip', title: 'Clip Maker', line: 'Long video in, shorts out' },
  { id: 'video-editor', icon: 'edit', title: 'Edit & Captions', line: 'No more “ums”, styled captions' },
  { id: 'studio-sound', icon: 'sound', title: 'Studio Sound', line: 'Kitchen to studio in a tap' },
  { id: 'video-packs', icon: 'globe', title: 'Dub & Avatar', line: 'Your voice, in any language' },
];

/** Soft gold light that slowly breathes behind the showreel */
function Glow() {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce) t.value = withRepeat(withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduce, t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.7 + 0.3 * t.value }));
  return (
    <Animated.View pointerEvents="none" style={[styles.glow, style]}>
      <Svg width={420} height={420}>
        <Defs>
          <RadialGradient id="vlGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#7C5CFF" stopOpacity={0.16} />
            <Stop offset="60%" stopColor="#7C5CFF" stopOpacity={0.06} />
            <Stop offset="100%" stopColor="#7C5CFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={210} cy={210} r={210} fill="url(#vlGlow)" />
      </Svg>
    </Animated.View>
  );
}

/** Three clips fanned out like a deck, gently floating */
function Fan() {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce) t.value = withRepeat(withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduce, t]);
  const mid = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * t.value }] }));
  return (
    <View style={styles.fan} pointerEvents="none">
      <View style={[styles.card, styles.cardSide, { transform: [{ rotate: '-10deg' }, { translateX: 18 }] }]}>
        <VideoFrame frame={0} height={150} dim />
      </View>
      <Animated.View style={[styles.card, styles.cardMid, mid]}>
        <VideoFrame frame={1} seconds={41} height={176} />
      </Animated.View>
      <View style={[styles.card, styles.cardSide, { transform: [{ rotate: '10deg' }, { translateX: -18 }] }]}>
        <VideoFrame frame={2} height={150} dim />
      </View>
    </View>
  );
}

export function LockedLab(props: LabScreenProps) {
  const { persona, onOpen } = props;
  const isNew = persona === 'new';
  const { upgrade, modals } = useCheckout(props.onSwitchToPro);
  const [open, setOpen] = useState(!!props.initialPreview);
  const [tool, setTool] = useState<PreviewTool>(props.initialPreview ?? 'clip-maker');
  const peek = (t: PreviewTool) => {
    tick();
    setTool(t);
    setOpen(true);
  };

  return (
    <LabPage
      props={props}
      footer={
        <>
          {modals}
          <LabPreviewSheet
            visible={open}
            tool={tool}
            onClose={() => setOpen(false)}
            onUnlock={() => {
              setOpen(false);
              upgrade();
            }}
          />
        </>
      }
    >
      <LabHero
        kicker="Video Lab"
        tag="Creator & up"
        title={isNew ? 'Your videos, but better' : 'Make that Q&A into 6 clips'}
        body="Clips, edits, captions and studio sound. Done for you."
      />

      {/* Showreel: three clips fanned out on a light card */}
      <Animated.View entering={enter(1)} style={{ marginTop: 14 }}>
        <GlassCard strong radius={28} padding={0}>
          <View style={styles.reel}>
            <Glow />
            <Fan />
          </View>
        </GlassCard>
      </Animated.View>

      <Animated.View entering={enter(2)} style={{ marginTop: 14 }}>
        <AppButton title="Take a peek" onPress={() => peek('clip-maker')} />
      </Animated.View>

      {/* What's inside: one slim card */}
      <Animated.View entering={enter(2)} style={{ marginTop: 22 }}>
        <Text style={styles.section}>Inside</Text>
        <GlassCard strong radius={22} padding={4}>
          {TOOLS.map((t, i) => (
            <Pressable
              key={t.id}
              onPress={() => peek(t.id)}
              accessibilityRole="button"
              accessibilityLabel={`Preview ${t.title}`}
              style={({ pressed }) => [styles.row, i > 0 && styles.rowLine, pressed && { opacity: 0.7 }, pointer]}
            >
              <IconBubble name={t.icon} size={36} />
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{t.title}</Text>
                <Text style={styles.rowLine2}>{t.line}</Text>
              </View>
              <LabIcon name="lock" size={14} color={ds.text3} />
            </Pressable>
          ))}
        </GlassCard>
      </Animated.View>

      {/* Viral Coach has a free demo, so it stays open */}
      <Animated.View entering={enter(3)} style={{ marginTop: 12 }}>
        <Pressable onPress={() => onOpen?.('viral-coach')} accessibilityRole="button" style={({ pressed }) => [pressed && { opacity: 0.7 }, pointer]}>
          <GlassCard radius={22} padding={4}>
            <View style={styles.row}>
              <IconBubble name="flame" size={36} />
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>Viral Coach</Text>
                <Text style={styles.rowLine2}>Free demo · score a sample video</Text>
              </View>
              <LabIcon name="arrow" size={16} />
            </View>
          </GlassCard>
        </Pressable>
      </Animated.View>
    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  reel: { height: 230, borderRadius: 28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', top: -95, alignSelf: 'center' },
  fan: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  card: { borderRadius: 20, shadowColor: '#2B1E6B', shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  cardSide: { width: 92, opacity: 0.9 },
  cardMid: { width: 108, zIndex: 2 },
  section: { fontSize: 12, fontWeight: '800', letterSpacing: 1, color: ds.text3, textTransform: 'uppercase', marginBottom: 10, marginLeft: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23, 20, 32, 0.08)' },
  rowTitle: { fontSize: 15, fontWeight: '800', color: ds.ink },
  rowLine2: { fontSize: 12.5, color: ds.text3, marginTop: 1 },
});

