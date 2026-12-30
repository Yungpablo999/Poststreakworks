import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { loadGrowth, type Growth, type GrowthPost, type GrowthWeek, type PlatformGrowth } from '../api/growth';
import { checkedAt } from '../components/checks/PastChecks';
import { SmallButton } from '../components/creators/SmallButton';
import { FloatingTabBar, type TabType } from '../components/FloatingTabBar';
import { FreeAppHeader } from '../components/FreeAppHeader';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { GlassCard } from '../components/glass/GlassCard';
import { PlatformLogo } from '../components/onboarding/PlatformLogo';
import { Text } from '../components/ui/AppText';
import type { UserProfileData } from '../components/UserProfileModal';
import { POST_PLATFORMS } from '../config/platforms';
import { usePageWidth } from '../hooks/useBreakpoint';
import { ds } from '../theme/colors';

// Growth: the real numbers of the posts a creator published from PostStreak (GET /api/growth, src/api/growth.ts).
// Every number is the platform's own or a plain sum of the creator's own posts. No percentages, scores or "times your
// usual": YouTube's rules forbid them, and a small account's percentages mislead. It replaces the sample GrowthScreen.

const SHOWN = 5;
const nameOf = (id: string): string => POST_PLATFORMS.find((p) => p.id === id)?.name ?? id;
const inWords = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const amount = (n: number, one: string): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : `${one}s`}`;
const numbersOf = (p: GrowthPost): string =>
  [p.views === null ? null : amount(p.views, 'view'), p.likes === null ? null : amount(p.likes, 'like'), p.comments === null ? null : amount(p.comments, 'comment')]
    .filter(Boolean)
    .join(' · ') || 'No numbers shown';
const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const pointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null;

const ROWS = [['Posts', 'posts'], ['Views', 'views'], ['Likes', 'likes'], ['Comments', 'comments']] as const;

function Weeks({ now, before }: { now: GrowthWeek; before: GrowthWeek }) {
  // A number the platform doesn't tell us has no row, and a dash where only one side is known
  const shown = ROWS.filter(([, key]) => now[key] !== null || before[key] !== null);
  const say = (n: number | null) => (n === null ? '–' : n.toLocaleString('en-GB'));
  return (
    <View style={styles.weeks}>
      <View style={styles.weekRow}>
        <Text style={styles.weekLabel} />
        <Text style={styles.weekHead}>Last 7 days</Text>
        <Text style={styles.weekHead}>7 days before</Text>
      </View>
      {shown.map(([label, key]) => (
        <View key={key} style={styles.weekRow} accessible accessibilityLabel={`${label}: ${now[key] ?? 'not known'} in the last 7 days, ${before[key] ?? 'not known'} in the 7 days before`}>
          <Text style={styles.weekLabel}>{label}</Text>
          <Text style={styles.weekNow}>{say(now[key])}</Text>
          <Text style={styles.weekBefore}>{say(before[key])}</Text>
        </View>
      ))}
      <Text style={styles.small}>By the day you posted. Newer posts have had less time to be seen.</Text>
    </View>
  );
}

function PostLine({ post, platform }: { post: GrowthPost; platform: string }) {
  const title = post.text || 'Post without words';
  const line = (
    <>
      <Text style={styles.postText} numberOfLines={2}>{title}</Text>
      <Text style={styles.small}>{`${day(post.postedAt)} · ${numbersOf(post)}`}</Text>
    </>
  );
  if (!post.link) return <View style={styles.post}>{line}</View>;
  return (
    <Pressable
      onPress={() => void Linking.openURL(post.link!).catch(() => undefined)}
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${day(post.postedAt)}. ${numbersOf(post)}. Opens on ${platform}`}
      style={({ pressed }) => [styles.post, pointer, pressed && { opacity: 0.6 }]}
    >
      {line}
    </Pressable>
  );
}

function PlatformCard({ data }: { data: PlatformGrowth }) {
  const [all, setAll] = useState(false);
  const name = nameOf(data.platform);
  const best = data.best && data.posts.find((p) => p.id === data.best!.id);
  return (
    <GlassCard strong radius={24} padding={18} style={styles.card}>
      <View style={styles.cardHead}>
        <PlatformLogo type={data.platform} size={36} />
        <View style={styles.flex}>
          <Text style={styles.cardTitle} accessibilityRole="header">{name}</Text>
          {data.checkedAt ? <Text style={styles.small}>{`Numbers from ${name}. Checked ${checkedAt(data.checkedAt).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}`}</Text> : null}
        </View>
      </View>

      {data.posts.length > 0 ? <Weeks now={data.thisWeek} before={data.lastWeek} /> : null}

      {data.best && best ? (
        <View style={styles.best}>
          <Text style={styles.bestTitle}>{data.best.measure === 'views' ? 'Your most viewed post in the last 30 days' : 'Your most liked post in the last 30 days'}</Text>
          <Text style={styles.postText} numberOfLines={3}>{best.text || 'Post without words'}</Text>
          <Text style={styles.body}>{`${amount(data.best.value, data.best.measure === 'views' ? 'view' : 'like')}. The next one has ${data.best.next.toLocaleString('en-GB')}.`}</Text>
          {data.best.different ? <Text style={styles.body}>{`${data.best.different} It’s the only one here like that, which may be part of it.`}</Text> : null}
        </View>
      ) : null}

      {(all ? data.posts : data.posts.slice(0, SHOWN)).map((post) => <PostLine key={post.id} post={post} platform={name} />)}
      {data.posts.length > SHOWN && !all ? <SmallButton plain title={`Show all ${data.posts.length} posts`} onPress={() => setAll(true)} /> : null}

      {data.posts.length === 0 && data.pending === 0 ? (
        <Text style={styles.body}>{`Nothing to show yet. Posts you publish to ${name} from PostStreak appear here for 30 days.`}</Text>
      ) : null}
      {data.pending > 0 ? (
        <Text style={styles.small}>{data.pending === 1 ? '1 post is waiting for its first numbers.' : `${data.pending} posts are waiting for their first numbers.`}</Text>
      ) : null}
    </GlassCard>
  );
}

