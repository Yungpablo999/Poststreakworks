import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassCard } from '../components/glass/GlassCard';
import { LabIcon, LabPage, VideoFrame, enter, pointer, tick, useCheckout, type LabScreenProps } from '../components/videolab/LabKit';
import { CHECK_ITEMS, CHECK_POST, HOOK_BATTLES, RECEIPTS, usage, type CheckItem } from '../config/videoLab';
import { ds, goldTokens } from '../theme/colors';

// Viral Coach. Calm and editorial: the app's light glass surfaces, big quiet
// numbers, hairlines, one accent colour. It feels alive through interaction
// (a score that moves when you apply a fix, a prediction that reveals) rather
// than decoration. It compares with the creator's own posts and never promises
// views.
//   Check     — before posting: score the video, apply fixes
//   Receipts  — after posting: how it did against your usual
//   Battles   — two hooks tested on Instagram Trial Reels; predict the winner

type Tab = 'check' | 'receipts' | 'battles';
const USUAL = 68;
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const soft = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
};

function verdict(score: number) {
  if (score >= 80) return 'Ready to post';
  if (score >= 65) return 'Almost there';
  return 'Needs work';
}

// ─── Small motion pieces ────────────────────────────────────────────────────
/** A number that glides to its value */
function useGlide(target: number, ms = 900, from = target) {
  const [shown, setShown] = useState(from);
  const prev = useRef(from);
  useEffect(() => {
    const start = prev.current;
    const t0 = Date.now();
    const id = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      setShown(start + (target - start) * (1 - Math.pow(1 - k, 4)));
      if (k >= 1) {
        clearInterval(id);
        prev.current = target;
      }
    }, 16);
    return () => clearInterval(id);
  }, [target, ms]);
  return shown;
}

/** Thin bar that eases to its value */
function Line({ value, color = ds.purple, delay = 0, height = 4 }: { value: number; color?: string; delay?: number; height?: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withDelay(delay, withTiming(value, { duration: 800, easing: ease }));
  }, [value, delay, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={[styles.lineTrack, { height, borderRadius: height }]}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: color }, style]} />
    </View>
  );
}

/** One thin ring, one colour */
function Ring({ score, size = 132 }: { score: number; size?: number }) {
  const shown = useGlide(score, 1100, 0);
  const stroke = 5;
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(23, 20, 32, 0.07)" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={ds.purple}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(c * shown) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text style={styles.ringNum}>{Math.round(shown)}</Text>
      <Text style={styles.ringOf}>of 100</Text>
    </View>
  );
}

/** Slim progress line used while a video is being read */
function Sweep() {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false);
  }, [x]);
  const style = useAnimatedStyle(() => ({ left: `${-30 + x.value * 130}%` }));
  return (
    <View style={styles.sweepTrack}>
      <Animated.View style={[styles.sweepBar, style]} />
    </View>
  );
}

function Dot() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 1100 }), -1, true);
  }, [t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * t.value }));
  return <Animated.View style={[styles.liveDot, style]} />;
}

function Label({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={styles.labelRow}>
      <Text style={styles.label}>{children}</Text>
      {right}
    </View>
  );
}

function Locked({ title, body, onUnlock }: { title: string; body: string; onUnlock: () => void }) {
  return (
    <GlassCard strong radius={24} padding={22} style={{ marginTop: 20 }}>
      <View style={styles.lockMark}>
        <LabIcon name="lock" size={15} color={goldTokens.dark} />
      </View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      <View style={{ marginTop: 18 }}>
        <AppButton title="Unlock from $9.99/mo" variant="gold" onPress={onUnlock} />
      </View>
    </GlassCard>
  );
}

// ─── Check ──────────────────────────────────────────────────────────────────
const READING = ['Reading the first 3 seconds', 'Timing the cuts', 'Checking captions', 'Comparing with your best posts'];

