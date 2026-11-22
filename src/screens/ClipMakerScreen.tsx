import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassCard } from '../components/glass/GlassCard';
import {
  AllowanceRow, Chip, IconBubble, LabHero, LabIcon, LabPage, PackCard, SectionTitle, UpgradeCard, VideoFrame,
  WorkingCard, enter, labStyles, pointer, tick, useCheckout, useFakeJob, yay, type LabScreenProps,
} from '../components/videolab/LabKit';
import { SAMPLE_CLIPS, SAMPLE_UPLOAD, usage, type SampleClip } from '../config/videoLab';
import { react } from '../mascot/mascot';
import { ds } from '../theme/colors';

// Clip Maker (auto-clipping): upload a long video, get short clips, each with
// the reason that moment was picked. Pro Clips is an optional add-on pack.

const STEPS = ['Listening to every word', 'Finding the big moments', 'Framing your face for vertical', 'Writing why each one works'];

function ClipCard({ clip, index, locked, onEdit, onPost }: { clip: SampleClip; index: number; locked?: boolean; onEdit?: () => void; onPost?: () => void }) {
    const tone = clip.strength === 'Strong' ? 'green' : clip.strength === 'Good' ? 'lavender' : 'grey';
  return (
    <GlassCard strong radius={24} padding={16}>
      <View style={styles.clipRow}>
        <VideoFrame frame={index} seconds={clip.length} height={150} style={styles.clipFrame} dim={locked} />
        <View style={styles.flex}>
          <View style={labStyles.row}>
            <Chip label={clip.tag.toUpperCase()} />
            <Chip label={clip.strength} tone={tone} />
          </View>
          <Text style={styles.clipTitle} numberOfLines={3}>
            {clip.title}
          </Text>
          <Text style={labStyles.small}>From {clip.start}</Text>
        </View>
      </View>
      <View style={styles.why}>
        <Text style={styles.whyLead}>Why this moment</Text>
        <Text style={styles.whyText}>{clip.why}</Text>
      </View>
      {!locked && (
        <View style={styles.clipBtns}>
          <AppButton title="Edit" variant="outline" onPress={onEdit} style={styles.flex} />
          <AppButton title="Post" onPress={onPost} style={styles.flex} />
        </View>
      )}
    </GlassCard>
  );
}