const Note = ({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) => (
  <GlassCard strong radius={24} padding={20} style={styles.card}>
    <Text style={styles.cardTitle}>{title}</Text>
    <Text style={styles.body}>{body}</Text>
    {children}
  </GlassCard>
);

export interface GrowthNumbersScreenProps {
  onBack: () => void;
  onNavigateTab?: (tab: TabType) => void;
  userProfile?: UserProfileData;
}

export const GrowthNumbersScreen: React.FC<GrowthNumbersScreenProps> = ({ onBack, onNavigateTab, userProfile }) => {
  const pageWidth = usePageWidth();
  const [growth, setGrowth] = useState<Growth | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const next = await loadGrowth();
      if (alive.current) setGrowth(next);
    } catch {
      if (alive.current) setFailed(true);
    }
    if (alive.current) setBusy(false);
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  return (
    <View style={styles.root}>
      <GlassBackdrop />
      <SafeAreaView style={styles.flex} edges={['top']}>
        <FreeAppHeader backgroundColor="transparent" onBack={onBack} userProfile={userProfile} />
        <ScrollView
          contentContainerStyle={[styles.scroll, pageWidth]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={busy && growth !== null} onRefresh={() => void load()} tintColor={ds.purple} />}
        >
          <Text style={styles.title} accessibilityRole="header">Growth</Text>
          <Text style={styles.sub}>How the posts you published from PostStreak did in the last 30 days.</Text>

          {growth === null && !failed ? <ActivityIndicator style={styles.wait} color={ds.purple} accessibilityLabel="Loading your numbers" /> : null}
          {failed ? (
            <Note title="We couldn’t load your numbers" body={growth ? 'Below is what we had before.' : 'Check your connection and try again.'}>
              <View style={styles.action}>
                <SmallButton main title="Try again" disabled={busy} onPress={() => void load()} />
              </View>
            </Note>
          ) : null}

          {growth && !growth.on ? (
            growth.reason === 'paid'
              ? <Note title="Growth is part of the paid plans" body="It shows how each of your posts did, and which one did best." />
              : <Note title="Growth isn’t ready yet" body="We’re still working on it. Your posts are not affected." />
          ) : null}

          {growth?.on ? growth.platforms.map((p) => <PlatformCard key={p.platform} data={p} />) : null}
          {growth?.on && growth.platforms.length === 0 ? (
            <Note title="No numbers yet" body="Growth works with YouTube and Instagram for now. Connect one in your profile, and posts you publish there from PostStreak will appear here." />
          ) : null}
          {growth?.on && growth.waiting.length > 0 ? (
            <Text style={styles.foot}>{`We can’t read numbers from ${inWords(growth.waiting.map(nameOf))} yet.`}</Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>
      <FloatingTabBar activeTab="growth" onTabPress={(t) => onNavigateTab?.(t)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ds.bg },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 130, width: '100%', maxWidth: 640, alignSelf: 'center' },
  title: { fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -1, color: ds.ink, marginTop: 6 },
  sub: { fontSize: 15, lineHeight: 22, color: ds.text2, marginTop: 6 },
  wait: { marginTop: 48 },
  card: { marginTop: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 18, fontWeight: '800', color: ds.ink },
  body: { fontSize: 14.5, lineHeight: 21, color: ds.text2, marginTop: 6 },
  small: { fontSize: 12.5, lineHeight: 18, color: ds.text2, marginTop: 2 },
  action: { marginTop: 14, alignSelf: 'flex-start' },
  weeks: { marginTop: 16, marginBottom: 6 },
  weekRow: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  weekLabel: { flex: 1, fontSize: 14, color: ds.text2 },
  weekHead: { width: 104, textAlign: 'right', fontSize: 12.5, fontWeight: '700', color: ds.text2 },
  weekNow: { width: 104, textAlign: 'right', fontSize: 17, fontWeight: '800', color: ds.ink, fontVariant: ['tabular-nums'] },
  weekBefore: { width: 104, textAlign: 'right', fontSize: 17, fontWeight: '600', color: ds.text2, fontVariant: ['tabular-nums'] },
  best: { marginTop: 12, marginBottom: 6, padding: 14, borderRadius: 16, backgroundColor: ds.lavenderSoft },
  bestTitle: { fontSize: 13, fontWeight: '800', color: ds.purple, marginBottom: 4 },
  post: { minHeight: 56, paddingVertical: 10, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ds.line },
  postText: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: ds.ink },
  foot: { fontSize: 13.5, lineHeight: 20, color: ds.text2, marginTop: 16 },
});
