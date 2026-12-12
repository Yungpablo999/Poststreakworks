import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassCard } from '../components/glass/GlassCard';
import {
  AllowanceRow, Chip, IconBubble, LabHero, LabIcon, LabPage, SectionTitle, Tabs, UpgradeCard, WorkingCard,
  enter, labStyles, pointer, tick, useCheckout, useFakeJob, yay, type LabScreenProps,
} from '../components/videolab/LabKit';
import { usage } from '../config/videoLab';
import { react } from '../mascot/mascot';
import { ds } from '../theme/colors';

// Studio Sound: clean up a noisy recording. Before / after waveform you can
// flip between, and how strong the clean-up is. Uses editing minutes.

const BARS = 42;
// Speech shape plus noise; "after" keeps the speech and drops the noise floor
const speech = Array.from({ length: BARS }, (_, i) => Math.abs(Math.sin(i * 0.55) * 0.7 + Math.sin(i * 1.7) * 0.2));
const noise = Array.from({ length: BARS }, (_, i) => 0.28 + ((i * 37) % 11) / 40);

const STRENGTH = [
  { id: 'light', label: 'Light', hint: 'Keeps the room feel' },
  { id: 'medium', label: 'Medium', hint: 'Best for most videos' },
  { id: 'strong', label: 'Strong', hint: 'Busy café, wind, traffic' },
] as const;

const PROBLEMS = [
  { id: 'echo', label: 'Echo', found: 'Lots' },
  { id: 'hum', label: 'Fan hum', found: 'Some' },
  { id: 'street', label: 'Street noise', found: 'A little' },
  { id: 'level', label: 'Volume jumps', found: '3 spots' },
];

function Wave({ clean, strength }: { clean: boolean; strength: number }) {
  return (
    <View style={styles.wave}>
      {speech.map((s, i) => {
        const h = clean ? 0.12 + s * 0.85 - (strength - 1) * 0.03 : Math.min(1, s * 0.8 + noise[i] * 0.6);
        return (
          <Animated.View
            key={i}
            layout={LinearTransition.duration(300)}
            style={[styles.bar, { height: `${Math.max(8, h * 100)}%` }, clean ? styles.barClean : styles.barNoisy]}
          />
        );
      })}
    </View>
  );
}

export function StudioSoundScreen(props: LabScreenProps) {
  const { tier, persona, onOpen } = props;
  const isPro = tier === 'pro';
  const isNew = persona === 'new';
  const u = usage(tier, persona);
  const { upgrade, modals } = useCheckout(props.onSwitchToPro);
  const [view, setView] = useState<'before' | 'after'>(isPro && !isNew ? 'after' : 'before');
  const [strength, setStrength] = useState(1);
  const job = useFakeJob(3, 700);
  const [cleaned, setCleaned] = useState(isPro && !isNew);

  const run = () => {
    if (!isPro) return upgrade();
    yay();
    job.start();
  };
  useEffect(() => {
    if (!job.done) return;
    setCleaned(true);
    setView('after');
  }, [job.done]);

  return (
    <LabPage props={props} footer={modals}>
      <LabHero
        kicker="Studio Sound"
        pro={isPro}
        title={cleaned ? 'Your sound, cleaned up' : 'Clean up your sound'}
        body={
          cleaned
            ? 'Echo and fan hum are gone. Compare before and after.'
            : 'Takes out echo, hum and background noise, and keeps your voice natural.'
        }
        emotion={cleaned ? 'love' : 'thinking'}
      />

      <Animated.View entering={enter(1)} style={{ marginTop: 14 }}>
        <GlassCard strong radius={24} padding={16}>
          <View style={labStyles.row}>
            <IconBubble name="sound" size={36} />
            <View style={styles.flex}>
              <Text style={labStyles.bodyStrong}>{isNew && !isPro ? 'Sample: street interview' : 'Batch filming on Sundays'}</Text>
              <Text style={labStyles.small}>0:52 · recorded on phone</Text>
            </View>
            <Pressable onPress={tick} accessibilityRole="button" accessibilityLabel="Play" style={[styles.play, pointer]}>
              <LabIcon name="play" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
          <Wave clean={view === 'after'} strength={strength} />
          <Tabs<'before' | 'after'>
            value={view}
            onChange={setView}
            options={[
              { id: 'before', label: 'Before' },
              { id: 'after', label: 'After' },
            ]}
          />
          {!isPro && <Text style={[labStyles.small, { marginTop: 8, textAlign: 'center' }]}>This is an example. Hear it on your own videos with a paid plan.</Text>}
        </GlassCard>
      </Animated.View>

      <Animated.View entering={enter(2)}>
        <SectionTitle title="What we heard" />
        <GlassCard strong radius={24} padding={0}>
          {PROBLEMS.map((p, i) => (
            <View key={p.id} style={[styles.problemRow, i < PROBLEMS.length - 1 && styles.hair]}>
              <Text style={[labStyles.bodyStrong, styles.flex]}>{p.label}</Text>
              <Text style={[labStyles.small, cleaned && { color: ds.green }]}>{cleaned ? 'Removed' : p.found}</Text>
            </View>
          ))}
        </GlassCard>
      </Animated.View>

      <Animated.View entering={enter(3)}>
        <SectionTitle title="Strength" />
        <View style={styles.strengths}>
          {STRENGTH.map((s, i) => {
            const on = strength === i;
            return (
              <Pressable
                key={s.id}
                onPress={() => {
                  tick();
                  setStrength(i);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[styles.strength, on && styles.strengthOn, pointer]}
              >
                <Text style={labStyles.bodyStrong}>{s.label}</Text>
                <Text style={labStyles.small}>{s.hint}</Text>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>

      <Animated.View entering={enter(4)} style={{ marginTop: 16 }}>
        {job.running ? (
          <WorkingCard title="Cleaning up your sound" steps={['Finding your voice', 'Taking out echo and hum', 'Evening out the volume']} step={job.step} />
        ) : isPro ? (
          <GlassCard strong radius={22} padding={16}>
            <AllowanceRow label="Editing minutes" used={u.editUsed} limit={u.plan.editMin} />
            <View style={{ marginTop: 12, gap: 10 }}>
              {cleaned ? (
                <Animated.View entering={FadeIn.duration(220)} style={{ gap: 10 }}>
                  <AppButton title="Keep it and keep editing" onPress={() => onOpen?.('video-editor')} />
                  <AppButton title="Run again" variant="outline" onPress={() => { setCleaned(false); job.reset(); setView('before'); }} />
                </Animated.View>
              ) : (
                <AppButton title="Clean my sound" onPress={run} />
              )}
            </View>
          </GlassCard>
        ) : (
          <UpgradeCard
            title="Studio Sound starts on Creator"
            body="It uses your editing minutes: 30 a month on Creator, 60 on Autopilot, 200 on Studio."
            onUpgrade={upgrade}
          />
        )}
      </Animated.View>
    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: ds.ink },
  wave: { height: 110, flexDirection: 'row', alignItems: 'center', gap: 3, marginVertical: 16 },
  bar: { flex: 1, borderRadius: 3 },
  barNoisy: { backgroundColor: 'rgba(23, 20, 32, 0.16)' },
  barClean: { backgroundColor: ds.purple },
  problemRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 15 },
  hair: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.10)' },
  strengths: { flexDirection: 'row', gap: 8 },
  strength: { flex: 1, gap: 4, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  strengthOn: { borderColor: ds.ink },
});