function FactorRow({ item, applied, onApply, index, last }: { item: CheckItem; applied: boolean; onApply: () => void; index: number; last: boolean }) {
  const value = applied ? item.fixed : item.score;
  const shown = useGlide(value, 700);
  return (
    <Animated.View entering={FadeIn.delay(index * 70).duration(400)} style={[styles.factor, !last && styles.hair]}>
      <View style={styles.factorTop}>
        <Text style={styles.factorName}>{item.label}</Text>
        <Text style={[styles.factorNum, applied && { color: ds.green }]}>{Math.round(shown)}</Text>
      </View>
      <Line value={value} color={applied ? ds.greenFill : ds.purple} delay={index * 70} />
      {applied ? (
        <Animated.View entering={FadeIn.duration(300)} style={styles.appliedRow}>
          <LabIcon name="check" size={12} color={ds.green} />
          <Text style={styles.appliedText}>Applied · +{item.fixed - item.score}</Text>
        </Animated.View>
      ) : (
        <>
          <Text style={styles.note}>{item.verdict}</Text>
          <View style={styles.fixRow}>
            <Text style={styles.fix}>{item.fix}</Text>
            <Pressable onPress={onApply} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Apply fix for ${item.label}`} style={({ pressed }) => [styles.apply, pressed && { opacity: 0.6 }, pointer]}>
              <Text style={styles.applyText}>Apply</Text>
            </Pressable>
          </View>
        </>
      )}
    </Animated.View>
  );
}

function CheckTab({ isPro, isNew, onOpen, onUpgrade }: { isPro: boolean; isNew: boolean; onOpen: LabScreenProps['onOpen']; onUpgrade: () => void }) {
  const [phase, setPhase] = useState<'idle' | 'reading' | 'done'>('idle');
  const [step, setStep] = useState(0);
  const [applied, setApplied] = useState<string[]>([]);
  const demo = !isPro;

  useEffect(() => {
    if (phase !== 'reading') return;
    if (step >= READING.length) {
      setPhase('done');
      soft();
      return;
    }
    const t = setTimeout(() => setStep((s) => s + 1), 700);
    return () => clearTimeout(t);
  }, [phase, step]);

  const start = () => {
    tick();
    setStep(0);
    setApplied([]);
    setPhase('reading');
  };
  const apply = (ids: string[]) => {
    soft();
    setApplied((cur) => Array.from(new Set([...cur, ...ids])));
  };

  const total = Math.round(CHECK_ITEMS.reduce((s, i) => s + (applied.includes(i.id) ? i.fixed : i.score), 0) / CHECK_ITEMS.length);
  const diff = total - USUAL;
  const allApplied = applied.length === CHECK_ITEMS.length;

  return (
    <View>
      <GlassCard strong radius={24} padding={18} style={{ marginTop: 20 }}>
        <View style={styles.videoRow}>
          <View style={{ width: 96 }}>
            <VideoFrame frame={2} seconds={CHECK_POST.length} height={150} />
          </View>
          <View style={styles.flex}>
            {phase === 'done' ? (
              <Animated.View entering={FadeIn.duration(400)} style={styles.scoreBlock}>
                <Ring score={total} size={112} />
                <View style={styles.verdictBox}>
                  <Text style={styles.verdict}>{verdict(total)}</Text>
                  <Text style={styles.small}>
                    {demo
                      ? `Sample creator’s usual: ${USUAL}`
                      : isNew
                        ? 'Your usual shows after 3 posts'
                        : diff === 0
                          ? `Same as your usual (${USUAL})`
                          : diff > 0
                          ? `+${diff} on your usual (${USUAL})`
                          : `${diff} on your usual (${USUAL})`}
                  </Text>
                </View>
              </Animated.View>
            ) : (
              <>
                <Text style={styles.eyebrow}>{demo ? 'Sample video' : isNew ? 'Your draft' : 'Ready to post'}</Text>
                <Text style={styles.cardTitle}>{CHECK_POST.title}</Text>
                <Text style={styles.small}>
                  {CHECK_POST.platform} · {CHECK_POST.length} seconds
                </Text>
                {phase === 'reading' && (
                  <Animated.View entering={FadeIn.duration(250)} style={{ marginTop: 16 }}>
                    <Sweep />
                    <Animated.Text key={step} entering={FadeIn.duration(250)} style={styles.readingText}>
                      {READING[Math.min(step, READING.length - 1)]}…
                    </Animated.Text>
                  </Animated.View>
                )}
              </>
            )}
          </View>
        </View>
        {phase === 'idle' && (
          <View style={{ marginTop: 18 }}>
            <AppButton title={demo ? 'Score the sample' : 'Score this video'} onPress={start} />
          </View>
        )}
      </GlassCard>

      {phase === 'done' && (
        <Animated.View entering={FadeIn.duration(400)}>
          <Label
            right={
              !allApplied ? (
                <Pressable onPress={() => apply(CHECK_ITEMS.map((i) => i.id))} hitSlop={8} accessibilityRole="button" style={pointer}>
                  <Text style={styles.link}>Apply all</Text>
                </Pressable>
              ) : undefined
            }
          >
            What to change
          </Label>
          <GlassCard strong radius={24} padding={0}>
            {CHECK_ITEMS.map((it, i) => (
              <FactorRow key={it.id} item={it} index={i} last={i === CHECK_ITEMS.length - 1} applied={applied.includes(it.id)} onApply={() => apply([it.id])} />
            ))}
          </GlassCard>

          {allApplied && (
            <Animated.View entering={FadeIn.duration(450)}>
              <GlassCard strong radius={24} padding={20} style={{ marginTop: 14 }}>
                <Text style={styles.cardTitle}>{demo ? 'That’s the idea' : 'Looking strong'}</Text>
                <Text style={styles.body}>
                  {demo
                    ? 'On a paid plan this runs on your own videos, against your own usual.'
                    : `Scored ${total}, above your usual of ${USUAL}. Better odds, never a promise.`}
                </Text>
                <View style={{ marginTop: 16 }}>
                  {demo ? <AppButton title="Unlock from $9.99/mo" variant="gold" onPress={onUpgrade} /> : <AppButton title="Continue to post" onPress={() => onOpen?.('composer')} />}
                </View>
              </GlassCard>
            </Animated.View>
          )}

          <Pressable onPress={start} accessibilityRole="button" style={[styles.again, pointer]}>
            <Text style={styles.link}>Score again</Text>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

// ─── Receipts ───────────────────────────────────────────────────────────────
const HISTORY = [0.8, 1.1, 0.6, 1.3, 0.9, 1.4, 1.0, 2.1];

function Column({ h, i, last }: { h: number; i: number; last: boolean }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(i * 60, withTiming(Math.min(100, h * 45), { duration: 800, easing: ease }));
  }, [h, i, v]);
  const style = useAnimatedStyle(() => ({ height: `${v.value}%` }));
  return (
    <View style={styles.col}>
      <Animated.View style={[styles.colBar, { backgroundColor: last ? ds.purple : h >= 1 ? 'rgba(91, 62, 232, 0.35)' : 'rgba(23, 20, 32, 0.10)' }, style]} />
    </View>
  );
}

function ReceiptsTab({ isNew, onOpen }: { isNew: boolean; onOpen: LabScreenProps['onOpen'] }) {
  const [open, setOpen] = useState<string | null>(null);
  const times = useGlide(2.1, 1300, 0);
  if (isNew)
    return (
      <GlassCard strong radius={24} padding={22} style={{ marginTop: 20 }}>
        <Text style={styles.cardTitle}>Your results will show here</Text>
        <Text style={styles.body}>After 3 posts, each one is compared with your own usual, with the reason it did well or didn’t.</Text>
        <View style={styles.steps}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.stepTick} />
          ))}
          <Text style={styles.small}>0 of 3 posts</Text>
        </View>
        <AppButton title="Create a post" onPress={() => onOpen?.('composer')} />
      </GlassCard>
    );
  return (
    <View>
      <GlassCard strong radius={24} padding={22} style={{ marginTop: 20 }}>
        <Text style={styles.eyebrow}>Last post</Text>
        <View style={styles.bigRow}>
          <Text style={styles.bigNum}>{times.toFixed(1)}×</Text>
          <Text style={styles.bigUnit}>your usual</Text>
        </View>
        <Text style={styles.small}>“3 creator mistakes I stopped making” · 18.4K views</Text>
        <View style={styles.chart}>
          <View style={styles.usual} />
          {HISTORY.map((h, i) => (
            <Column key={i} h={h} i={i} last={i === HISTORY.length - 1} />
          ))}
        </View>
        <View style={styles.chartFoot}>
          <Text style={styles.tiny}>8 posts ago</Text>
          <Text style={styles.tiny}>— your usual</Text>
          <Text style={styles.tiny}>Latest</Text>
        </View>
      </GlassCard>

      <Label>Recent posts</Label>
      <GlassCard strong radius={24} padding={0}>
        {RECEIPTS.map((r, i) => {
          const isOpen = open === r.id;
          const up = r.times >= 1;
          return (
            <View key={r.id} style={i < RECEIPTS.length - 1 && styles.hair}>
              <Pressable
                onPress={() => {
                  tick();
                  setOpen(isOpen ? null : r.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                style={[styles.post, pointer]}
              >
                <Text style={[styles.postTimes, { color: up ? ds.ink : ds.text3 }]}>{r.times.toFixed(1)}×</Text>
                <View style={styles.flex}>
                  <Text style={styles.postTitle} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text style={styles.small}>
                    {r.platform} · {r.views} views
                  </Text>
                </View>
                <Text style={styles.chev}>{isOpen ? '−' : '+'}</Text>
              </Pressable>
              {isOpen && (
                <Animated.View entering={FadeIn.duration(250)} style={styles.postMore}>
                  <Text style={styles.body}>{r.why}</Text>
                  <Pressable onPress={() => onOpen?.(up ? 'clip-maker' : 'composer')} accessibilityRole="button" style={[{ marginTop: 10 }, pointer]}>
                    <Text style={styles.link}>{up ? 'Make more like this' : 'Try again with a stronger hook'}</Text>
                  </Pressable>
                </Animated.View>
              )}
            </View>
          );
        })}
      </GlassCard>

      <Label>What works for your audience</Label>
      <GlassCard strong radius={24} padding={0}>
        {[
          ['Openers', 'A question in the first line'],
          ['Length', '30 to 40 seconds'],
          ['Timing', 'Evenings, about 1.5× mornings'],
          ['Captions', 'Large, bold words'],
        ].map(([k, v], i, arr) => (
          <View key={k} style={[styles.learnRow, i < arr.length - 1 && styles.hair]}>
            <Text style={styles.learnKey}>{k}</Text>
            <Text style={styles.learnVal}>{v}</Text>
          </View>
        ))}
      </GlassCard>
    </View>
  );
}

// ─── Battles ────────────────────────────────────────────────────────────────
function BattlesTab({ isNew, testsUsed, testsLimit }: { isNew: boolean; testsUsed: number; testsLimit: number }) {
  const [pick, setPick] = useState<Record<string, 'a' | 'b'>>({});
  const battles = isNew ? HOOK_BATTLES.slice(0, 1).map((b) => ({ ...b, status: 'live' as const, winner: null })) : HOOK_BATTLES;
  return (
    <View>
      <Label right={<Text style={styles.small}>{Math.max(0, testsLimit - testsUsed)} of {testsLimit} left</Text>}>Hook tests</Label>
      <View style={{ gap: 14 }}>
        {battles.map((b) => {
          const p = pick[b.id];
          const done = b.status === 'done';
          const shown = !!p && done;
          return (
            <GlassCard key={b.id} strong radius={24} padding={20}>
              <View style={styles.battleTop}>
                <Text style={styles.eyebrow}>{b.topic}</Text>
                {done ? (
                  <Text style={styles.small}>Finished</Text>
                ) : (
                  <View style={styles.liveRow}>
                    <Dot />
                    <Text style={styles.small}>Testing · 2h left</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.small, { marginTop: 4 }]}>{p ? (done ? 'Results' : 'Your prediction is in') : 'Which opening keeps more people watching?'}</Text>
              {(['a', 'b'] as const).map((side) => {
                const pct = parseInt(side === 'a' ? b.aWatch : b.bWatch, 10) || 0;
                const won = shown && b.winner === side;
                const mine = p === side;
                return (
                  <Pressable
                    key={side}
                    disabled={!!p}
                    onPress={() => {
                      soft();
                      setPick((cur) => ({ ...cur, [b.id]: side }));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Option ${side.toUpperCase()}: ${b[side]}`}
                    style={({ pressed }) => [styles.option, mine && styles.optionMine, pressed && { opacity: 0.7 }, pointer]}
                  >
                    <View style={styles.optionTop}>
                      <Text style={[styles.optionKey, mine && { color: ds.purple }]}>{side.toUpperCase()}</Text>
                      <Text style={styles.optionText}>{b[side]}</Text>
                      {shown && <Text style={[styles.optionPct, won && { color: ds.ink }]}>{pct}%</Text>}
                    </View>
                    {shown && (
                      <View style={{ marginTop: 10, marginLeft: 26 }}>
                        <Line value={pct} color={won ? ds.purple : 'rgba(23, 20, 32, 0.18)'} height={3} />
                      </View>
                    )}
                    {(mine || won) && (
                      <Text style={[styles.optionTag, { marginLeft: 26 }]}>
                        {won && mine ? 'Your pick · Winner' : won ? 'Winner' : 'Your pick'}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
              {shown && (
                <Animated.Text entering={FadeIn.delay(400).duration(400)} style={[styles.body, { marginTop: 14 }]}>
                  {p === b.winner ? 'Good read. ' : ''}
                  Option {b.winner?.toUpperCase()} kept {(b.winner as string) === 'a' ? b.aWatch : b.bWatch} watching past 3 seconds. We’ll use it on the main post.
                </Animated.Text>
              )}
            </GlassCard>
          );
        })}
      </View>
      <Text style={[styles.small, { textAlign: 'center', marginTop: 14 }]}>Tested as Instagram Trial Reels, shown only to people who don’t follow you.</Text>
      <View style={{ marginTop: 14 }}>
        <AppButton title="New hook test" variant="outline" onPress={tick} />
      </View>
    </View>
  );
}

