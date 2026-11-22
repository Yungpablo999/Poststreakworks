import { react } from '../mascot/mascot';
import React, { useEffect, useRef, useState } from 'react';
import { usePageWidth } from '../hooks/useBreakpoint';
import { View, ScrollView, Pressable, StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from '../components/SafeArea';
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { FitLines } from '../components/ui/FitLines';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { JarvisOrb } from '../components/JarvisOrb';
import { FreeAppHeader } from '../components/FreeAppHeader';
import { FloatingTabBar, TabType } from '../components/FloatingTabBar';
import { UserProfileModal, UserProfileData } from '../components/UserProfileModal';
import { AnimatedCompletionModal } from '../components/AnimatedCompletionModal';
import { DESIGN_MODE } from '../config/designMode';
import { FOUNDING_PRICE, FREE_SUMMARY, PACKS_NOTE, PLANS, usd, yearlySaving, type Billing } from '../config/plans';
import { ds, goldTokens } from '../theme/colors';

// Jarvis Pro, for free creators. Light glass like the rest of the app; gold
// only marks Pro. One upgrade button (in the plan card); the hero's button
// just scrolls to it. Free vs Pro is a switch, not a put-down of the free plan.
// Stage 1 features only.

const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;
const smooth = { duration: 260, easing: Easing.out(Easing.cubic) };
const tick = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};

// ─── Content ────────────────────────────────────────────────────────────────
const BRIEF = [
  {
    id: 'hook',
    title: 'Write the hook',
    detail: '“3 creator mistakes that quietly slow your growth.” Jarvis drafts it in your style.',
  },
  {
    id: 'time',
    title: 'Post at 7:30 PM',
    detail: 'That’s when your audience is most active on TikTok this week.',
  },
  {
    id: 'versions',
    title: 'Make 3 script versions',
    detail: 'Try a funny, a calm and a bold take, then keep the one that sounds like you.',
  },
];

const COMPARE: { feature: string; free: string; pro: string }[] = [
  { feature: 'Apps connected', free: '3 of your choice', pro: 'All 6' },
  { feature: 'Posts', free: '1 a day', pro: 'Unlimited' },
  { feature: 'AI credits', free: '5 a day', pro: '800 to 6,000 a month' },
  { feature: 'Voice-overs', free: '3 a month', pro: '20 to 150 a month, in your own voice' },
  { feature: 'Video Lab (clipping, editing)', free: 'Not included', pro: '30 to 300 minutes a month' },
  { feature: 'Posting', free: 'Get posts ready', pro: 'Ghost posts for you (Autopilot and Studio)' },
];


const FAQ = [
  {
    q: 'What is Jarvis Pro?',
    a: 'Jarvis looks at how your posts do and tells you what to post next, when to post it, and how to open it. Pro gives you that every day, plus the tools to make it faster.',
  },
  {
    q: 'Do I lose anything on the free plan?',
    a: 'No. Everything you use now stays free. Creator, Autopilot and Studio add more on top.',
  },
  {
    q: 'Can I cancel any time?',
    a: 'Yes. Cancel from your profile whenever you like, and you keep Pro until the end of the month you paid for.',
  },
  {
    q: 'Is Voice Studio included?',
    a: 'Every plan gets voice-overs, Free included. Creator and up can clone your own voice, so every voice-over sounds like you.',
  },
];

