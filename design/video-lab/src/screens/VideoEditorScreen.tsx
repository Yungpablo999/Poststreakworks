import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassCard } from '../components/glass/GlassCard';
import {
  AllowanceRow, Toggle, Chip, IconBubble, LabHero, LabIcon, LabPage, SectionTitle, Tabs, UpgradeCard, VideoFrame,
  enter, labStyles, pointer, tick, useCheckout, yay, type LabIconName, type LabScreenProps,
} from '../components/videolab/LabKit';
import { BROLL, CAPTION_STYLES, MUSIC, usage } from '../config/videoLab';
import { react } from '../mascot/mascot';
import { ds } from '../theme/colors';

// Edit & Captions: cut silences and "ums", jump cuts, b-roll, music and
// styled captions. Free can play with caption styles on the preview; saving
// an edit needs editing minutes (Creator and up).

type Tab = 'cut' | 'add' | 'captions' | 'sound';
const LENGTH = 52;
const CAPTION = 'Batch film on Sundays';

// Bits of the timeline the cut removes (start %, width %, kind)
const CUTS: { at: number; w: number; kind: 'silence' | 'um' }[] = [
  { at: 4, w: 3, kind: 'um' },
  { at: 18, w: 5, kind: 'silence' },
  { at: 33, w: 2, kind: 'um' },
  { at: 41, w: 6, kind: 'silence' },
  { at: 57, w: 2, kind: 'um' },
  { at: 72, w: 4, kind: 'silence' },
  { at: 88, w: 2, kind: 'um' },
];

function ToggleRow({ icon, title, body, value, onChange, disabled }: { icon: LabIconName; title: string; body: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={[styles.toggleRow, disabled && { opacity: 0.55 }]}>
      <View style={styles.flex}>
        <Text style={labStyles.bodyStrong}>{title}</Text>
        <Text style={labStyles.small}>{body}</Text>
      </View>
      <Toggle value={value} onChange={(v) => !disabled && onChange(v)} label={title} />
    </View>
  );
}