// ─── Screen ─────────────────────────────────────────────────────────────────
const TABS: { id: Tab; label: string }[] = [
  { id: 'check', label: 'Check' },
  { id: 'receipts', label: 'Results' },
  { id: 'battles', label: 'Hook tests' },
];

function Tabs({ value, onChange, locked }: { value: Tab; onChange: (t: Tab) => void; locked: (t: Tab) => boolean }) {
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  const idx = TABS.findIndex((t) => t.id === value);
  const cell = w / TABS.length;
  useEffect(() => {
    x.value = withTiming(idx * cell, { duration: 320, easing: ease });
  }, [idx, cell, x]);
  const ink = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={styles.tabs} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.id === value;
        return (
          <Pressable
            key={t.id}
            onPress={() => {
              tick();
              onChange(t.id);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.tab, pointer]}
          >
            <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
            {locked(t.id) && <LabIcon name="lock" size={11} color={ds.text3} />}
          </Pressable>
        );
      })}
      {w > 0 && <Animated.View style={[styles.tabInk, { width: cell }, ink]} />}
    </View>
  );
}

export function ViralCoachScreen(props: LabScreenProps) {
  const { tier, persona, onOpen } = props;
  const isPro = tier === 'pro';
  const isNew = persona === 'new';
  const u = usage(tier, persona);
  const { upgrade, modals } = useCheckout(props.onSwitchToPro);
  const [tab, setTab] = useState<Tab>('check');

  return (
    <LabPage props={props} activeTab="growth" footer={modals}>
      <Animated.View entering={enter(0)} style={styles.head}>
        <View style={styles.headTop}>
          <Text style={styles.eyebrow}>Viral Coach</Text>
          <Text style={[styles.eyebrow, { color: isPro ? goldTokens.dark : ds.text3 }]}>{isPro ? 'Pro' : 'Free preview'}</Text>
        </View>
        <Text style={styles.title}>{isNew ? 'Know before you post' : isPro ? 'Your last post did 2.1× your usual' : 'Know before you post'}</Text>
        <Text style={styles.lead}>
          {isPro && !isNew
            ? `${Math.max(0, u.plan.coachScans - u.scansUsed)} checks left this month.`
            : 'A score for your video, what to change, and how it did after.'}
        </Text>
      </Animated.View>

      <Tabs value={tab} onChange={setTab} locked={(t) => !isPro && t !== 'check'} />

      <Animated.View key={`${tab}-${tier}-${persona}`} entering={FadeIn.duration(300)}>
        {tab === 'check' && <CheckTab isPro={isPro} isNew={isNew} onOpen={onOpen} onUpgrade={upgrade} />}
        {tab === 'receipts' &&
          (isPro ? <ReceiptsTab isNew={isNew} onOpen={onOpen} /> : <Locked title="Results start on Creator" body="See how each post did against your own usual, and why." onUnlock={upgrade} />)}
        {tab === 'battles' &&
          (isPro ? (
            <BattlesTab isNew={isNew} testsUsed={u.testsUsed} testsLimit={u.plan.hookTests} />
          ) : (
            <Locked title="Hook tests start on Autopilot" body="Test two openings on real viewers before you post. 20 tests a month." onUnlock={upgrade} />
          ))}
      </Animated.View>

      <Text style={styles.footnote}>Scores compare with your own posts. No one can promise views; this improves your odds.</Text>
    </LabPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hair: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.10)' },

  head: { paddingTop: 8, paddingHorizontal: 2 },
  headTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { fontSize: 11.5, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: ds.text3 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -1, color: ds.ink, marginTop: 10 },
  lead: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 8 },

  tabs: { flexDirection: 'row', marginTop: 24, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.14)' },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 42 },
  tabText: { fontSize: 14, fontWeight: '600', color: ds.text3 },
  tabTextOn: { color: ds.ink },
  tabInk: { position: 'absolute', left: 0, bottom: -1, height: 2, backgroundColor: ds.ink },

  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 28, marginBottom: 12, paddingHorizontal: 2 },
  label: { fontSize: 11.5, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: ds.text3 },
  link: { fontSize: 14, fontWeight: '600', color: ds.purple },

  cardTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3, color: ds.ink, marginTop: 6 },
  body: { fontSize: 14.5, lineHeight: 21, color: ds.text2, marginTop: 6 },
  small: { fontSize: 13, lineHeight: 18, color: ds.text3, marginTop: 4 },
  tiny: { fontSize: 11, color: ds.text3 },

  videoRow: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  scoreBlock: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  ringNum: { fontSize: 40, fontWeight: '600', letterSpacing: -1.5, color: ds.ink, fontVariant: ['tabular-nums'] },
  ringOf: { fontSize: 11, color: ds.text3, marginTop: -2 },
  verdictBox: { flexGrow: 1, minWidth: 150 },
  verdict: { fontSize: 18, fontWeight: '700', letterSpacing: -0.3, color: ds.ink },
  sweepTrack: { height: 2, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(23, 20, 32, 0.08)' },
  sweepBar: { position: 'absolute', top: 0, bottom: 0, width: '30%', backgroundColor: ds.purple, borderRadius: 2 },
  readingText: { fontSize: 13, color: ds.text2, marginTop: 10 },

  lineTrack: { backgroundColor: 'rgba(23, 20, 32, 0.07)', overflow: 'hidden' },
  factor: { paddingHorizontal: 20, paddingVertical: 18 },
  factorTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 },
  factorName: { fontSize: 15, fontWeight: '600', color: ds.ink },
  factorNum: { fontSize: 20, fontWeight: '600', color: ds.ink, fontVariant: ['tabular-nums'] },
  note: { fontSize: 13.5, lineHeight: 19, color: ds.text2, marginTop: 12 },
  fixRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginTop: 8 },
  fix: { flex: 1, fontSize: 13.5, lineHeight: 19, color: ds.text3 },
  apply: { paddingHorizontal: 14, height: 32, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(91, 62, 232, 0.35)' },
  applyText: { fontSize: 13, fontWeight: '600', color: ds.purple },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  appliedText: { fontSize: 13, fontWeight: '600', color: ds.green },
  again: { alignSelf: 'center', paddingVertical: 18 },

  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 8 },
  bigNum: { fontSize: 56, lineHeight: 62, fontWeight: '600', letterSpacing: -2.5, color: ds.ink, fontVariant: ['tabular-nums'] },
  bigUnit: { fontSize: 16, color: ds.text2 },
  chart: { height: 96, flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 22 },
  col: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  colBar: { borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 2 },
  usual: { position: 'absolute', left: 0, right: 0, bottom: '45%', borderTopWidth: 1, borderColor: 'rgba(23, 20, 32, 0.25)', zIndex: 2 },
  chartFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  post: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 16 },
  postTimes: { width: 46, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  postTitle: { fontSize: 15, fontWeight: '600', color: ds.ink },
  chev: { fontSize: 20, color: ds.text3, width: 16, textAlign: 'center' },
  postMore: { paddingLeft: 82, paddingRight: 20, paddingBottom: 18, marginTop: -4 },
  learnRow: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 15, gap: 16 },
  learnKey: { width: 82, fontSize: 13.5, color: ds.text3 },
  learnVal: { flex: 1, fontSize: 14.5, fontWeight: '600', color: ds.ink },
  steps: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 18 },
  stepTick: { width: 24, height: 3, borderRadius: 2, backgroundColor: 'rgba(23, 20, 32, 0.12)' },

  battleTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ds.purple, marginTop: 4 },
  option: { marginTop: 14, paddingVertical: 14, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(23, 20, 32, 0.10)' },
  optionMine: { borderColor: 'rgba(91, 62, 232, 0.45)', backgroundColor: 'rgba(91, 62, 232, 0.03)' },
  optionTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  optionKey: { width: 14, fontSize: 13, fontWeight: '700', color: ds.text3, marginTop: 2 },
  optionText: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: ds.ink },
  optionPct: { fontSize: 16, fontWeight: '600', color: ds.text3, fontVariant: ['tabular-nums'] },
  optionTag: { fontSize: 12, fontWeight: '600', color: ds.purple, marginTop: 8 },

  lockMark: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: goldTokens.light },
  footnote: { fontSize: 12, lineHeight: 17, color: ds.text3, textAlign: 'center', marginTop: 28, paddingHorizontal: 16 },
});
