import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useMascotThinking } from '../mascot/mascot';
import { StyleSheet, View, ScrollView, Pressable, Platform, SafeAreaView, StatusBar } from 'react-native';
import { Text } from '../components/ui/AppText';
import * as Haptics from 'expo-haptics';
import { FloatingTabBar, TabType } from '../components/FloatingTabBar';
import { UserProfileModal, UserProfileData } from '../components/UserProfileModal';
import { FreeAppHeader } from '../components/FreeAppHeader';
import Reanimated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated';
import { GlassBackdrop } from '../components/glass/GlassBackdrop';
import { FitLines } from '../components/ui/FitLines';
import { ChipRow, TopPickCard, IdeaRow, IdeaRowSkeleton, NewIdeasCard, SavedRow, TopicIdeasCard, UnlimitedIdeasCard } from '../components/ideas/IdeasBlocks';
import { ComposerToast } from '../components/composer/ComposerBlocks';
import { IDEA_GOALS, NICHE_LABELS, normalizeNiches, type FeedIdea, type IdeaGoal } from '../data';
import { describeIdeasError, generateIdeas, type AiIdea } from '../api/aiIdeas';
import { ds } from '../theme/colors';
import { sFont } from '../utils/responsive';

interface ContentAngleScreenProps {
  onBack: () => void;
  onLogout?: () => void;
  onOpenSchedule?: () => void;
  onOpenJarvisPro?: () => void;
  onNavigateTab?: (tab: TabType) => void;
  onUseIdea?: (ideaTitle: string, format?: string, goal?: IdeaGoal, hook?: string) => void;
  userProfile?: UserProfileData;
  onSaveProfile?: (updated: UserProfileData) => void;
  /** Pro members: ideas about their own topic. */
  tier?: 'free' | 'pro';
  onSwitchToFree?: () => void;
}

/** Ideas the creator saved this session (kept in memory: there is no saved-ideas API yet) */
interface SavedIdeaItem {
  id: string;
  title: string;
  format: string;
  hook?: string;
  savedTime: string;
}

/** What each goal asks Jarvis for, sent with the niche */
const GOAL_BRIEF: Record<IdeaGoal, string> = {
  followers: 'ideas people share, to reach new followers',
  saves: 'useful ideas people save for later',
  comments: 'ideas that end on a question people want to answer',
  often: 'quick ideas that are fast to film today',
};

/** The format the composer opens in for each goal (the route does not suggest one) */
const GOAL_FORMAT: Record<IdeaGoal, string> = {
  followers: '30-second Reel',
  saves: 'Carousel',
  comments: '30-second Reel',
  often: '15-second video',
};

/** "Lifestyle, Food (useful ideas people save for later)": the niche line the ideas route gets */
export function nicheBrief(niches: string[], goal: IdeaGoal): string {
  const labels = niches.map((n) => NICHE_LABELS[n] ?? n).filter(Boolean);
  return labels.length ? `${labels.join(', ')} (${GOAL_BRIEF[goal]})` : '';
}

const FEED_COUNT = 5;
const MORE_COUNT = 3;
const TOPIC_COUNT = 3;