export function ClipMakerScreen(props: LabScreenProps) {
  const { tier, persona, onOpen } = props;
  const isPro = tier === 'pro';
  const isNew = persona === 'new';
  const u = usage(tier, persona);
  const job = useFakeJob(STEPS.length);
  const { buyPack, upgrade, modals } = useCheckout(props.onSwitchToPro);
  const [filter, setFilter] = useState<'all' | 'strong'>('all');
  // Returning Pro creators land on their latest results
  const showResults = isPro && (job.done || (!isNew && job.step < 0));
  const clips = filter === 'strong' ? SAMPLE_CLIPS.filter((c) => c.strength === 'Strong') : SAMPLE_CLIPS;

  const startJob = () => {
    yay();
    job.start();
  };

  return (
    <LabPage props={props} footer={modals}>
      <LabHero
        kicker="Clip Maker"
        pro={isPro}
        title={showResults ? `${SAMPLE_CLIPS.length} clips, strongest first` : 'Short clips from long videos'}
        body={
          showResults
            ? `From “${SAMPLE_UPLOAD.name}”.`
            : 'Upload a podcast, stream or vlog. We find the moments worth posting and explain each one.'
        }
        emotion={showResults ? 'party' : 'idea'}
      />

      {/* Free */}
      {!isPro && (
        <>
          <Animated.View entering={enter(1)} style={{ marginTop: 14 }}>
            <UpgradeCard
              title="Clip Maker starts on Creator"
              body={
                isNew
                  ? 'Free doesn’t include clipping minutes. Creator gives you 30 minutes a month, Autopilot 90.'
                  : 'Your Live Q&A from last week (24 min) could become about 6 clips. Upgrade to make them.'
              }
              onUpgrade={upgrade}
            />
          </Animated.View>
          <Animated.View entering={enter(2)}>
            <SectionTitle title="Example results" />
            <View style={labStyles.rowGap}>
              {SAMPLE_CLIPS.slice(0, isNew ? 2 : 3).map((c, i) => (
                <ClipCard key={c.id} clip={c} index={i} locked />
              ))}
            </View>
          </Animated.View>
        </>
      )}

      {/* Pro: upload */}
      {isPro && !showResults && (
        <Animated.View entering={enter(1)} style={{ marginTop: 14 }}>
          {job.running ? (
            <WorkingCard title={`Watching “${SAMPLE_UPLOAD.name}”`} steps={STEPS} step={job.step} />
          ) : (
            <GlassCard strong radius={24} padding={18}>
              <Pressable onPress={startJob} accessibilityRole="button" accessibilityLabel="Upload a long video" style={[styles.drop, pointer]}>
                <IconBubble name="upload" size={52} />
                <Text style={styles.dropTitle}>Drop a long video here</Text>
                <Text style={labStyles.small}>MP4 or MOV, up to 3 hours · or paste a YouTube link</Text>
              </Pressable>
              <View style={{ marginTop: 14 }}>
                <AllowanceRow label="Clipping minutes" used={u.clipUsed} limit={u.plan.clipMin} />
              </View>
              <View style={{ marginTop: 14 }}>
                <AppButton title="Try a sample video" variant="outline" onPress={startJob} />
              </View>
            </GlassCard>
          )}
          {isNew && !job.running && (
            <GlassCard radius={22} padding={14} style={{ marginTop: 12 }}>
              <Text style={labStyles.bodyStrong}>How it works</Text>
              {['Upload a video longer than 3 minutes', 'We pick 3–10 moments and frame them for vertical', 'Each clip comes with the reason we picked it', 'Edit, caption and post, or schedule them all'].map((s, i) => (
                <View key={s} style={[labStyles.row, { marginTop: 8 }]}>
                  <View style={styles.num}>
                    <Text style={styles.numText}>{i + 1}</Text>
                  </View>
                  <Text style={[labStyles.body, styles.flex]}>{s}</Text>
                </View>
              ))}
            </GlassCard>
          )}
        </Animated.View>
      )}

      {/* Pro: results */}
      {showResults && (
        <Animated.View entering={FadeIn.duration(300)}>
          <View style={styles.resultBar}>
            <Text style={labStyles.small}>
              Used {SAMPLE_UPLOAD.minutes} min · {Math.max(0, u.plan.clipMin - u.clipUsed - (isNew && job.done ? SAMPLE_UPLOAD.minutes : 0))} min left this month
            </Text>
            <View style={labStyles.row}>
              {(['all', 'strong'] as const).map((f) => (
                <Pressable key={f} onPress={() => { tick(); setFilter(f); }} style={[styles.filter, filter === f && styles.filterOn, pointer]} accessibilityRole="button">
                  <Text style={[styles.filterText, filter === f && { color: '#FFFFFF' }]}>{f === 'all' ? 'All' : 'Strongest'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={labStyles.rowGap}>
            {clips.map((c, i) => (
              <Animated.View key={c.id} entering={enter(i)}>
                <ClipCard clip={c} index={i} onEdit={() => onOpen?.('video-editor')} onPost={() => onOpen?.('composer')} />
              </Animated.View>
            ))}
          </View>
          <View style={{ marginTop: 14, gap: 10 }}>
            <AppButton title="Schedule the strong clips" onPress={() => onOpen?.('composer')} />
            <AppButton title="Upload another video" variant="outline" onPress={() => { job.reset(); job.start(); }} />
          </View>
        </Animated.View>
      )}

      {/* Pro Clips add-on */}
      <Animated.View entering={enter(4)}>
        <SectionTitle title="Need sharper picks?" />
        <PackCard id="pro-clips" onBuy={buyPack} />
      </Animated.View>
    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  clipRow: { flexDirection: 'row', gap: 12 },
  clipFrame: { width: 92 },
  clipTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: ds.ink, marginTop: 10, marginBottom: 4 },
  why: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23, 20, 32, 0.10)' },
  whyText: { fontSize: 14, lineHeight: 20, color: ds.text2, marginTop: 4 },
  whyLead: { fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', color: ds.text3 },
  clipBtns: { flexDirection: 'row', gap: 10, marginTop: 16, alignItems: 'center' },
  drop: { alignItems: 'center', gap: 8, paddingVertical: 30, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(23, 20, 32, 0.22)' },
  dropTitle: { fontSize: 16, fontWeight: '600', color: ds.ink, marginTop: 6 },
  num: { width: 22, alignItems: 'flex-start', justifyContent: 'center' },
  numText: { fontSize: 13, fontWeight: '600', color: ds.text3, fontVariant: ['tabular-nums'] },
  resultBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 18, marginBottom: 12, flexWrap: 'wrap' },
  filter: { paddingHorizontal: 12, height: 30, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.12)' },
  filterOn: { backgroundColor: ds.ink, borderColor: ds.ink },
  filterText: { fontSize: 12.5, fontWeight: '600', color: ds.text2 },
});