// ─── Pieces ─────────────────────────────────────────────────────────────────
function GoldGlow({ size = 240, style }: { size?: number; style?: object }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce) t.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduce, t]);
  const anim = useAnimatedStyle(() => ({ opacity: 0.6 + 0.4 * t.value, transform: [{ scale: 0.94 + 0.08 * t.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute' }, style, anim]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id="jpGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={ds.gold} stopOpacity={0.28} />
            <Stop offset="100%" stopColor={ds.gold} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#jpGlow)" />
      </Svg>
    </Animated.View>
  );
}

function Chevron({ open }: { open: boolean }) {
  const r = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    r.value = withTiming(open ? 1 : 0, smooth);
  }, [open, r]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value * 180}deg` }] }));
  return (
    <Animated.View style={style}>
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
        <Path d="M6 9l6 6 6-6" stroke={ds.purple} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}

function BillingSwitch({ value, onChange }: { value: Billing; onChange: (v: Billing) => void }) {
  const [w, setW] = useState(0);
  const cell = w / 2;
  const x = useSharedValue(0);
  useEffect(() => {
    if (cell > 0) x.value = withTiming(value === 'yearly' ? cell : 0, smooth);
  }, [value, cell, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      style={styles.switchTrack}
      accessibilityRole="tablist"
      onLayout={(e) => {
        const nw = e.nativeEvent.layout.width - 8;
        if (Math.abs(nw - w) > 1) {
          setW(nw);
          x.value = value === 'yearly' ? nw / 2 : 0;
        }
      }}
    >
      {cell > 0 && <Animated.View pointerEvents="none" style={[styles.switchPill, { width: cell }, pill]} />}
      {(['monthly', 'yearly'] as const).map((id) => {
        const on = id === value;
        return (
          <Pressable
            key={id}
            onPress={() => {
              tick();
              onChange(id);
            }}
            style={[styles.switchCell, pointer]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.switchText, on && styles.switchTextOn]}>{id === 'monthly' ? 'Monthly' : 'Yearly · save up to 25%'}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function PlanSwitch({ value, onChange }: { value: 'free' | 'pro'; onChange: (v: 'free' | 'pro') => void }) {
  const [w, setW] = useState(0);
  const cell = w / 2;
  const x = useSharedValue(0);
  useEffect(() => {
    if (cell > 0) x.value = withTiming(value === 'pro' ? cell : 0, smooth);
  }, [value, cell, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      style={styles.switchTrack}
      accessibilityRole="tablist"
      onLayout={(e) => {
        const nw = e.nativeEvent.layout.width - 8;
        if (Math.abs(nw - w) > 1) {
          setW(nw);
          x.value = value === 'pro' ? nw / 2 : 0;
        }
      }}
    >
      {cell > 0 && <Animated.View pointerEvents="none" style={[styles.switchPill, value === 'pro' && styles.switchPillPro, { width: cell }, pill]} />}
      {(['free', 'pro'] as const).map((id) => {
        const on = id === value;
        return (
          <Pressable
            key={id}
            onPress={() => {
              tick();
              onChange(id);
            }}
            style={[styles.switchCell, pointer]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.switchText, on && (id === 'pro' ? styles.switchTextPro : styles.switchTextOn)]}>
              {id === 'free' ? 'Free' : 'Pro'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface JarvisProScreenProps {
  onLogout?: () => void;
  onNavigateTab?: (tab: TabType) => void;
  onBack?: () => void;
  userProfile?: UserProfileData;
  onSaveProfile?: (updated: UserProfileData) => void;
  /** Mock checkout: switch this creator to Pro. */
  onUpgraded?: () => void;
}

export const JarvisProScreen: React.FC<JarvisProScreenProps> = ({ onLogout, onNavigateTab, onBack, userProfile, onSaveProfile, onUpgraded }) => {
  const pageWidth = usePageWidth();
  const scrollRef = useRef<ScrollView>(null);
  const planY = useRef(0);
  const [showProfile, setShowProfile] = useState(false);
  const [openStep, setOpenStep] = useState<string | null>('hook');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [view, setView] = useState<'free' | 'pro'>('pro');
  const [welcome, setWelcome] = useState(false);
  const [soon, setSoon] = useState(false);

  const enter = (d: number) => FadeInUp.delay(d).duration(500).easing(Easing.out(Easing.cubic));

  const [billing, setBilling] = useState<Billing>('monthly');
  const [chosen, setChosen] = useState('Pro');
  const start = (planName = 'Pro') => {
    setChosen(planName);
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    // Real payments are not connected yet: only design mode pretends to unlock Pro.
    if (DESIGN_MODE) setWelcome(true);
    else setSoon(true);
  };

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <FreeAppHeader backgroundColor="transparent" onBack={onBack} onOpenProfile={() => setShowProfile(true)} userProfile={userProfile} />
        <ScrollView ref={scrollRef} contentContainerStyle={[styles.scroll, pageWidth]} showsVerticalScrollIndicator={false}>
          {/* Hero */}
          <Animated.View entering={enter(0)}>
            <GlassCard strong radius={28} padding={22}>
              <GoldGlow style={{ top: -110, right: -90 }} />
              <View style={styles.heroTop}>
                <JarvisOrb size={56} />
                <View style={styles.proChip}>
                  <Text style={styles.proChipText}>PRO</Text>
                </View>
              </View>
              <FitLines
                lines={['Meet', <Text key="p" style={styles.accent}>Jarvis Pro</Text>]}
                textStyle={styles.heroTitle}
                maxFontSize={38}
                align="left"
                accessibilityLabel="Meet Jarvis Pro"
              />
              <Text style={styles.heroBody}>Your partner for what to post, when to post it, and how to start it.</Text>
              <View style={styles.heroPrice}>
                <Text style={styles.heroPriceSub}>From</Text>
                <Text style={styles.heroPriceNum}>{usd(PLANS[0].monthly)}</Text>
                <Text style={styles.heroPriceSub}>a month · cancel any time</Text>
              </View>
              <View style={styles.heroCta}>
                <AppButton
                  title="See the plans"
                  variant="glass"
                  onPress={() => scrollRef.current?.scrollTo({ y: Math.max(0, planY.current - 28), animated: true })}
                />
              </View>
            </GlassCard>
          </Animated.View>

          {/* Example brief */}
          <Animated.View entering={enter(100)}>
            <View style={styles.sectionRow}>
              <Text style={styles.section}>A day with Pro</Text>
              <View style={styles.exampleChip}>
                <Text style={styles.exampleText}>Example</Text>
              </View>
            </View>
            <GlassCard strong radius={24} padding={16}>
              <View style={styles.briefHead}>
                <JarvisOrb size={30} />
                <Text style={styles.briefLead}>Your best move today: one creator-advice Reel, posted this evening.</Text>
              </View>
              <View style={styles.briefList}>
                {BRIEF.map((b, i) => {
                  const open = openStep === b.id;
                  return (
                    <Animated.View key={b.id} style={[styles.briefItem, open && styles.briefItemOpen]}>
                      <Pressable
                        onPress={() => {
                          tick();
                          setOpenStep(open ? null : b.id);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: open }}
                        style={[styles.briefRow, pointer]}
                      >
                        <View style={[styles.briefNum, open && styles.briefNumOn]}>
                          <Text style={[styles.briefNumText, open && { color: '#FFFFFF' }]}>{i + 1}</Text>
                        </View>
                        <Text style={styles.briefTitle}>{b.title}</Text>
                        <Chevron open={open} />
                      </Pressable>
                      {open && (
                        <Animated.View entering={FadeIn.duration(220)}>
                          <Text style={styles.briefDetail}>{b.detail}</Text>
                        </Animated.View>
                      )}
                    </Animated.View>
                  );
                })}
              </View>
            </GlassCard>
          </Animated.View>

          {/* Free vs Pro */}
          <Animated.View entering={enter(200)}>
            <Text style={styles.section}>Free and Pro, side by side</Text>
            <GlassCard strong radius={24} padding={16}>
              <PlanSwitch value={view} onChange={setView} />
              <View style={styles.compare}>
                {COMPARE.map((c) => (
                  <View key={c.feature} style={styles.compareRow}>
                    <Text style={styles.compareFeature}>{c.feature}</Text>
                    <Animated.View key={`${c.feature}-${view}`} entering={FadeIn.duration(220)} style={styles.compareValueWrap}>
                      {view === 'pro' && (
                        <View style={styles.goldTick}>
                          <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
                            <Path d="M20 6L9 17l-5-5" stroke={goldTokens.dark} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
                          </Svg>
                        </View>
                      )}
                      <Text style={[styles.compareValue, view === 'pro' && styles.compareValuePro, c.free === 'Not included' && view === 'free' && styles.compareValueOff]}>
                        {view === 'free' ? c.free : c.pro}
                      </Text>
                    </Animated.View>
                  </View>
                ))}
              </View>
            </GlassCard>
          </Animated.View>

          {/* Plans: Creator, Autopilot, Studio, monthly or yearly */}
          <Animated.View
            entering={enter(300)}
            onLayout={(e) => {
              planY.current = e.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.section}>Choose your plan</Text>
            <BillingSwitch value={billing} onChange={setBilling} />
            <View style={styles.plans}>
              {PLANS.map((p) => {
                const price = billing === 'monthly' ? p.monthly : p.yearly;
                return (
                  <GlassCard key={p.id} strong radius={26} padding={20} style={p.popular ? styles.planPopular : undefined}>
                    {p.popular && <GoldGlow size={200} style={{ bottom: -90, left: -70 }} />}
                    <View style={styles.planHead}>
                      <Text style={styles.planName}>{p.name}</Text>
                      {p.popular ? (
                        <View style={styles.proChip}>
                          <Text style={styles.proChipText}>MOST POPULAR</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.planFor}>{p.forWho}</Text>
                    <View style={styles.planPriceRow}>
                      <Text style={styles.planPrice}>{usd(price)}</Text>
                      <Text style={styles.planPer}>{billing === 'monthly' ? '/ month' : '/ year'}</Text>
                    </View>
                    {billing === 'yearly' ? (
                      <Text style={styles.planSave}>Save {yearlySaving(p)}% against paying monthly</Text>
                    ) : null}
                    {p.id === 'creator' && billing === 'monthly' ? (
                      <Text style={styles.planFounding}>Founding Creators: {usd(FOUNDING_PRICE)} a month for life</Text>
                    ) : null}
                    <View style={styles.planList}>
                      {p.highlights.map((h, i) => {
                        const lead = i === 0 && h.startsWith('Everything in');
                        return (
                          <View key={h} style={styles.planItem}>
                            {lead ? null : (
                              <View style={styles.goldTick}>
                                <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
                                  <Path d="M20 6L9 17l-5-5" stroke={goldTokens.dark} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
                                </Svg>
                              </View>
                            )}
                            <Text style={[styles.planItemText, lead && styles.planItemLead]}>{h}</Text>
                          </View>
                        );
                      })}
                    </View>
                    <AppButton
                      title={`Choose ${p.name}`}
                      variant={p.popular ? 'gold' : 'outline'}
                      size="lg"
                      onPress={() => start(p.name)}
                    />
                  </GlassCard>
                );
              })}
            </View>
            <Text style={styles.planNote}>Free stays free: {FREE_SUMMARY}</Text>
            <Text style={styles.planNote}>{PACKS_NOTE}</Text>
            <Text style={styles.planNote}>Cancel any time from your profile.</Text>
          </Animated.View>

          {/* FAQ */}
          <Animated.View entering={enter(400)}>
            <Text style={styles.section}>Questions</Text>
            <GlassCard radius={24} padding={6}>
              {FAQ.map((f, i) => {
                const open = openFaq === i;
                return (
                  <Animated.View key={f.q} style={[styles.faq, i < FAQ.length - 1 && styles.faqLine]}>
                    <Pressable
                      onPress={() => {
                        tick();
                        setOpenFaq(open ? null : i);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      style={[styles.faqRow, pointer]}
                    >
                      <Text style={styles.faqQ}>{f.q}</Text>
                      <Chevron open={open} />
                    </Pressable>
                    {open && (
                      <Animated.View entering={FadeIn.duration(220)}>
                        <Text style={styles.faqA}>{f.a}</Text>
                      </Animated.View>
                    )}
                  </Animated.View>
                );
              })}
            </GlassCard>
          </Animated.View>
        </ScrollView>
      </SafeAreaView>

      <FloatingTabBar activeTab="growth" onTabPress={(t) => onNavigateTab?.(t)} />

      <AnimatedCompletionModal
        visible={welcome}
        title={`Welcome to ${chosen}`}
        subtitle="Your daily brief, Voice Studio and unlimited repurposing are ready."
        badgeText="PRO UNLOCKED"
        actionText="Start exploring"
        onDismiss={() => {
          setWelcome(false);
          onUpgraded?.();
          react('pro');
        }}
      />
      <AnimatedCompletionModal
        visible={soon}
        title="Pro opens soon"
        subtitle="Paid plans aren't on sale yet. We'll let you know the moment Jarvis Pro opens."
        badgeText="COMING SOON"
        actionText="Got it"
        onDismiss={() => setSoon(false)}
      />
      <UserProfileModal visible={showProfile} onClose={() => setShowProfile(false)} onLogout={onLogout} initialProfile={userProfile} onSaveProfile={onSaveProfile} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 130, width: '100%', maxWidth: 560, alignSelf: 'center' },
  accent: { color: ds.purple },
  section: { fontSize: 17, fontWeight: '800', color: ds.ink, letterSpacing: -0.2, marginTop: 24, marginBottom: 12 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  proChip: {
    paddingHorizontal: 9,
    height: 24,
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: goldTokens.light,
    borderWidth: 1,
    borderColor: goldTokens.border,
  },
  proChipText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: goldTokens.dark },
  goldTick: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: goldTokens.light },

  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  heroTitle: { fontWeight: '800', letterSpacing: -1, color: ds.ink },
  heroBody: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 8 },
  heroPrice: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 16, flexWrap: 'wrap' },
  heroPriceNum: { fontSize: 22, fontWeight: '800', color: ds.ink, letterSpacing: -0.5 },
  heroPriceSub: { fontSize: 13, fontWeight: '600', color: ds.text3 },
  heroCta: { marginTop: 16 },

  exampleChip: { paddingHorizontal: 8, height: 22, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(23, 20, 32, 0.06)', marginTop: 12 },
  exampleText: { fontSize: 11, fontWeight: '800', color: ds.text3 },
  briefHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  briefLead: { flex: 1, fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: ds.ink },
  briefList: { gap: 8, marginTop: 14 },
  briefItem: { borderRadius: 16, padding: 12, backgroundColor: 'rgba(255, 255, 255, 0.7)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.95)' },
  briefItemOpen: { backgroundColor: ds.lavenderSoft, borderColor: ds.lavender },
  briefRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  briefNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: ds.lavender, alignItems: 'center', justifyContent: 'center' },
  briefNumOn: { backgroundColor: ds.purple },
  briefNumText: { fontSize: 12.5, fontWeight: '800', color: ds.purple },
  briefTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: ds.ink },
  briefDetail: { fontSize: 13.5, lineHeight: 19, color: ds.text2, marginTop: 8, marginLeft: 36 },

  switchTrack: { flexDirection: 'row', padding: 4, height: 46, borderRadius: 999, backgroundColor: ds.lavenderSoft, borderWidth: 1, borderColor: ds.lavender },
  switchPill: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 999, backgroundColor: ds.purple },
  switchPillPro: { backgroundColor: goldTokens.light, borderWidth: 1, borderColor: goldTokens.border },
  switchCell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  switchText: { fontSize: 14, fontWeight: '800', color: ds.text2 },
  switchTextOn: { color: '#FFFFFF' },
  switchTextPro: { color: goldTokens.dark },
  compare: { marginTop: 8 },
  compareRow: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.08)' },
  compareFeature: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3, color: ds.text3 },
  compareValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  compareValue: { flex: 1, fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: ds.ink },
  compareValuePro: { fontWeight: '800' },
  compareValueOff: { color: ds.text3 },

  planHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planName: { fontSize: 18, fontWeight: '800', color: ds.ink },
  planPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 6 },
  planPrice: { fontSize: 40, lineHeight: 46, fontWeight: '800', color: ds.ink, letterSpacing: -1.4 },
  planPer: { fontSize: 14, fontWeight: '700', color: ds.text3 },
  planList: { gap: 10, marginTop: 14, marginBottom: 18 },
  planItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  planItemText: { flex: 1, fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: ds.text2 },
  planNote: { fontSize: 12.5, color: ds.text3, textAlign: 'center', marginTop: 10 },
  plans: { gap: 14, marginTop: 14 },
  planPopular: { borderWidth: 1.5, borderColor: goldTokens.border },
  planFor: { fontSize: 13.5, lineHeight: 19, fontWeight: '600', color: ds.text3, marginTop: 4 },
  planSave: { fontSize: 12.5, fontWeight: '800', color: goldTokens.dark, marginTop: 2 },
  planFounding: { fontSize: 12.5, fontWeight: '700', color: ds.purple, marginTop: 2 },
  planItemLead: { fontWeight: '800', color: ds.ink },

  faq: { paddingHorizontal: 12 },
  faqLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(23, 20, 32, 0.08)' },
  faqRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  faqQ: { flex: 1, fontSize: 15, fontWeight: '800', color: ds.ink },
  faqA: { fontSize: 14, lineHeight: 20, color: ds.text2, paddingBottom: 14 },
});