export const ContentAngleScreen: React.FC<ContentAngleScreenProps> = ({
  onBack,
  onLogout,
  onOpenJarvisPro,
  onNavigateTab,
  onUseIdea,
  userProfile,
  onSaveProfile,
  tier = 'free',
  onSwitchToFree,
}) => {
  const isDark = false;
  const [activeTab, setActiveTab] = useState<TabType>('create');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  // Saved ideas start empty: only what the creator saves
  const [savedIdeasList, setSavedIdeasList] = useState<SavedIdeaItem[]>([]);
  const [showAllSavedIdeas, setShowAllSavedIdeas] = useState(false);

  const triggerToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const handleTabPress = (tab: TabType) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveTab(tab);
    onNavigateTab?.(tab);
  };

  // ── Ideas: the creator's niches (from onboarding / profile) + one goal, written by Jarvis ──
  const [niches, setNiches] = useState<string[]>(() => {
    const n = normalizeNiches(userProfile?.niches);
    return n.length ? n : ['lifestyle'];
  });
  const [goal, setGoal] = useState<IdeaGoal>('followers');
  const [editNiches, setEditNiches] = useState(false);
  const isPro = tier === 'pro';
  const niche = nicheBrief(niches, goal);

  const [feed, setFeed] = useState<FeedIdea[]>([]);
  const [topIndex, setTopIndex] = useState(0);
  const [feedBusy, setFeedBusy] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [pickThinking, setPickThinking] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [topicIdeas, setTopicIdeas] = useState<FeedIdea[]>([]);
  const [topicBusy, setTopicBusy] = useState(false);
  useMascotThinking(generating || feedBusy || pickThinking || topicBusy);

  // Every idea gets its own id, so saving one never marks another
  const seq = useRef(0);
  const toFeedIdeas = useCallback(
    (ideas: AiIdea[], g: IdeaGoal, nicheId: string): FeedIdea[] =>
      ideas.map((a) => ({
        id: `ai-${++seq.current}`,
        niche: nicheId,
        title: a.title,
        hook: a.hook,
        why: a.angle,
        format: GOAL_FORMAT[g],
        bestTime: '',
      })),
    [],
  );

  // A feed answer that arrives after the niches or goal changed again is dropped
  const feedReq = useRef(0);
  const loadedFor = useRef<string | null>(null);
  const loadFeed = useCallback(() => {
    if (!niche) return;
    const mine = ++feedReq.current;
    loadedFor.current = niche;
    setFeedBusy(true);
    setFeedError(null);
    generateIdeas({ niche, count: FEED_COUNT })
      .then((ideas) => {
        if (mine !== feedReq.current) return;
        setFeed(toFeedIdeas(ideas, goal, niches[0]));
        setTopIndex(0);
      })
      .catch((e) => {
        if (mine !== feedReq.current) return;
        const msg = describeIdeasError(e);
        setFeed([]);
        setFeedError(msg);
        triggerToast(msg);
      })
      .finally(() => {
        if (mine === feedReq.current) setFeedBusy(false);
      });
    // triggerToast only sets state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [niche, goal, niches, toFeedIdeas]);

  // Ask once on open and again when the goal or niches change (niches: when "Done" is tapped)
  useEffect(() => {
    if (editNiches || loadedFor.current === niche) return;
    loadFeed();
  }, [editNiches, niche, loadFeed]);

  /** More ideas from Jarvis, added to the feed. Resolves to how many arrived (0 on failure). */
  const fetchMore = async (count: number): Promise<number> => {
    if (!niche) return 0;
    const forNiche = niche;
    try {
      const ideas = await generateIdeas({ niche: forNiche, count });
      if (forNiche !== loadedFor.current) return 0;
      const fresh = toFeedIdeas(
        ideas.filter((a) => !feed.some((f) => f.title.toLowerCase() === a.title.toLowerCase())),
        goal,
        niches[0],
      );
      setFeed((prev) => [...prev, ...fresh]);
      setFeedError(null);
      return fresh.length;
    } catch (e) {
      triggerToast(describeIdeasError(e));
      return 0;
    }
  };

  const top = feed.length ? feed[Math.min(topIndex, feed.length - 1)] : null;
  const listIdeas = feed.filter((i) => i.id !== top?.id);

  const showAnotherPick = async () => {
    if (pickThinking || feedBusy) return;
    if (!feed.length) {
      loadFeed();
      return;
    }
    if (topIndex + 1 < feed.length) {
      setTopIndex((i) => i + 1);
      return;
    }
    setPickThinking(true);
    const added = await fetchMore(MORE_COUNT);
    if (added > 0) setTopIndex(feed.length);
    setPickThinking(false);
  };

  const generateMore = async () => {
    if (generating || feedBusy) return;
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!feed.length) {
      loadFeed();
      return;
    }
    setGenerating(true);
    await fetchMore(MORE_COUNT);
    setGenerating(false);
  };

  // Pro: ideas about the creator's own topic, in their niche
  const topicReq = useRef(0);
  const askTopic = (t: string) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const mine = ++topicReq.current;
    setTopicBusy(true);
    generateIdeas({ niche: niche || undefined, topic: t, count: TOPIC_COUNT })
      .then((ideas) => {
        if (mine === topicReq.current) setTopicIdeas(toFeedIdeas(ideas, goal, niches[0]));
      })
      .catch((e) => {
        if (mine === topicReq.current) triggerToast(describeIdeasError(e));
      })
      .finally(() => {
        if (mine === topicReq.current) setTopicBusy(false);
      });
  };

  const handleSelectIdea = (ideaTitle: string, format?: string, hook?: string) => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onUseIdea?.(ideaTitle, format, goal, hook);
  };

  const savedIds = savedIdeasList.map((s) => s.id);
  const isSaved = (id: string) => savedIds.includes(`feed_${id}`);
  const toggleSaveIdea = (idea: { id: string; title: string; format: string; hook?: string }) => {
    const key = `feed_${idea.id}`;
    if (savedIds.includes(key)) {
      setSavedIdeasList((prev) => prev.filter((s) => s.id !== key));
      triggerToast('Removed from saved ideas');
    } else {
      setSavedIdeasList((prev) => [{ id: key, title: idea.title, format: idea.format, hook: idea.hook, savedTime: 'Saved just now' }, ...prev]);
      triggerToast('Saved. Find it under Saved ideas');
    }
  };

  const toggleNicheId = (id: string) =>
    setNiches((prev) => (prev.includes(id) ? (prev.length > 1 ? prev.filter((n) => n !== id) : prev) : [...prev, id]));

  const displayedSavedIdeas = showAllSavedIdeas ? savedIdeasList : savedIdeasList.slice(0, 2);

  return (
    <SafeAreaView style={[styles.safeArea, isDark && { backgroundColor: '#0C0A12' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={isDark ? '#0C0A12' : '#FAF8F5'} />
      <View style={[styles.container, isDark && { backgroundColor: '#0C0A12' }]}>
        <GlassBackdrop />
        {/* 1. TOP AIRY HEADER BAR */}
        <FreeAppHeader
          backgroundColor="transparent"
          onBack={onBack}
          onOpenJarvisPro={onOpenJarvisPro}
          onSwitchToFree={onSwitchToFree}
          onOpenProfile={() => setShowProfileModal(true)}
          userProfile={userProfile}
          isDark={isDark}
        />

        {/* 2. MAIN SCROLLABLE CONTENT */}
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} bounces={true}>
          {/* HEADLINE — same two-line structure on every screen size */}
          <Reanimated.View entering={FadeInUp.duration(500)} style={styles.headline}>
            <FitLines
              lines={['Find your next', <Text key="i" style={styles.headlineAccent}>post idea</Text>]}
              textStyle={styles.headlineText}
              maxFontSize={34}
              align="left"
              accessibilityLabel="Find your next post idea"
            />
          </Reanimated.View>

          {/* NICHES + GOAL */}
          <Reanimated.View entering={FadeInUp.delay(80).duration(500)} style={styles.filters}>
            {/* Niches come from onboarding; one line, with Change if they want other ideas */}
            <View style={styles.nicheLine}>
              <Text style={styles.nicheText} numberOfLines={1}>
                Ideas for <Text style={styles.nicheBold}>{niches.map((n) => NICHE_LABELS[n]).join(' · ')}</Text>
              </Text>
              <Pressable onPress={() => setEditNiches((v) => !v)} hitSlop={8} accessibilityRole="button">
                <Text style={styles.link}>{editNiches ? 'Done' : 'Change'}</Text>
              </Pressable>
            </View>
            {editNiches && (
              <Reanimated.View entering={FadeInUp.duration(220)} exiting={FadeOut.duration(150)}>
                <ChipRow
                  label="Pick your niches"
                  items={Object.keys(NICHE_LABELS).map((id) => ({ id, label: NICHE_LABELS[id] }))}
                  selected={niches}
                  onToggle={toggleNicheId}
                />
              </Reanimated.View>
            )}
            <ChipRow label="Goal" items={IDEA_GOALS} selected={[goal]} onToggle={(id) => setGoal(id as IdeaGoal)} />
          </Reanimated.View>

          {/* PRO: ideas about your own topic */}
          {isPro && (
            <Reanimated.View entering={FadeInUp.delay(120).duration(550)} style={styles.section}>
              <TopicIdeasCard
                busy={topicBusy}
                onAsk={askTopic}
                goalLabel={IDEA_GOALS.find((g) => g.id === goal)?.label ?? 'Grow followers'}
                results={topicIdeas}
                isSaved={isSaved}
                onUse={(idea) => handleSelectIdea(idea.title, idea.format, idea.hook)}
                onSave={toggleSaveIdea}
              />
            </Reanimated.View>
          )}

          {/* TOP PICK */}
          <Reanimated.View entering={FadeInUp.delay(160).duration(550)} style={styles.section}>
            <TopPickCard
              idea={top}
              thinking={feedBusy || pickThinking}
              emptyText={feedError ? `${feedError} Tap Another to try again.` : undefined}
              saved={top ? isSaved(top.id) : false}
              onAnother={showAnotherPick}
              onUse={() => top && handleSelectIdea(top.title, top.format, top.hook)}
              onSave={() => top && toggleSaveIdea(top)}
            />
          </Reanimated.View>

          {/* MORE IDEAS */}
          {(listIdeas.length > 0 || generating) && <Text style={styles.sectionLabel}>More ideas</Text>}
          <View style={styles.stack}>
            {generating && <IdeaRowSkeleton />}
            {listIdeas.map((idea, i) => (
              <Reanimated.View key={idea.id} entering={FadeInUp.delay(i < 3 ? 60 * i : 0).duration(320)} exiting={FadeOut.duration(150)}>
                <IdeaRow
                  idea={idea}
                  saved={isSaved(idea.id)}
                  onUse={() => handleSelectIdea(idea.title, idea.format, idea.hook)}
                  onSave={() => toggleSaveIdea(idea)}
                />
              </Reanimated.View>
            ))}
          </View>

          {/* NEW IDEAS (the server keeps the daily limit and says when it is reached) */}
          <View style={styles.section}>
            {isPro ? (
              <UnlimitedIdeasCard generating={generating} onGenerate={generateMore} />
            ) : (
              <NewIdeasCard generating={generating} onGenerate={generateMore} />
            )}
          </View>

          {/* SAVED IDEAS */}
          {savedIdeasList.length > 0 && (
            <>
              <View style={styles.savedHead}>
                <Text style={[styles.sectionLabel, styles.sectionLabelInline]}>Saved ideas</Text>
                {savedIdeasList.length > 2 && (
                  <Pressable onPress={() => setShowAllSavedIdeas((v) => !v)} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.link}>{showAllSavedIdeas ? 'Show less' : `See all ${savedIdeasList.length}`}</Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.stack}>
                {displayedSavedIdeas.map((s) => (
                  <Reanimated.View key={s.id} entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
                    <SavedRow
                      title={s.title}
                      meta={`${s.savedTime} · ${s.format}`}
                      onPress={() => handleSelectIdea(s.title, s.format, s.hook)}
                      onUnsave={() => {
                        setSavedIdeasList((prev) => prev.filter((x) => x.id !== s.id));
                        triggerToast('Removed from saved ideas');
                      }}
                    />
                  </Reanimated.View>
                ))}
              </View>
            </>
          )}
        </ScrollView>

        {actionToast && <ComposerToast message={actionToast} />}

        {/* UNIFIED SIGNATURE FLOATING TAB BAR */}
        <FloatingTabBar activeTab={activeTab} onTabPress={handleTabPress} />

        {/* UNIVERSAL CREATOR PASSPORT & PROFILE MODAL */}
        <UserProfileModal
          visible={showProfileModal}
          onClose={() => setShowProfileModal(false)}
          onLogout={onLogout}
          initialProfile={userProfile}
          onSaveProfile={onSaveProfile}
        />
      </View>
    </SafeAreaView>
  );
};


const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: ds.bg,
  },
  container: {
    flex: 1,
    width: '100%',
  },
  headline: { marginTop: 4, marginBottom: 16 },
  headlineText: { fontWeight: '800', letterSpacing: -0.8, color: ds.ink },
  headlineAccent: { color: ds.purple },
  filters: { gap: 14 },
  section: { marginTop: 20 },
  sectionLabel: { fontSize: 17, fontWeight: '800', color: ds.ink, letterSpacing: -0.2, marginTop: 24, marginBottom: 10 },
  sectionLabelInline: { marginTop: 0, marginBottom: 0 },
  savedHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 10 },
  link: { fontSize: 13.5, fontWeight: '800', color: ds.purple },
  nicheLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nicheText: { flex: 1, fontSize: 13.5, color: ds.text2 },
  nicheBold: { fontWeight: '800', color: ds.ink },
  stack: { gap: 10 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 120,
  },
  btnPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },

  // 1. TOP HEADER
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 8 : 12,
    paddingBottom: 12,
    backgroundColor: '#FAF8F5',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EFEBF8',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  headerLogoWrapper: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerGhostLogo: {
    width: 40,
    height: 40,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    position: 'relative',
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(235, 230, 248, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  notificationDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#EF4444',
    borderWidth: 1.2,
    borderColor: '#FFFFFF',
  },

  // Top Pill Badges
  topBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 4,
  },
  freeIdeasPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8FC',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingVertical: 4.5,
    paddingHorizontal: 11,
    borderRadius: 100,
    gap: 6,
  },
  freeIdeasDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F59E0B',
  },
  freeIdeasPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.4,
  },

  mainTitle: {
    fontSize: Platform.OS === 'web' ? ('clamp(15px, 3.8vw, 17px)' as any) : sFont(16),
    fontWeight: '700',
    color: '#171420',
    letterSpacing: -0.35,
    lineHeight: 22,
    marginBottom: 4,
    marginTop: 4,
  },
  mainSubtitle: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 14,
  },

  // Filter Pills Rows
  filterPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  filterPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: 100,
    borderWidth: 1,
    borderColor: '#EFECE6',
    paddingVertical: 7,
    paddingHorizontal: 14,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  filterPillActive: {
    backgroundColor: '#582CDB',
    borderColor: '#582CDB',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  // Hero Streak Saver Card
  heroIdeaCard: {
    backgroundColor: '#FAF8FE',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    padding: 18,
    marginTop: 6,
    marginBottom: 20,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  streakSaverPickBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    gap: 5,
  },
  streakSaverPickStar: {
    fontSize: 12,
  },
  streakSaverPickText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
    letterSpacing: 0.5,
  },
  heroIdeaTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#171420',
    lineHeight: 23,
    marginBottom: 8,
  },
  heroIdeaDesc: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 14,
  },
  whyItWorksBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EDE9FE',
    padding: 12,
    marginBottom: 14,
  },
  whyItWorksLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6D28D9',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  whyItWorksText: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
  },
  heroTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    rowGap: 6,
    marginBottom: 16,
  },
  heroTagPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 100,
    flexShrink: 0,
  },
  heroTagPillText: {
    fontSize: sFont(11),
    fontWeight: '700',
    color: '#475569',
  },
  heroSaveTagPill: {
    backgroundColor: '#EDE9FE',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 100,
    flexShrink: 0,
  },
  heroSaveTagPillText: {
    fontSize: sFont(11),
    fontWeight: '800',
    color: '#6D28D9',
  },
  heroActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  useIdeaMainBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  useIdeaMainGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  useIdeaMainBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  bookmarkIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  bookmarkIconBtnActive: {
    backgroundColor: '#582CDB',
    borderColor: '#582CDB',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },

  // 4. More Ideas Section
  moreIdeasHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  moreIdeasTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#171420',
  },
  viewAllLink: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#582CDB',
  },
  quickFilterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  quickFilterPill: {
    backgroundColor: '#F1F5F9',
    borderRadius: 100,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  quickFilterPillActive: {
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  quickFilterPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
  },
  quickFilterPillTextActive: {
    color: '#6D28D9',
    fontWeight: '800',
  },

  // More Idea Card (Clean, Compact & Elegant)
  moreIdeaCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 15,
    marginBottom: 11,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  moreIdeaCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  moreIdeaCardTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '800',
    color: '#171420',
    lineHeight: 20,
    paddingRight: 10,
  },
  moreIdeaDots: {
    fontSize: 16,
    color: '#94A3B8',
    fontWeight: '800',
  },
  moreIdeaMetaRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  moreIdeaMetaText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  moreIdeaActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  moreIdeaUseBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreIdeaUseBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#582CDB',
  },
  moreIdeaBookmarkBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreIdeaBookmarkBtnActive: {
    backgroundColor: '#582CDB',
    borderColor: '#582CDB',
  },

  // 5. Daily Quota
  quotaCard: {
    backgroundColor: '#F1F5F9',
    borderRadius: 20,
    padding: 16,
    marginTop: 6,
    marginBottom: 16,
  },
  quotaHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  quotaLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  quotaUpgradeLink: {
    fontSize: 12,
    fontWeight: '800',
    color: '#582CDB',
  },
  quotaCountText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#171420',
    marginBottom: 10,
  },
  quotaCardReached: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  quotaProgressTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 14,
  },
  quotaProgressFill: {
    height: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: 4,
  },
  quotaProgressFillMax: {
    backgroundColor: '#D97706',
  },
  quotaGenerateBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quotaGenerateBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1E293B',
  },
  quotaReachedBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  quotaReachedBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B45309',
  },

  // 6. Jarvis Insight Card
  jarvisCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#E8E1F7',
    padding: 16,
    marginBottom: 18,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  jarvisHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  jarvisFlameIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  jarvisFlameImage: {
    width: 18,
    height: 18,
  },
  jarvisTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#582CDB',
  },
  jarvisBodyText: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
    marginBottom: 12,
  },
  jarvisChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    rowGap: 8,
  },
  jarvisChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
    paddingVertical: 5,
    paddingHorizontal: 11,
    flexShrink: 0,
  },
  jarvisChipActive: {
    backgroundColor: '#EDE9FE',
    borderColor: '#DDD6FE',
  },
  jarvisChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
  jarvisChipTextActive: {
    color: '#582CDB',
    fontWeight: '700',
  },

  // 7. Saved Ideas Section
  savedIdeasSection: {
    marginBottom: 16,
  },
  savedIdeasHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionHeaderLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#7F7894',
    letterSpacing: 0.6,
  },
  viewAllSavedLink: {
    fontSize: 12,
    fontWeight: '800',
    color: '#582CDB',
  },
  savedIdeasList: {
    gap: 8,
  },
  savedIdeaItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 14,
    gap: 12,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  savedIdeaIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  savedIdeaTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#171420',
    marginBottom: 2,
  },
  savedIdeaTime: {
    fontSize: 11,
    color: '#94A3B8',
  },
  viewAllSavedBottomBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  viewAllSavedBottomBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#582CDB',
  },

  // 8. Generate More Ideas Main Action
  generateMoreMainBtn: {
    height: 50,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 5,
  },
  generateMoreMainGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  generateMoreMainBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(23, 20, 32, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 20,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 8,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#171420',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  modalCloseCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseCross: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
  },
  notifCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#F5F2EC',
  },
  notifCardUnread: {
    backgroundColor: '#F5F3FF',
    borderColor: '#DDD6FE',
  },
  notifBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#171420',
    marginBottom: 2,
  },
  notifBody: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
  },
  notifTime: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 4,
  },
  modalFullBtn: {
    backgroundColor: '#582CDB',
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  modalFullBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  profileModalCardInner: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  profileModalIconRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EDE9FE',
    borderWidth: 2,
    borderColor: '#582CDB',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  profileModalName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#171420',
  },
  profileModalNiche: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 8,
  },
  profileModalLevelPill: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  profileModalLevelText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
  },
  chatCard: {
    backgroundColor: '#FAF8F5',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EFEBF8',
    padding: 12,
    marginBottom: 10,
  },
  chatSpeaker: {
    fontSize: 10,
    fontWeight: '700',
    color: '#582CDB',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  chatMsg: {
    fontSize: 12.5,
    color: '#171420',
    lineHeight: 18,
  },

  // Action Toast Notice
  actionToastBanner: {
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 14,
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionToastText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#582CDB',
    textAlign: 'center',
  },

  // Idea Options Three-Dot Menu
  ideaMenuCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    shadowColor: '#582CDB',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  ideaMenuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 8,
  },
  ideaMenuSubtitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  ideaMenuTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#171420',
  },
  ideaMenuList: {
    paddingTop: 4,
  },
  ideaMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  ideaMenuItemLast: {
    borderBottomWidth: 0,
    paddingBottom: 4,
  },
  ideaMenuIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EDE9FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ideaMenuItemTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#171420',
    marginBottom: 2,
  },
  ideaMenuItemSub: {
    fontSize: 11,
    color: '#64748B',
  },
});
