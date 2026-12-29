import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Text } from '../ui/AppText';
import { GlassSheet } from '../glass/GlassSheet';
import { ds } from '../../theme/colors';
import { percent, refreshUsage, resetLabel, share, useUsage, type Usage, type UsageLine } from '../../api/usage';

// The usage ring: how much of this week's AI is used, at a glance. Tapping it opens the details: each thing the plan
// counts and when it resets. Hidden while the backend counts nothing, so it never shows a made-up number.

const NEARLY = 0.8;
const AMBER = '#C77700';
const RED = '#C8372D';
const toneOf = (l: UsageLine) => (l.used >= l.limit ? RED : share(l) >= NEARLY ? AMBER : ds.purple);

/** The fullest thing the plan counts: what will stop the creator first */
export function fullest(u: Usage): UsageLine | null {
  const lines = [u.ai, u.scheduled, u.repurpose].filter((l): l is NonNullable<typeof l> => l !== null);
  return u.ai ?? lines.sort((a, b) => share(b) - share(a))[0] ?? null;
}

function Ring({ line, size = 44 }: { line: UsageLine; size?: number }) {
  const stroke = 4.5;
  const r = (size - stroke) / 2;
  const around = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(91, 62, 232, 0.14)" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={toneOf(line)}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${around} ${around}`}
          strokeDashoffset={around * (1 - share(line))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={styles.ringText}>{percent(line)}%</Text>
    </View>
  );
}

function Row({ title, note, line }: { title: string; note: string; line: UsageLine }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${title}: ${note}. ${resetLabel(line.resetsAt)}`}>
      <View style={styles.rowHead}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={[styles.rowNote, { color: toneOf(line) }]}>{note}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${share(line) * 100}%`, backgroundColor: toneOf(line) }]} />
      </View>
      <Text style={styles.reset}>{resetLabel(line.resetsAt)}</Text>
    </View>
  );
}

export function UsageSheet({ visible, onClose, usage }: { visible: boolean; onClose: () => void; usage: Usage }) {
  useEffect(() => {
    if (visible) void refreshUsage();
  }, [visible]);
  const { ai, scheduled, repurpose } = usage;
  return (
    <GlassSheet visible={visible} onClose={onClose} title="Your usage" subtitle="What your plan has left">
      <View style={styles.body}>
        {ai && <Row title={ai.period === 'week' ? 'AI this week' : 'AI this month'} note={`${percent(ai)}% used`} line={ai} />}
        {scheduled && <Row title="Scheduled posts this month" note={`${scheduled.used} of ${scheduled.limit}`} line={scheduled} />}
        {repurpose && <Row title="Repurposes this week" note={`${repurpose.used} of ${repurpose.limit}`} line={repurpose} />}
        <Text style={styles.foot}>Longer jobs, like checking a video, use more than a caption. If something fails, it isn’t counted.</Text>
      </View>
    </GlassSheet>
  );
}

export function UsageRing() {
  const usage = useUsage();
  const [open, setOpen] = useState(false);
  const line = fullest(usage);
  if (!line) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Your usage: ${percent(line)}% used. ${resetLabel(line.resetsAt)}. Tap for details`}
        style={({ pressed }) => [styles.button, pressed && { transform: [{ scale: 0.95 }] }]}
      >
        <Ring line={line} />
      </Pressable>
      <UsageSheet visible={open} onClose={() => setOpen(false)} usage={usage} />
    </>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: 'center' },
  ringText: { fontSize: 11, fontWeight: '800', color: ds.ink },
  body: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, gap: 20 },
  row: { gap: 8 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: ds.ink, flexShrink: 1 },
  rowNote: { fontSize: 13.5, fontWeight: '800' },
  track: { height: 8, borderRadius: 999, backgroundColor: 'rgba(91, 62, 232, 0.12)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 999 },
  reset: { fontSize: 13, color: ds.text2 },
  foot: { fontSize: 13, lineHeight: 18, color: ds.text2 },
});
