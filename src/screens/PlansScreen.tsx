import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, FadeInUp } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { Text } from '../components/ui/AppText';
import { AppButton } from '../components/ui/AppButton';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { FreeAppHeader } from '../components/FreeAppHeader';
import { BrandToast } from '../components/BrandToast';
import { usePageWidth } from '../hooks/useBreakpoint';
import type { UserProfileData } from '../components/UserProfileModal';
import {
  PURCHASE_MESSAGES,
  loadPlans,
  monthsSavedYearly,
  purchase,
  restore,
  type BillingPeriod,
  type PaidPlan,
  type Plan,
  type PlanOption,
} from '../api/purchases';
import { ds, goldTokens } from '../theme/colors';

// Plans: Creator, Autopilot, Studio, monthly or yearly. Prices come from the store (RevenueCat
// offering), never from this file. Shown only in test mode for now (PAYMENTS_TEST).

export const PLAN_COPY: Record<PaidPlan, { name: string; line: string; perks: string[] }> = {
  creator: {
    name: 'Creator',
    line: 'For posting every day',
    perks: ['600 AI credits a month', 'All six platforms', 'Unlimited scheduling'],
  },
  autopilot: {
    name: 'Autopilot',
    line: 'Ghost posts for you',
    perks: ['Everything in Creator', '2,000 AI credits a month', 'Ghost autopilot', '20 voice-overs a month'],
  },
  studio: {
    name: 'Studio',
    line: 'For high-volume creators',
    perks: ['Everything in Autopilot', '6,000 AI credits a month', '100 voice-overs a month'],
  },
};

const FEATURED: PaidPlan = 'autopilot';

export interface PlansScreenProps {
  onBack?: () => void;
  userProfile?: UserProfileData;
  /** Called after a purchase or restore changes the plan */
  onPlanChanged?: (plan: Plan) => void;
  /** Test mode: purchases are simulated (RevenueCat Test Store) */
  testMode?: boolean;
}

const tick = () => {
  if (Platform.OS !== 'web') void Haptics.selectionAsync();
};

