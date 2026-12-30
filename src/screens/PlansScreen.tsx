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
  PAID_PLANS,
  PURCHASE_MESSAGES,
  isCurrentOption,
  loadPlans,
  monthsSavedYearly,
  purchase,
  restore,
  type BillingPeriod,
  type PaidPlan,
  type Plan,
  type PlanOption,
  type StorePlan,
  type StoreSubscription,
} from '../api/purchases';
import { PLAN_NAMES } from '../config/plan';
import { openLegalPage } from '../compliance/legal';
import { STORE_NAMES, openManageSubscription, type Store } from '../compliance/subscriptions';
import { ds, goldTokens } from '../theme/colors';

// Plans: Creator, Autopilot, Studio, monthly or yearly. Prices come from the store (RevenueCat
// offering), never from this file. Only builds with PLANS_PAGE on (src/config/features.ts) show it.

// The same words as the website's price cards (PLAN_COPY in the backend's src/app/_landing/content.ts), and true only
// with what the server does: weekly credits (150, 500 and 1,500; never shown as numbers), autopilot on these plans
// (AUTOPILOT_PLAN_LIMIT_ENFORCED), and 8 creators on Studio.
export const PLAN_COPY: Record<PaidPlan, { line: string; perks: string[] }> = {
  creator: {
    line: 'For posting every day',
    perks: ['Everything in Free', 'More AI every week', 'Schedule as many posts as you like'],
  },
  autopilot: {
    line: 'Ghost writes posts for you to approve',
    perks: ['Everything in Creator', 'Over 3 times Creator’s AI', 'Ghost writes posts for you to approve'],
  },
  studio: {
    line: 'For running several creators',
    perks: ['Everything in Autopilot', '3 times Autopilot’s AI', 'Up to 8 creators on one account'],
  },
};

const FEATURED: PaidPlan = 'autopilot';

const LAPSE: Record<BillingPeriod, string> = { monthly: 'a month', yearly: 'a year' };

/** The store that sold a subscription, when it is one with a page to manage it */
const soldBy = (subscription: StoreSubscription): Store | null => {
  if (subscription.store === 'TEST_STORE') return PHONE_STORE;
  if (subscription.store === 'PLAY_STORE') return 'android';
  return subscription.store.endsWith('APP_STORE') ? 'ios' : null;
};
const PHONE_STORE: Store = Platform.OS === 'android' ? 'android' : 'ios';
const STORE = STORE_NAMES[PHONE_STORE];

const longDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export interface PlansScreenProps {
  onBack?: () => void;
  userProfile?: UserProfileData;
  /** After the store sold or restored a plan: shows it, and resolves to whether the server agrees yet */
  confirmPlan?: (plan: PaidPlan) => Promise<boolean>;
  /** Whether the website charges this account for a plan now; null when the server can't say */
  paysOnWebsite?: () => Promise<boolean | null>;
  /** Reads the plan from the server again */
  refreshPlan?: () => void;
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

export const PlansScreen: React.FC<PlansScreenProps> = ({ onBack, userProfile, confirmPlan, paysOnWebsite, refreshPlan, testMode = false }) => {
  const pageWidth = usePageWidth();
  const [period, setPeriod] = useState<BillingPeriod>('yearly');
  const [options, setOptions] = useState<PlanOption[] | null>(null);
  // What the store says; the server's plan (userProfile) fills in when the store knows of none
  const [storePlan, setStorePlan] = useState<StorePlan>({ plan: 'free', subscription: null });
  const { subscription } = storePlan;
  const current: Plan = storePlan.plan !== 'free' ? storePlan.plan : userProfile?.paidTier ?? 'free';
  const paidOnWebsite = userProfile?.webPlan === true;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<PaidPlan | 'restore' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Stays on screen until the next tap: what went wrong, or what the creator is waiting for
  const [notice, setNotice] = useState<string | null>(null);

  const say = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await loadPlans();
      setOptions(result.options);
      setStorePlan({ plan: result.current, subscription: result.subscription });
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

  // The yearly saving every plan has, from the store prices
  const savedMonths = useMemo(() => {
    const saved = PAID_PLANS.flatMap((plan) => {
      const m = byPlan.get(`${plan}_monthly`);
      const y = byPlan.get(`${plan}_yearly`);
      return m && y ? [monthsSavedYearly(m.price, y.price)] : [];
    });
    return saved.length > 0 ? Math.min(...saved) : 0;
  }, [byPlan]);
  const saving = savedMonths > 0 ? `${savedMonths} ${savedMonths === 1 ? 'month' : 'months'} free` : null;

  /** The store has given a plan: show it now, then wait for the server, which decides */
  const settle = async (plan: PaidPlan) => {
    if (!confirmPlan) return;
    setNotice('Switching on your plan…');
    const agreed = await confirmPlan(plan);
    setNotice(agreed ? null : "Your plan is being switched on. This can take a few minutes, and you don't need to buy it again.");
  };

  const buy = async (option: PlanOption) => {
    if (busy) return;
    tick();
    setNotice(null);
    setBusy(option.plan);
    // Asked now, not when the page opened: the website may have sold a plan a minute ago
    const onWebsite = paysOnWebsite ? await paysOnWebsite().catch(() => null) : false;
    if (onWebsite !== false) {
      setBusy(null);
      setNotice(onWebsite ? PURCHASE_MESSAGES.website : PURCHASE_MESSAGES.notStarted);
      return;
    }
    const result = await purchase(option);
    setBusy(null);
    if (result.status === 'cancelled') return;
    if (result.status !== 'purchased') {
      setNotice(result.message);
      return;
    }
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setStorePlan({ plan: result.plan, subscription: result.subscription });
    // Moving down starts when the paid period ends, so the store still gives the plan they have
    const samePlan = result.plan === option.plan;
    const now = (options ?? []).find((o) => isCurrentOption(o, result.subscription));
    if (result.plan !== 'free' && (!samePlan || (now && now.period !== option.period))) {
      const change = PLAN_NAMES[option.plan] + (samePlan ? ` ${option.period}` : '');
      const stay = PLAN_NAMES[result.plan] + (samePlan && now ? ` ${now.period}` : '');
      setNotice(`${STORE} has your change to ${change}. You stay on ${stay} until the change starts.`);
      return;
    }
    say(`You're on ${PLAN_NAMES[option.plan]}.`);
    await settle(option.plan);
  };

  const restorePurchases = async () => {
    if (busy) return;
    tick();
    setNotice(null);
    setBusy('restore');
    try {
      const restored = await restore();
      setStorePlan(restored);
      setBusy(null);
      if (restored.plan === 'free') {
        refreshPlan?.();
        setNotice(PURCHASE_MESSAGES.restoredNone);
        return;
      }
      say(`Restored: you're on ${PLAN_NAMES[restored.plan]}.`);
      await settle(restored.plan);
    } catch (e) {
      setBusy(null);
      setNotice(e instanceof Error ? e.message : PURCHASE_MESSAGES.restoreFailed);
    }
  };

  const manageStore = subscription ? soldBy(subscription) : userProfile?.storePlan ? PHONE_STORE : null;
  const giftedPro = current === 'free' && (userProfile?.tier === 'pro' || userProfile?.tier === 'founding');

  const enter = (d: number) => FadeInUp.delay(d).duration(450).easing(Easing.out(Easing.cubic));

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <FreeAppHeader backgroundColor="transparent" onBack={onBack} userProfile={userProfile} />
        {notice ? (
          <View style={[styles.noticeRow, pageWidth]} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <View style={styles.notice}>
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          </View>
        ) : null}
        <ScrollView contentContainerStyle={[styles.scroll, pageWidth]} showsVerticalScrollIndicator={false}>
          <Animated.View entering={enter(0)}>
            <Text style={styles.title} accessibilityRole="header">
              Choose your plan
            </Text>
            <Text style={styles.sub}>
              {current === 'free' ? 'Start free, and upgrade when PostStreak is doing real work for you.' : `You're on ${PLAN_NAMES[current]}.`}
              {subscription?.endsAt ? ` ${subscription.willRenew ? 'Renews' : 'Ends'} on ${longDate(subscription.endsAt)}.` : ''}
            </Text>
            {paidOnWebsite ? <Text style={styles.sub}>{PURCHASE_MESSAGES.website}</Text> : null}
            {subscription && !paidOnWebsite ? (
              <Text style={styles.sub}>
                {subscription.elsewhere
                  ? PURCHASE_MESSAGES.elsewhere
                  : `To change plan, choose another below. ${STORE} makes the change and shows you the price before you confirm.`}
              </Text>
            ) : null}
            {giftedPro ? (
              <Text style={styles.sub}>You already have Pro on this account. You can keep using it without buying a plan here.</Text>
            ) : null}
            {manageStore ? (
              <Pressable
                onPress={() => {
                  tick();
                  void openManageSubscription(manageStore);
                }}
                accessibilityRole="link"
                accessibilityLabel="Manage subscription"
                style={styles.manage}
              >
                <Text style={styles.link}>Manage subscription</Text>
              </Pressable>
            ) : null}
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
                  accessibilityLabel={p === 'monthly' ? 'Monthly' : saving ? `Yearly, ${saving}` : 'Yearly'}
                  accessibilityState={{ selected: on }}
                  style={[styles.toggleItem, on && styles.toggleOn]}
                >
                  <Text style={[styles.toggleText, on && styles.toggleTextOn]}>{p === 'monthly' ? 'Monthly' : 'Yearly'}</Text>
                  {p === 'yearly' && saving ? (
                    <Text style={[styles.save, on && styles.saveOn]}>{saving}</Text>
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
            ? PAID_PLANS.map((plan, i) => {
                const option = byPlan.get(`${plan}_${period}`);
                if (!option) return null;
                const copy = PLAN_COPY[plan];
                const featured = plan === FEATURED;
                const mine = current === plan;
                // The same plan for the other period is a change the creator can make
                const knowsPeriod = (options ?? []).some((o) => isCurrentOption(o, subscription));
                const isCurrent = mine && (!knowsPeriod || isCurrentOption(option, subscription));
                const action = isCurrent ? 'Your current plan' : subscription ? 'Switch to' : 'Choose';
                const price = `${option.priceString} ${LAPSE[period]}`;
                return (
                  <Animated.View key={plan} entering={enter(140 + i * 70)}>
                    <GlassCard strong radius={26} padding={20} style={[styles.card, featured && styles.featured]}>
                      <View style={styles.cardHead}>
                        <View style={styles.flex}>
                          <Text style={styles.planName}>{PLAN_NAMES[plan]}</Text>
                          <Text style={styles.planLine}>{copy.line}</Text>
                        </View>
                        {mine ? (
                          <View style={styles.currentChip}>
                            <Text style={styles.currentChipText}>YOUR PLAN</Text>
                          </View>
                        ) : featured ? (
                          <View style={styles.featuredChip}>
                            <Text style={styles.featuredChipText}>OUR PICK</Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.priceRow}>
                        <Text style={styles.price}>{option.priceString}</Text>
                        <Text style={styles.per}>{LAPSE[period]}</Text>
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
                        title={isCurrent ? action : busy === plan ? 'Opening…' : mine ? `Switch to ${period}` : `${action} ${PLAN_NAMES[plan]}`}
                        variant={featured ? 'primary' : 'outline'}
                        size="lg"
                        disabled={isCurrent || busy !== null || paidOnWebsite || !!subscription?.elsewhere}
                        onPress={() => void buy(option)}
                        accessibilityLabel={`${action}${isCurrent ? ',' : ''} ${PLAN_NAMES[plan]}, ${price}`}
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
            accessibilityLabel="Restore purchases"
            style={styles.restore}
          >
            <Text style={styles.link}>{busy === 'restore' ? 'Restoring…' : 'Restore purchases'}</Text>
          </Pressable>
          <Text style={styles.legal}>
            Each plan is a subscription for one month or one year. It renews automatically at the price shown until you cancel. Cancel any time in your {STORE}{' '}
            subscriptions{PHONE_STORE === 'ios' ? ', at least a day before it renews' : ' before it renews'}, and you keep your plan until the end of the period you paid for.
          </Text>
          <View style={styles.legalLinks}>
            <Pressable onPress={() => void openLegalPage('terms')} accessibilityRole="link" accessibilityLabel="Terms of Service" style={styles.legalLink}>
              <Text style={styles.link}>Terms of Service</Text>
            </Pressable>
            <Pressable onPress={() => void openLegalPage('privacy')} accessibilityRole="link" accessibilityLabel="Privacy Policy" style={styles.legalLink}>
              <Text style={styles.link}>Privacy Policy</Text>
            </Pressable>
          </View>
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

  noticeRow: { paddingHorizontal: 20, paddingBottom: 10, width: '100%', maxWidth: 560, alignSelf: 'center' },
  notice: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: ds.surface, borderWidth: 1, borderColor: ds.lavender },
  noticeText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: ds.ink },
  manage: { alignSelf: 'flex-start', paddingVertical: 12 },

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
  link: { fontSize: 15, fontWeight: '700', color: ds.purple },
  legal: { fontSize: 12, lineHeight: 18, color: ds.text3, textAlign: 'center', marginTop: 2 },
  legalLinks: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 20, marginTop: 4 },
  legalLink: { paddingVertical: 12 },
});