export function VideoEditorScreen(props: LabScreenProps) {
  const { tier, persona, onOpen } = props;
  const isPro = tier === 'pro';
  const isNew = persona === 'new';
  const u = usage(tier, persona);
  const { upgrade, modals } = useCheckout(props.onSwitchToPro);

  // Returning creators start from their usual settings
  const usual = isPro && !isNew;
  const [tab, setTab] = useState<Tab>('cut');
  const [silences, setSilences] = useState(usual);
  const [ums, setUms] = useState(usual);
  const [jumps, setJumps] = useState(usual);
  const [broll, setBroll] = useState<string[]>(usual ? ['b1'] : []);
  const [music, setMusic] = useState<string | null>(usual ? 'm1' : null);
  const [duck, setDuck] = useState(true);
  const [capStyle, setCapStyle] = useState<string>(usual ? 'pop' : 'clean');
  const [keywords, setKeywords] = useState(true);
  const [studio, setStudio] = useState(usual);
  const [saved, setSaved] = useState(false);

  const removed = (silences ? 7.6 : 0) + (ums ? 3.4 : 0);
  const newLength = Math.round(LENGTH - removed);

  const save = () => {
    if (!isPro) return upgrade();
    yay();
    setSaved(true);
  };

  return (
    <LabPage props={props} footer={modals}>
      <LabHero
        kicker="Edit & Captions"
        pro={isPro}
        title={usual ? 'Your usual settings, applied' : 'Editing, done for you'}
        body={
          !usual
            ? 'Flip a few switches. We cut the awkward bits, add captions and music. You keep the final say.'
            : 'We turned on what you used last time: Pop captions, no silences, lo-fi music.'
        }
        emotion={usual ? 'cool' : 'working'}
      />

      {/* Preview */}
      <Animated.View entering={enter(1)} style={{ marginTop: 14 }}>
        <VideoFrame frame={1} seconds={newLength} height={330} caption={CAPTION} captionStyle={capStyle} style={styles.preview}>
        </VideoFrame>

        {/* Timeline */}
        <GlassCard radius={18} padding={12} style={{ marginTop: 10 }}>
          <View style={labStyles.row}>
            <Text style={[labStyles.bodyStrong, styles.flex]}>
              {LENGTH}s{removed > 0 ? ` → ${newLength}s` : ''}
            </Text>
            {removed > 0 && <Chip label={`${removed.toFixed(1)}s TRIMMED`} tone="green" />}
          </View>
          <View style={styles.timeline}>
            {CUTS.map((c, i) => {
              const gone = (c.kind === 'silence' && silences) || (c.kind === 'um' && ums);
              return (
                <Animated.View
                  key={i}
                  layout={LinearTransition.duration(240)}
                  style={[styles.cut, { left: `${c.at}%`, width: `${c.w}%` }, c.kind === 'um' ? styles.cutUm : styles.cutSilence, gone && styles.cutGone]}
                />
              );
            })}
          </View>
          <View style={[labStyles.row, { marginTop: 8 }]}>
            <View style={[styles.legend, styles.cutSilence]} />
            <Text style={labStyles.small}>Silences</Text>
            <View style={[styles.legend, styles.cutUm, { marginLeft: 8 }]} />
            <Text style={labStyles.small}>“Ums” and “likes”</Text>
          </View>
        </GlassCard>
      </Animated.View>

      {/* Controls */}
      <Animated.View entering={enter(2)} style={{ marginTop: 16 }}>
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { id: 'cut', label: 'Cut' },
            { id: 'add', label: 'Add' },
            { id: 'captions', label: 'Captions' },
            { id: 'sound', label: 'Sound' },
          ]}
        />
        <Animated.View key={tab} entering={FadeIn.duration(220)} style={{ marginTop: 12 }}>
          {tab === 'cut' && (
            <GlassCard strong radius={22} padding={6}>
              <ToggleRow icon="sound" title="Cut silences" body="7 pauses longer than half a second" value={silences} onChange={setSilences} />
              <ToggleRow icon="clip" title="Cut “ums” and “likes”" body="4 found. We keep the natural ones." value={ums} onChange={setUms} />
              <ToggleRow icon="film" title="Jump cuts" body="A tiny zoom on each cut keeps eyes on you" value={jumps} onChange={setJumps} />
            </GlassCard>
          )}
          {tab === 'add' && (
            <View style={labStyles.rowGap}>
              <GlassCard strong radius={22} padding={14}>
                <Text style={labStyles.bodyStrong}>B-roll ideas</Text>
                <Text style={labStyles.small}>Short cutaways where you mention something visual</Text>
                {BROLL.map((b) => {
                  const on = broll.includes(b.id);
                  return (
                    <Pressable
                      key={b.id}
                      onPress={() => {
                        tick();
                        setBroll((cur) => (on ? cur.filter((x) => x !== b.id) : [...cur, b.id]));
                      }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      style={[styles.pick, on && styles.pickOn, pointer]}
                    >
                      <Text style={styles.pickTime}>{b.moment}</Text>
                      <Text style={[labStyles.body, styles.flex]}>{b.idea}</Text>
                      <View style={[styles.tickBox, on && styles.tickBoxOn]}>{on && <LabIcon name="check" size={12} color="#FFFFFF" />}</View>
                    </Pressable>
                  );
                })}
              </GlassCard>
              <GlassCard strong radius={22} padding={14}>
                <Text style={labStyles.bodyStrong}>Music</Text>
                <Text style={labStyles.small}>Free to use on every platform</Text>
                <View style={[labStyles.grid, { marginTop: 10 }]}>
                  {MUSIC.map((m) => {
                    const on = music === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() => {
                          tick();
                          setMusic(on ? null : m.id);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        style={[styles.music, on && styles.pickOn, pointer]}
                      >
                        <LabIcon name="music" size={18} color={ds.ink} />
                        <Text style={labStyles.bodyStrong}>{m.name}</Text>
                        <Text style={labStyles.small}>{m.mood}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={{ marginTop: 6 }}>
                  <ToggleRow icon="sound" title="Lower music when I talk" body="Keeps your voice on top" value={duck} onChange={setDuck} />
                </View>
              </GlassCard>
            </View>
          )}
          {tab === 'captions' && (
            <GlassCard strong radius={22} padding={14}>
              <Text style={labStyles.bodyStrong}>Caption style</Text>
              <Text style={labStyles.small}>{usual ? 'Pop is your best style lately (1.6× your usual watch time)' : 'Tap to try them on the preview'}</Text>
              <View style={[styles.capGrid]}>
                {CAPTION_STYLES.map((c) => {
                  const on = capStyle === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        tick();
                        setCapStyle(c.id);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      style={[styles.capTile, on && styles.pickOn, pointer]}
                    >
                      <Text style={labStyles.bodyStrong}>{c.name}</Text>
                      <Text style={labStyles.small}>{c.hint}</Text>
                      {usual && c.id === 'pop' && <Chip label="YOUR BEST" tone="green" />}
                    </Pressable>
                  );
                })}
              </View>
              <ToggleRow icon="spark" title="Highlight key words" body="Colour on the words that matter" value={keywords} onChange={setKeywords} />
            </GlassCard>
          )}
          {tab === 'sound' && (
            <GlassCard strong radius={22} padding={6}>
              <ToggleRow icon="sound" title="Studio Sound" body="Removes echo, hum and background noise" value={studio} onChange={setStudio} />
              <Pressable onPress={() => onOpen?.('studio-sound')} accessibilityRole="button" style={[styles.toggleRow, pointer]}>
                <IconBubble name="sound" size={36} />
                <View style={styles.flex}>
                  <Text style={labStyles.bodyStrong}>Fine-tune the sound</Text>
                  <Text style={labStyles.small}>Hear before and after, choose how strong</Text>
                </View>
                <LabIcon name="arrow" size={18} />
              </Pressable>
            </GlassCard>
          )}
        </Animated.View>
      </Animated.View>

      {/* Save */}
      <Animated.View entering={enter(3)}>
        <SectionTitle title="Save" />
        {isPro ? (
          <GlassCard strong radius={22} padding={16}>
            <AllowanceRow label="Editing minutes" used={u.editUsed} limit={u.plan.editMin} />
            <Text style={[labStyles.small, { marginTop: 8 }]}>This edit uses 1 minute.</Text>
            <View style={{ marginTop: 12, gap: 10 }}>
              {saved ? (
                <Animated.View entering={FadeIn.duration(220)} style={{ gap: 10 }}>
                  <View style={[labStyles.row, styles.savedRow]}>
                    <LabIcon name="check" size={16} color={ds.green} />
                    <Text style={[labStyles.bodyStrong, { color: ds.green }]}>Saved</Text>
                  </View>
                  <AppButton title="Check it with Viral Coach" variant="outline" onPress={() => onOpen?.('viral-coach')} />
                  <AppButton title="Continue to post" onPress={() => onOpen?.('composer')} />
                </Animated.View>
              ) : (
                <AppButton title="Save edit" onPress={save} />
              )}
            </View>
          </GlassCard>
        ) : (
          <UpgradeCard
            title="Saving edits starts on Creator"
            body="You can try every switch here for free. To save the video, Creator gives 30 editing minutes a month, Autopilot 60."
            onUpgrade={upgrade}
          />
        )}
      </Animated.View>
    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  preview: { alignSelf: 'center', width: '100%', maxWidth: 300 },
  previewChips: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', gap: 6, flexWrap: 'wrap', right: 60 },
  timeline: { height: 24, borderRadius: 6, marginTop: 12, backgroundColor: 'rgba(23, 20, 32, 0.06)', overflow: 'hidden' },
  cut: { position: 'absolute', top: 0, bottom: 0 },
  cutSilence: { backgroundColor: 'rgba(91, 62, 232, 0.35)' },
  cutUm: { backgroundColor: ds.purple },
  cutGone: { backgroundColor: 'rgba(23, 20, 32, 0.0)', borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(23, 20, 32, 0.25)' },
  legend: { width: 8, height: 8, borderRadius: 2 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 12 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, marginTop: 8, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  pickOn: { borderColor: ds.ink },
  pickTime: { fontSize: 12.5, fontWeight: '600', color: ds.text3, width: 40, fontVariant: ['tabular-nums'] },
  tickBox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.25)', alignItems: 'center', justifyContent: 'center' },
  tickBoxOn: { backgroundColor: ds.ink, borderColor: ds.ink },
  music: { flexBasis: '30%', flexGrow: 1, gap: 4, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  capGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 },
  capTile: { flexBasis: '30%', flexGrow: 1, gap: 4, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  savedRow: { paddingVertical: 4 },
});
