import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassCard } from '../components/glass/GlassCard';
import {
  AllowanceRow, Chip, IconBubble, LabHero, LabIcon, LabPage, PackList, ProChip, SectionTitle,
  UpgradeCard, enter, labStyles, pointer, tick, useCheckout, type LabIconName, type LabScreen, type LabScreenProps,
} from '../components/videolab/LabKit';
import { PAST_CLIP_JOBS, usage } from '../config/videoLab';
import { LockedLab } from '../components/videolab/LockedLab';
import { ds } from '../theme/colors';

// Video Lab: the home for the video tools. Minutes left this month, the four
// tools, recent jobs (returning) and the add-on packs.

const TOOLS: { id: LabScreen; icon: LabIconName; title: string; body: string; tag?: string }[] = [
  { id: 'clip-maker', icon: 'clip', title: 'Clip Maker', body: 'Short clips from a long video, with the reason for each' },
  { id: 'video-editor', icon: 'edit', title: 'Edit & Captions', body: 'Cuts pauses, adds b-roll, music and captions' },
  { id: 'studio-sound', icon: 'sound', title: 'Studio Sound', body: 'Removes echo, hum and background noise' },
  { id: 'video-packs', icon: 'globe', title: 'Dub & Avatar', body: 'Other languages in your voice, and an AI avatar', tag: 'Add-on' },
];

export function VideoLabScreen(props: LabScreenProps) {
  const { tier, persona, onOpen } = props;
  const isPro = tier === 'pro';
  const isNew = persona === 'new';
  const u = usage(tier, persona);
  const { buyPack, upgrade, modals } = useCheckout(props.onSwitchToPro);
  // Free: Video Lab is locked (a showreel and a peek at each tool)
  if (!isPro) return <LockedLab {...props} />;

  return (
    <LabPage props={props} footer={modals}>
      <LabHero
        kicker="Video Lab"
        pro={isPro}
        title={isNew ? 'Make more from every video' : '13 clips made this month'}
        body={
          isNew
            ? 'Clips, edits, captions and clean sound from the videos you already have.'
            : 'Your podcast clips are performing best. Upload the next episode when it’s ready.'
        }
        emotion={isNew ? 'excited' : 'cool'}
      >
        {isPro && (
          <View style={{ marginTop: 20 }}>
            <AppButton title="Upload a video" onPress={() => onOpen?.('clip-maker')} />
          </View>
        )}
      </LabHero>

      {/* Minutes */}
      <Animated.View entering={enter(1)}>
        <SectionTitle title="This month" right={<ProChip label={`${u.plan.name} plan`} />} />
        {isPro ? (
          <GlassCard strong radius={24} padding={20}>
            <View style={{ gap: 18 }}>
              <AllowanceRow label="Clipping" used={u.clipUsed} limit={u.plan.clipMin} />
              <AllowanceRow label="Editing & captions" used={u.editUsed} limit={u.plan.editMin} />
              <AllowanceRow label="Dubbing" used={u.dubUsed} limit={u.plan.dubMin as number} />
            </View>
            <Text style={[labStyles.small, { marginTop: 12 }]}>
              {isNew ? 'Minutes reset on the 1st of each month.' : 'Resets in 13 days.'}
            </Text>
          </GlassCard>
        ) : (
          <UpgradeCard
            title="Free doesn’t include video minutes"
            body="Clip Maker, editing and Studio Sound start on Creator ($9.99) with 30 minutes each. Autopilot gives 90 minutes of clipping."
            onUpgrade={upgrade}
          />
        )}
      </Animated.View>

      {/* Tools */}
      <Animated.View entering={enter(2)}>
        <SectionTitle title="Tools" />
        <GlassCard strong radius={24} padding={0}>
          {TOOLS.map((t, i) => (
            <Pressable
              key={t.id}
              onPress={() => {
                tick();
                onOpen?.(t.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={t.title}
              style={({ pressed }) => [styles.toolRow, i < TOOLS.length - 1 && styles.jobLine, pressed && { opacity: 0.6 }, pointer]}
            >
              <IconBubble name={t.icon} size={38} />
              <View style={styles.flex}>
                <Text style={labStyles.bodyStrong}>{t.title}</Text>
                <Text style={labStyles.small}>{t.body}</Text>
              </View>
              {t.tag ? <Chip label={t.tag} tone="gold" /> : null}
              <LabIcon name="arrow" size={15} color={ds.text3} />
            </Pressable>
          ))}
        </GlassCard>
      </Animated.View>

      {/* Coach nudge */}
      <Animated.View entering={enter(3)} style={{ marginTop: 14 }}>
        <Pressable onPress={() => onOpen?.('viral-coach')} accessibilityRole="button" style={pointer}>
          <GlassCard strong radius={24} padding={0}>
            <View style={styles.toolRow}>
              <IconBubble name="coach" size={38} />
              <View style={styles.flex}>
                <Text style={labStyles.bodyStrong}>Viral Coach</Text>
                <Text style={labStyles.small}>Score a video before you post</Text>
              </View>
              <LabIcon name="arrow" size={15} color={ds.text3} />
            </View>
          </GlassCard>
        </Pressable>
      </Animated.View>

      {/* Recent jobs (returning Pro) */}
      {isPro && !isNew && (
        <Animated.View entering={enter(4)}>
          <SectionTitle title="Recent videos" />
          <GlassCard strong radius={24} padding={0}>
            {PAST_CLIP_JOBS.map((j, i) => (
              <Pressable key={j.id} onPress={() => onOpen?.('clip-maker')} style={[styles.toolRow, i > 0 && styles.jobTop, pointer]} accessibilityRole="button">
                <IconBubble name="film" size={38} />
                <View style={styles.flex}>
                  <Text style={labStyles.bodyStrong}>{j.name}</Text>
                  <Text style={labStyles.small}>
                    {j.minutes} min · {j.clips} clips · {j.posted} posted
                  </Text>
                </View>
                <LabIcon name="arrow" size={16} color={ds.text3} />
              </Pressable>
            ))}
          </GlassCard>
        </Animated.View>
      )}

      {/* Packs */}
      <Animated.View entering={enter(6)}>
        <SectionTitle title="Need more?" />
        <PackList ids={['deep-clips', 'dubbing', 'avatar']} onBuy={buyPack} />
      </Animated.View>
    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexBasis: '47%', flexGrow: 1, minHeight: 150 },
  tileTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  tileTitle: { fontSize: 15.5, fontWeight: '800', color: ds.ink, marginTop: 12 },
  tileBody: { fontSize: 12.5, lineHeight: 17, color: ds.text2, marginTop: 4 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 10, height: 28, borderRadius: 999, backgroundColor: 'rgba(23, 20, 32, 0.06)' },
  lockText: { fontSize: 12.5, fontWeight: '800', color: ds.text2 },
  dim: { opacity: 0.55 },
  dimText: { opacity: 0.7 },
  lockBadge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(23, 20, 32, 0.06)' },
  peekLink: { fontSize: 13, fontWeight: '800', color: ds.purple, marginTop: 10 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 15 },
  jobTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23, 20, 32, 0.10)' },
  job: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  jobLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.10)' },
});