function Tick() {
  return (
    <View style={styles.tick}>
      <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
        <Path d="M20 6L9 17l-5-5" stroke={ds.purple} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export const PlansScreen: React.FC<PlansScreenProps> = ({ onBack, userProfile, onPlanChanged, testMode = false }) => {
  const pageWidth = usePageWidth();
  const [period, setPeriod] = useState<BillingPeriod>('yearly');
  const [options, setOptions] = useState<PlanOption[] | null>(null);
  const [current, setCurrent] = useState<Plan>('free');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<PaidPlan | 'restore' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const say = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await loadPlans();
      setOptions(result.options);
      setCurrent(result.current);
    } catch {
      setError(PURCHASE_MESSAGES.notReady);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byPlan = useMemo(() => {
    const map = new Map<string, PlanOption>();
    for (const o of options ?? []) map.set(`${o.plan}_${o.period}`, o);
    return map;
  }, [options]);

  // The yearly saving, from the store prices (the same for every plan when priced alike)
  const savedMonths = useMemo(() => {
    const m = byPlan.get('creator_monthly');
    const y = byPlan.get('creator_yearly');
    return m && y ? monthsSavedYearly(m.price, y.price) : 0;
  }, [byPlan]);

  const buy = async (option: PlanOption) => {
    if (busy) return;
    tick();
    setBusy(option.plan);
    const result = await purchase(option);
    setBusy(null);
    if (result.status === 'purchased') {
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCurrent(result.plan);
      onPlanChanged?.(result.plan);
      say(`You're on ${result.plan === 'free' ? 'the free plan' : PLAN_COPY[result.plan].name}.`);
    } else if (result.status === 'failed') {
      say(result.message);
    }
  };

  const restorePurchases = async () => {
    if (busy) return;
    tick();
    setBusy('restore');
    try {
      const plan = await restore();
      setCurrent(plan);
      onPlanChanged?.(plan);
      say(plan === 'free' ? PURCHASE_MESSAGES.restoredNone : `Restored: you're on ${PLAN_COPY[plan].name}.`);
    } catch {
      say(PURCHASE_MESSAGES.notReady);
    } finally {
      setBusy(null);
    }
  };

  const enter = (d: number) => FadeInUp.delay(d).duration(450).easing(Easing.out(Easing.cubic));

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <FreeAppHeader backgroundColor="transparent" onBack={onBack} userProfile={userProfile} />
        <ScrollView contentContainerStyle={[styles.scroll, pageWidth]} showsVerticalScrollIndicator={false}>
          <Animated.View entering={enter(0)}>
            <Text style={styles.title} accessibilityRole="header">
              Choose your plan
            </Text>
            <Text style={styles.sub}>Start free, and upgrade when PostStreak is doing real work for you.</Text>
            {testMode ? (
              <View style={styles.testNote} accessibilityRole="text">
                <Text style={styles.testNoteText}>Test mode: purchases are simulated and no money is taken.</Text>
              </View>
            ) : null}
          </Animated.View>

          <Animated.View entering={enter(80)} style={styles.toggle} accessibilityRole="radiogroup">
            {(['monthly', 'yearly'] as const).map((p) => {
              const on = period === p;
              return (
                <Pressable
                  key={p}
                  onPress={() => {
                    tick();
                    setPeriod(p);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.toggleItem, on && styles.toggleOn]}
                >
                  <Text style={[styles.toggleText, on && styles.toggleTextOn]}>{p === 'monthly' ? 'Monthly' : 'Yearly'}</Text>
                  {p === 'yearly' && savedMonths > 0 ? (
                    <Text style={[styles.save, on && styles.saveOn]}>{savedMonths} months free</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </Animated.View>

          {options === null && !error ? (
            <View style={styles.center}>
              <ActivityIndicator color={ds.purple} />
            </View>
          ) : null}

          {error ? (
            <GlassCard strong radius={22} padding={18} style={styles.card}>
              <Text style={styles.errorText}>{error}</Text>
              <AppButton title="Try again" variant="outline" onPress={() => void load()} />
            </GlassCard>
          ) : null}

          {(options ?? []).length > 0
            ? (['creator', 'autopilot', 'studio'] as const).map((plan, i) => {
                const option = byPlan.get(`${plan}_${period}`);
                if (!option) return null;
                const copy = PLAN_COPY[plan];
                const featured = plan === FEATURED;
                const isCurrent = current === plan;
                return (
                  <Animated.View key={plan} entering={enter(140 + i * 70)}>
                    <GlassCard strong radius={26} padding={20} style={[styles.card, featured && styles.featured]}>
                      <View style={styles.cardHead}>
                        <View style={styles.flex}>
                          <Text style={styles.planName}>{copy.name}</Text>
                          <Text style={styles.planLine}>{copy.line}</Text>
                        </View>
                        {isCurrent ? (
                          <View style={styles.currentChip}>
                            <Text style={styles.currentChipText}>YOUR PLAN</Text>
                          </View>
                        ) : featured ? (
                          <View style={styles.featuredChip}>
                            <Text style={styles.featuredChipText}>MOST POPULAR</Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.priceRow}>
                        <Text style={styles.price}>{option.priceString}</Text>
                        <Text style={styles.per}>{period === 'monthly' ? 'a month' : 'a year'}</Text>
                      </View>
                      <View style={styles.perks}>
                        {copy.perks.map((perk) => (
                          <View key={perk} style={styles.perk}>
                            <Tick />
                            <Text style={styles.perkText}>{perk}</Text>
                          </View>
                        ))}
                      </View>
                      <AppButton
                        title={isCurrent ? 'Your current plan' : busy === plan ? 'Opening…' : `Choose ${copy.name}`}
                        variant={featured ? 'primary' : 'outline'}
                        size="lg"
                        disabled={isCurrent || busy !== null}
                        onPress={() => void buy(option)}
                        accessibilityLabel={`Choose ${copy.name}, ${option.priceString} ${period === 'monthly' ? 'a month' : 'a year'}`}
                      />
                    </GlassCard>
                  </Animated.View>
                );
              })
            : null}

          <Pressable
            onPress={() => void restorePurchases()}
            disabled={busy !== null}
            accessibilityRole="button"
            style={styles.restore}
          >
            <Text style={styles.restoreText}>{busy === 'restore' ? 'Restoring…' : 'Restore purchases'}</Text>
          </Pressable>
          <Text style={styles.legal}>
            Plans renew automatically until you cancel. Cancel any time in your {Platform.OS === 'android' ? 'Google Play' : 'App Store'} subscriptions,
            and you keep your plan until the end of the period you paid for.
          </Text>
        </ScrollView>
      </SafeAreaView>
      <BrandToast message={toast} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 130, width: '100%', maxWidth: 560, alignSelf: 'center' },
  center: { paddingVertical: 40, alignItems: 'center' },
  title: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -1, color: ds.ink, marginTop: 6 },
  sub: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 8 },
  testNote: { marginTop: 14, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: ds.lavenderSoft, borderWidth: 1, borderColor: ds.lavender },
  testNoteText: { fontSize: 13, lineHeight: 18, color: ds.purple, fontWeight: '600' },

  toggle: { flexDirection: 'row', marginTop: 20, marginBottom: 6, padding: 4, borderRadius: 999, backgroundColor: ds.cream, alignSelf: 'flex-start' },
  toggleItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 38, borderRadius: 999 },
  toggleOn: { backgroundColor: ds.surface },
  toggleText: { fontSize: 14, fontWeight: '700', color: ds.text3 },
  toggleTextOn: { color: ds.ink },
  save: { fontSize: 12, fontWeight: '700', color: ds.text3 },
  saveOn: { color: ds.green },

  card: { marginTop: 14 },
  featured: { borderWidth: 1.5, borderColor: ds.purple },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  planName: { fontSize: 20, fontWeight: '800', color: ds.ink, letterSpacing: -0.3 },
  planLine: { fontSize: 14, color: ds.text2, marginTop: 2 },
  featuredChip: { paddingHorizontal: 9, height: 24, justifyContent: 'center', borderRadius: 999, backgroundColor: ds.lavender },
  featuredChipText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: ds.purple },
  currentChip: { paddingHorizontal: 9, height: 24, justifyContent: 'center', borderRadius: 999, backgroundColor: goldTokens.light },
  currentChipText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: goldTokens.dark },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 14 },
  price: { fontSize: 34, lineHeight: 40, fontWeight: '800', color: ds.ink, letterSpacing: -1.2 },
  per: { fontSize: 14, fontWeight: '600', color: ds.text3 },
  perks: { marginTop: 12, marginBottom: 18, gap: 9 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  perkText: { fontSize: 15, color: ds.ink, flexShrink: 1 },
  tick: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: ds.lavender },

  errorText: { fontSize: 15, lineHeight: 22, color: ds.ink, marginBottom: 14 },
  restore: { alignSelf: 'center', paddingVertical: 14, marginTop: 10 },
  restoreText: { fontSize: 15, fontWeight: '700', color: ds.purple },
  legal: { fontSize: 12, lineHeight: 18, color: ds.text3, textAlign: 'center', marginTop: 2 },
});
