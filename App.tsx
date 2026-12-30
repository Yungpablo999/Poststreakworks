import React, { useState } from 'react';
import { AppState, View, StyleSheet, Platform, useWindowDimensions, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useFonts } from 'expo-font';
import { fontAssets } from './src/theme/fonts';
import { SplashScreen } from './src/screens/SplashScreen';
import * as NativeSplash from 'expo-splash-screen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { SignUpScreen } from './src/screens/SignUpScreen';
import { SignInScreen } from './src/screens/SignInScreen';
import { VerifyCodeScreen } from './src/screens/VerifyCodeScreen';
import { signInWithGoogle } from './src/auth/google';
import { signInWithApple } from './src/auth/apple';
import type { SocialProvider } from './src/components/auth/SocialButton';
import { sendEmailOtp, verifyEmailOtp } from './src/auth/email';
import { signInWithReviewPassword } from './src/auth/reviewLogin';
import { getCurrentSession, onAuthChange, signOut } from './src/auth/session';
import { fetchServerPlan, type Plan } from './src/api/plan';
import { PLAN_SYNC_PATH, createPlanSync } from './src/api/planSync';
import { apiClient } from './src/api/apiClient';
import { requestWelcome } from './src/api/welcome';
import { ConsentBanner } from './src/components/consent/ConsentBanner';
import { consentStore } from './src/consent/consentStore';
import { ageConfirmationData, confirmAge, declineAge, needsAgeGate } from './src/compliance/age';
import { AgeGate } from './src/components/AgeGate';
import { getSupabase } from './src/auth/supabase';
import { createAccountDeleter, runAccountDeletion } from './src/api/account';
import { authFetch } from './src/api/authFetch';
import { AccountActionsContext } from './src/components/accountActions';
import {
  claimStoredReferral,
  hasLandingParams,
  landingNotice,
  localReferralStore,
  parseLandingParams,
  rememberReferral,
  stripLandingParams,
} from './src/api/landingParams';
import {
  hasBilling,
  keepPlanChoice,
  openBilling,
  openCheckout,
  readPlanChoice,
  stripPlanChoice,
  takeCheckoutStarted,
  takePlanChoice,
  type BillingClient,
  type PayDeps,
} from './src/api/webCheckout';
import { PAYMENTS_ENABLED } from './src/config/features';
import { requestTierChange } from './src/config/plan';
import { resolveScreen, SIDEBAR_SCREEN } from './src/navigation/appNav';
import { EMPTY_IDENTITY, profileFromUser } from './src/auth/profile';
import type { Session } from '@supabase/supabase-js';
import { BrandToast } from './src/components/BrandToast';
import { NicheSelectionScreen } from './src/screens/NicheSelectionScreen';
import { PlatformConnectScreen } from './src/screens/PlatformConnectScreen';
import { AboutYouScreen } from './src/screens/AboutYouScreen';
import { track } from './src/config/analytics';
import { resumePendingFinalizeOnWeb, runWebFinalizeReturnOnce, webResultMessage } from './src/api/connect';
import { platformsStore } from './src/hooks/usePlatforms';
import { refreshStreak } from './src/api/streak';
import { cancelFilmReminders } from './src/config/reminders';
import { PlanPreviewScreen } from './src/screens/PlanPreviewScreen';
import type { FilmStyle, IdeaGoal, StudioVideo } from './src/data';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { RepurposeScreen } from './src/screens/RepurposeScreen';
import { MissionDetailScreen } from './src/screens/MissionDetailScreen';
import { QuestsScreen } from './src/screens/QuestsScreen';
import { ChallengeDetailScreen } from './src/screens/ChallengeDetailScreen';
import { CreateScreen } from './src/screens/CreateScreen';
import { ScheduleScreen } from './src/screens/ScheduleScreen';
import { PlansScreen } from './src/screens/PlansScreen';
import { PAYMENTS_TEST, PLANS_PAGE } from './src/config/features';
import { GrowthScreen } from './src/screens/GrowthScreen';
import { IdeaDetailScreen } from './src/screens/IdeaDetailScreen';
import { PostComposerScreen } from './src/screens/PostComposerScreen';
import { ContentAngleScreen } from './src/screens/ContentAngleScreen';
import { ViralCoachScreen } from './src/screens/ViralCoachScreen';
import { ScriptScreen } from './src/screens/ScriptScreen';
import { CaptionScreen } from './src/screens/CaptionScreen';
import { AudienceBreakdownScreen } from './src/screens/AudienceBreakdownScreen';
import { PostPerformanceScreen } from './src/screens/PostPerformanceScreen';
import { PlatformGrowthScreen } from './src/screens/PlatformGrowthScreen';
import { VoiceStudioScreen } from './src/screens/VoiceStudioScreen';
import { HookStudioScreen } from './src/screens/HookStudioScreen';
import { ScreenTransitionContainer, ScreenTransitionType } from './src/components/ScreenTransitionContainer';
import { EdgeSwipeBackWrapper } from './src/components/EdgeSwipeBackWrapper';
import { FloatingTabRail, RAIL_WIDTH, TabType, type FloatingTabBarProps } from './src/components/FloatingTabBar';
import { TabRailHostContext, UnderlayContext, type TabRailHost } from './src/components/TabRailHost';
import { AutopilotScreen } from './src/screens/AutopilotScreen';
import { NEW_CREATOR_PROFILE, UserProfileData, UserProfileModal } from './src/components/UserProfileModal';
import { setNotificationHandler, type NoteTarget } from './src/components/notifications/NotificationsSheet';
import { AppSidebar, type SidebarId } from './src/components/web/AppSidebar';
import { WebAuthHeader } from './src/components/web/WebAuthHeader';
import { WebTopBar } from './src/components/web/WebTopBar';
import { TodayRail } from './src/components/web/TodayRail';
import { StudioRail, type StudioKind } from './src/components/web/StudioRail';
import { setComposerOpener } from './src/components/web/webActions';
import { activity as mascotActivity, react as mascotReact, setBaseline as setMascotBaseline, tipOnce, type Emotion } from './src/mascot/mascot';
import { preloadMascot } from './src/components/mascot/LiveMascot';
import { StreakCelebration } from './src/components/streak/StreakCelebration';
import { watchStreakWidget } from './src/widget/sync';
import { useWidgetLink } from './src/widget/useWidgetLink';
import { JarvisChatPanel, JarvisLauncher } from './src/components/jarvis/JarvisChat';
import { GhostTour } from './src/components/tour/GhostTour';
import { setTourNavigator, startTour } from './src/tour/tour';
import { activeCreator, useActiveCreator } from './src/creators/activeCreator';
import { clearPersonState } from './src/creators/clearPerson';
import { takeSwitchNotice } from './src/creators/switchCreator';
import { refreshCreators, resetCreators } from './src/api/creators';
import { CreatorFrame } from './src/components/creators/CreatorFrame';
import { creatorBrain, saveCreatorBrain, useCreatorBrain } from './src/config/creatorBrain';
import { aiConsentFor, requireAIConsent } from './src/config/consent';
import { closeJarvis, setGhostHands, setJarvisContext, type GhostPlace } from './src/jarvis/chat';
import { IS_WEB_APP, useBreakpoint, useWebSidebar } from './src/hooks/useBreakpoint';
import { MobileWebBar } from './src/components/web/MobileWebBar';
import { BleedContext, GlassBackdrop } from './src/components/glass/GlassBackdrop';
import { UserPersona } from './src/components/HeaderDualModePills';
import { getDrawing, isDark, kept } from './src/theme/appearance';

type Screen =
  | 'welcome'
  | 'signup'
  | 'signin'
  | 'verify-code'
  | 'reset-password'
  | 'niche'
  | 'about'
  | 'platforms'
  | 'plan'
  | 'dashboard'
  | 'mission-detail'
  | 'create'
  | 'growth'
  | 'quests'
  | 'schedule'
  | 'challenge-detail'
  | 'idea-detail'
  | 'composer'
  | 'content-angle'
  | 'script'
  | 'caption'
  | 'repurpose'
  | 'jarvis-pro'
  | 'audience-breakdown'
  | 'post-performance'
  | 'platform-growth'
  | 'voice-studio'
  | 'hook-studio'
  | 'video-lab'
  | 'clip-maker'
  | 'video-editor'
  | 'studio-sound'
  | 'video-packs'
  | 'viral-coach'
  | 'autopilot';

// Web only (src/api/webCheckout.ts)
const payDeps: PayDeps = { post: (path, body) => apiClient.post(path, body), go: (url) => window.location.assign(url) };

// One account deletion at a time, with the session's Bearer token (src/api/account.ts)
const deleteAccount = createAccountDeleter({ send: (path, body) => authFetch(path, { method: 'POST', body }) });

export default function App() {
  // Brand fonts (Plus Jakarta Sans + Playfair Display italic for "Earn.").
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  // Web: the website's buttons open the app at the right place
  // (?start=signup → the first sign-up step, ?start=signin → sign in),
  // and skip the splash since the visitor has just seen the brand.
  const webStart: Screen | null = (() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    const start = new URLSearchParams(window.location.search).get('start');
    // The web app has no welcome page (the website is the front door):
    // without ?start it opens on sign-in
    return start === 'signup' ? 'niche' : 'signin';
  })();
  // Switching light/dark redraws the app; `kept` brings you back to the same place
  const [showSplash, setShowSplash] = useState(kept.showSplash ?? !webStart);
  const [currentScreen, setCurrentScreen] = useState<Screen>(kept.currentScreen ?? webStart ?? 'welcome');
  const [previousScreen, setPreviousScreen] = useState<Screen>(kept.previousScreen ?? 'welcome');

  // Web: the provider sends the browser back to /connect/finalize?platform=&handle=.
  // Finish the connection, clean the URL, and refresh the connected list. Renders nothing.
  // If nobody was signed in yet (401), the handle is kept and finished right after sign-in.
  const [connectNotice, setConnectNotice] = useState<string | null>(null);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (result: Parameters<typeof webResultMessage>[0]) => {
      const text = webResultMessage(result);
      if (!text) return;
      setConnectNotice(text);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setConnectNotice(null), 4500);
    };
    const refresh = () => platformsStore.refresh();
    void runWebFinalizeReturnOnce(refresh).then(show);
    const stopWatching = onAuthChange((session) => {
      if (session) void resumePendingFinalizeOnWeb(refresh).then(show);
    });
    return () => {
      stopWatching();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Lock horizontal shift/pan on web/mobile browsers to keep layout fixed and centralized
  React.useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.style.overflowX = 'hidden';
      document.body.style.overflowX = 'hidden';
      document.body.style.width = '100%';
      document.body.style.maxWidth = '100vw';
      const root = document.getElementById('root');
      if (root) {
        root.style.overflowX = 'hidden';
        root.style.width = '100%';
        root.style.maxWidth = '100%';
      }
    }
  }, []);

  // Creator Onboarding Data State
  // The niches live in the Creator Brain (src/config/creatorBrain.ts), which keeps them with the account
  const { niches: selectedNiches } = useCreatorBrain();
  // A signed-in creator answering the "about you" questions: back and Continue lead Home, not to sign-up
  const [teaching, setTeaching] = useState<boolean>(kept.teaching ?? false);
  const [connectedPlatforms, setConnectedPlatforms] = useState<string[]>(kept.connectedPlatforms ?? []);
  const [authEmail, setAuthEmail] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [verifyMode, setVerifyMode] = useState<'signup' | 'signin'>('signup');
  // Brand-new sign-ups (free) get Ghost's tour when they first reach Home.
  // On web, ?tour=1 shows it any time (to preview it).
  // The last screen change came from swiping the page away, so the earlier
  // page should just fade up rather than slide in again
  const swipedBack = React.useRef(false);
  React.useEffect(() => {
    swipedBack.current = false;
  }, [currentScreen]);
  // Anonymous journey stats (only with consent): sign-up started, and one
  // "app opened" a session, which shows who comes back in week 2
  const trackedStart = React.useRef(false);
  const trackedOpen = React.useRef(false);
  React.useEffect(() => {
    if (currentScreen === 'niche' && !teaching && !trackedStart.current) {
      trackedStart.current = true;
      track('signup_started');
    }
    if (currentScreen === 'dashboard' && !trackedOpen.current) {
      trackedOpen.current = true;
      track('app_opened');
    }
  }, [currentScreen]);
  const justSignedUp = React.useRef(
    Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tour') === '1'
  );
  // Text to repurpose: only what the creator brought, never a sample (one tap would charge for it)
  const [repurposeText, setRepurposeText] = useState('');
  const [selectedIdeaTitle, setSelectedIdeaTitle] = useState('One thing I wish I knew before I started creating');
  const [composerIdeaTitle, setComposerIdeaTitle] = useState('One thing I wish I knew before I started creating');
  // Goal picked on the Ideas page shapes the composer's caption
  // Also carries a ready caption + tags from the Caption writer
  // Platform to pre-select in the composer (e.g. from Repurpose)
  const [composerIdeaPlatform, setComposerIdeaPlatform] = useState<string | undefined>(undefined);
  const [composerFilmStyle, setComposerFilmStyle] = useState<FilmStyle | undefined>(undefined);
  // A post sent from Growth into the Repurpose video studio
  const [studioVideo, setStudioVideo] = useState<StudioVideo | undefined>(undefined);
  // A script opened from drafts
  const [openedScript, setOpenedScript] = useState<React.ComponentProps<typeof ScriptScreen>['saved']>(undefined);
  // A script sent from Script into Voice Studio
  const [voiceScript, setVoiceScript] = useState<string | undefined>(undefined);
  const [composerIdeaGoal, setComposerIdeaGoal] = useState<{ goal?: IdeaGoal; hook?: string; caption?: string; tags?: string[] } | null>(null);
  const [composerIdeaFormat, setComposerIdeaFormat] = useState<'short_video' | 'carousel' | 'image' | 'long_video' | 'text' | undefined>(undefined);
  const [composerQuestDraft, setComposerQuestDraft] = useState<{
    title: string;
    hook: string;
    story: string;
    lesson: string;
    cta: string;
    badgeLabel?: string;
    requirements?: string[];
    xpReward?: number;
  } | null>(null);
  const [composerAttachedAudio, setComposerAttachedAudio] = useState<{
    title: string;
    voiceName: string;
    duration: string;
    speed: string;
  } | null>(null);

  const handleUseIdea = (title: string, format?: string, goal?: IdeaGoal, hook?: string) => {
    setComposerQuestDraft(null);
    setComposerIdeaGoal(goal ? { goal, hook } : null);
    setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
    setComposerAttachedAudio(null);
    if (title) setComposerIdeaTitle(title);
    if (format) {
      const f = format.toLowerCase();
      if (f.includes('carousel')) {
        setComposerIdeaFormat('carousel');
      } else if (f.includes('image') || f.includes('visual') || f.includes('photo')) {
        setComposerIdeaFormat('image');
      } else if (f.includes('long') || f.includes('youtube') || f.includes('tutorial')) {
        setComposerIdeaFormat('long_video');
      } else if (f.includes('text') || f.includes('thread')) {
        setComposerIdeaFormat('text');
      } else {
        setComposerIdeaFormat('short_video');
      }
    } else {
      setComposerIdeaFormat(undefined);
    }
    navigateTo('composer');
  };
  const [userPersona, setUserPersona] = useState<UserPersona>(kept.userPersona ?? 'new');

  const handleTogglePersona = () => {
    setUserPersona((prev) => {
      const nextPersona = prev === 'returning' ? 'new' : 'returning';
      setUserProfile((profile) => ({
        ...profile,
        userPersona: nextPersona,
        streakCount: nextPersona === 'new' ? 1 : 17,
        level: nextPersona === 'new' ? 1 : 5,
        xp: nextPersona === 'new' ? 0 : 3450,
        postsCount: nextPersona === 'new' ? 0 : 24,
        connectedPlatforms: nextPersona === 'new' ? [] : ['tiktok', 'instagram', 'youtube'],
      }));
      return nextPersona;
    });
  };

  // The owner just moved to another creator (src/creators/switchCreator.ts): nothing of the last one's profile stays
  if (kept.movedTo) {
    kept.userProfile = { ...NEW_CREATOR_PROFILE, ...kept.movedTo };
    kept.movedTo = undefined;
  }
  // The creator a Studio owner is working as; null for everyone else
  const workingAs = useActiveCreator();
  // Name, handle and photo come from the signed-in Supabase user (see the effect below).
  // `kept` carries it across the redraw when light/dark mode changes.
  const [userProfile, setUserProfile] = useState<UserProfileData>(kept.userProfile ?? NEW_CREATOR_PROFILE);

  // The plan is read from the backend (user_plans) when someone signs in. The Free/Pro switches and
  // upgrade buttons only ask: they never change it (src/config/plan.ts).
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const planNoticeTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requestTier = (next: Plan) => {
    const current: Plan = userProfile.tier === 'pro' || userProfile.tier === 'founding' ? 'pro' : 'free';
    if (next === 'pro' && current === 'free' && PLANS_PAGE) return navigateTo('jarvis-pro');
    const result = requestTierChange(current, next);
    if (!result.message) return;
    setPlanNotice(result.message);
    if (planNoticeTimer.current) clearTimeout(planNoticeTimer.current);
    planNoticeTimer.current = setTimeout(() => setPlanNotice(null), 3500);
  };

  // Smart Navigation Handler: Instant (0ms) for bottom tabs & regular screens; Smart AI loader for generation workflows
  // Every page opens straight away. (There used to be a timed "Jarvis is
  // working..." screen before Ideas, Caption, Script and Repurpose; it wasn't
  // real loading, so it only slowed things down. Pages show Jarvis thinking
  // in place when they actually generate something.)
  // Screens that are out of the app (sample data, the Pro page: src/config/features.ts) land on Home,
  // whoever asks for them (a tap, a notification, Ghost's tour, Jarvis, an old link).
  const navigateTo = (requested: Screen) => {
    const nextScreen = resolveScreen(requested);
    if (nextScreen !== 'composer') {
      setComposerQuestDraft(null);
    }
    if (nextScreen === currentScreen) return;
    setPreviousScreen(currentScreen);
    setCurrentScreen(nextScreen);
  };

  // Alert.alert does nothing on react-native-web, so the web uses window.alert
  const showAuthError = (message: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(`Sign-in failed: ${message}`);
    else Alert.alert('Sign-in failed', message);
  };

  // Left the questions, by finishing, going back or swiping: send what was answered
  React.useEffect(() => {
    if (!teaching || currentScreen === 'niche' || currentScreen === 'about') return;
    setTeaching(false);
    creatorBrain.sync();
  }, [teaching, currentScreen]);

  // The profile, and every ideas screen that reads it, uses the creator's own niches
  React.useEffect(() => {
    setUserProfile((prev) => ({ ...prev, niches: selectedNiches }));
  }, [selectedNiches]);

  // Notifications that involve doing something open the right place
  const [showAccountsFromNote, setShowAccountsFromNote] = useState(false);
  // The profile sheet opened from the desktop side menu
  const [showProfileFromMenu, setShowProfileFromMenu] = useState(false);
  React.useEffect(() => {
    const openPlace = (target: NoteTarget | GhostPlace) => {
      if (target === 'accounts') setShowAccountsFromNote(true);
      else if (target === 'teach') startTeaching();
      else if (target === 'home') navigateTo('dashboard');
      else if (target === 'challenge') navigateTo('challenge-detail');
      else navigateTo(target);
    };
    setNotificationHandler(openPlace);
    // Ghost's tour visits the main pages
    setTourNavigator((page) => navigateTo(page));
    // Jarvis's chat sends Ghost to the same places, or to start a post
    setGhostHands({ open: openPlace, compose: openReadyComposer });
    return () => {
      setNotificationHandler(null);
      setGhostHands(null);
    };
  });

  const handleTabNavigation = (tab: TabType) => {
    if (tab === 'home') {
      navigateTo('dashboard');
    } else {
      navigateTo(tab);
    }
  };

  // A new sign-up starts with empty answers, whoever used this device before
  const startSignUp = () => {
    creatorBrain.signedOut();
    navigateTo('niche');
  };

  // Welcome Screen actions
  const handleGetStarted = () => {
    startSignUp();
  };

  const handleOpenSignInFromWelcome = () => {
    navigateTo('signin');
  };

  // Niche Selection actions (Step 1 of Onboarding - 25%)
  const handleBackFromNiche = () => {
    setCurrentScreen(teaching ? 'dashboard' : 'welcome');
  };

  const handleNicheContinue = (niches: string[]) => {
    saveCreatorBrain({ niches }, { later: teaching });
    navigateTo('about');
  };

  const startTeaching = () => {
    setTeaching(true);
    navigateTo('niche');
  };
  const finishTeaching = () => {
    navigateTo('dashboard');
    void requireAIConsent(); // the answers are sent once the creator has said yes to AI
  };

  // "About you" (Creator Brain: topics, goal, voice), still step 1
  const handleAboutContinue = () => {
    navigateTo('plan');
  };

  // Platforms: the last step, after the account exists (connecting needs a signed-in
  // account). No back: the account is made. Continue or skip lands on Home.
  const handlePlatformsContinue = (platforms: string[]) => {
    track('platforms_connected', { count: platforms.length, where: 'signup' });
    setConnectedPlatforms(platforms);
    navigateTo('dashboard');
  };

  // "Your plan" (value before sign-up): keep the chosen idea for their first post
  const handleBackFromPlan = () => {
    setCurrentScreen('about');
  };

  const handlePlanContinue = (idea: { title: string }) => {
    setSelectedIdeaTitle(idea.title);
    setComposerIdeaTitle(idea.title);
    setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
    navigateTo('signup');
  };

  const handlePlatformsSkip = () => {
    navigateTo('dashboard');
  };

  // Sign Up Screen actions (Step 3 of Onboarding - 75%)
  const handleBackFromSignUp = () => {
    setCurrentScreen('plan');
  };

  const handleOpenSignInFromSignUp = () => {
    navigateTo('signin');
  };

  // Email code sign-up / sign-in through Supabase (src/auth/email.ts): the code
  // is emailed first, and the code screen only opens once it has been sent.
  const emailBusy = React.useRef(false);
  // The age they confirmed on the sign-up screen, sent with every code for this sign-up (a resend too)
  const signUpAge = React.useRef<Record<string, unknown> | undefined>(undefined);
  const sendEmailCode = async (email: string, username?: string): Promise<boolean> => {
    try {
      const result = await sendEmailOtp(email, { username, extraData: username ? signUpAge.current : undefined });
      if (result.status === 'sent') return true;
      showAuthError(result.message);
      return false;
    } catch (err) {
      // e.g. EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY not set: say so loudly
      console.error('[auth] email sign-in failed:', err instanceof Error ? err.message : err);
      showAuthError(err instanceof Error ? err.message : 'Could not send the code.');
      return false;
    }
  };

  const handleSignUpSubmit = async (_username: string, _email: string, age?: number) => {
    if (emailBusy.current) return;
    emailBusy.current = true;
    try {
      if (age) signUpAge.current = ageConfirmationData(age);
      if (!(await sendEmailCode(_email, _username))) return;
      setAuthUsername(_username);
      setAuthEmail(_email);
      setVerifyMode('signup');
      navigateTo('verify-code');
    } finally {
      emailBusy.current = false;
    }
  };

  // One-tap sign-up with Apple or Google: the provider has already verified the
  // person, so there is no email code. The age screen asks right after sign-in if
  // the account has no confirmation.
  const handleSocialSignUp = (provider: SocialProvider) => {
    void handleProviderSignIn(provider, 'signup');
  };

  // Apple / Google sign-in and sign-up through Supabase (src/auth/apple.ts, src/auth/google.ts).
  // Google on the web leaves the page and the session is picked up when it comes
  // back (see the session check below); everything else finishes here.
  const providerBusy = React.useRef(false);
  const handleProviderSignIn = async (provider: SocialProvider, mode: 'signup' | 'signin') => {
    if (providerBusy.current) return;
    providerBusy.current = true;
    const label = provider === 'apple' ? 'Apple' : 'Google';
    try {
      const result = provider === 'apple' ? await signInWithApple() : await signInWithGoogle();
      if (result.status === 'signedIn') {
        if (mode === 'signup') {
          justSignedUp.current = true;
          track('signup_completed', { method: provider });
        }
        setVerifyMode(mode);
        // A new account connects its platforms next; signing in goes straight Home
        navigateTo(mode === 'signup' ? 'platforms' : 'dashboard');
      } else if (result.status === 'error') {
        showAuthError(result.message);
      }
      // 'redirecting' (Google on the web) and 'cancelled': nothing to do
    } catch (err) {
      // e.g. EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY not set: say so loudly
      console.error(`[auth] ${label} sign-in failed:`, err);
      showAuthError(err instanceof Error ? err.message : `${label} sign-in failed.`);
    } finally {
      providerBusy.current = false;
    }
  };

  // Sign In Screen actions
  const handleBackFromSignIn = () => {
    setCurrentScreen(previousScreen === 'signin' ? 'welcome' : previousScreen);
  };

  // New here? Start sign-up from step 1 (topics), like Get started does
  const handleCreateAccountFromSignIn = () => {
    startSignUp();
  };

  const handleSignInSubmit = async (_email: string) => {
    if (emailBusy.current) return;
    emailBusy.current = true;
    try {
      if (!(await sendEmailCode(_email))) return;
      setAuthEmail(_email);
      setVerifyMode('signin');
      navigateTo('verify-code');
    } finally {
      emailBusy.current = false;
    }
  };

  // App Review account only (EXPO_PUBLIC_REVIEW_EMAIL): password instead of an emailed code.
  // The sign-in screen shows the error under the field; the session is saved as after a code.
  const handleReviewPasswordSignIn = async (email: string, password: string): Promise<string | null> => {
    try {
      const result = await signInWithReviewPassword(email, password);
      if (result.status !== 'signedIn') return result.message;
      setAuthEmail(email);
      setVerifyMode('signin');
      navigateTo('dashboard');
      return null;
    } catch (err) {
      console.error('[auth] review sign-in failed:', err instanceof Error ? err.message : err);
      return err instanceof Error ? err.message : "Couldn't sign in. Try again.";
    }
  };

  // Verify Code Screen actions
  const handleBackFromVerifyCode = () => {
    if (verifyMode === 'signup') {
      setCurrentScreen('signup');
    } else {
      setCurrentScreen('signin');
    }
  };

  const handleEditEmailFromVerifyCode = () => {
    if (verifyMode === 'signup') {
      setCurrentScreen('signup');
    } else {
      setCurrentScreen('signin');
    }
  };

  // Checks the emailed code with Supabase. On true the code screen celebrates and
  // calls handleVerifyCodeSuccess; the session is already saved, as after Google.
  const handleVerifyCode = async (code: string): Promise<boolean> => {
    try {
      const result = await verifyEmailOtp(authEmail, code);
      if (result.status === 'signedIn') return true;
      showAuthError(result.message);
      return false;
    } catch (err) {
      console.error('[auth] email code check failed:', err instanceof Error ? err.message : err);
      showAuthError(err instanceof Error ? err.message : 'Could not check the code.');
      return false;
    }
  };

  const handleResendCode = () =>
    sendEmailCode(authEmail, verifyMode === 'signup' ? authUsername : undefined);

  const handleVerifyCodeSuccess = (_email: string) => {
    if (verifyMode === 'signup') {
      justSignedUp.current = true;
      track('signup_completed', { method: 'email' });
    }
    // Sign-up connects platforms next (the last step); sign-in lands on Home.
    // Home's day-0 welcome greets new creators after that.
    navigateTo(verifyMode === 'signup' ? 'platforms' : 'dashboard');
  };

  const handleLogout = () => {
    // End the Supabase session (if any) on this device; mock sign-ins have none
    void creatorBrain.finishAiChoice().then(() => {
      creatorBrain.signedOut();
      activeCreator.signedOut();
      signOut().catch((err) => console.warn('[auth] sign-out:', err));
    });
    applySession(null); // clear the profile right away
    navigateTo(Platform.OS === 'web' ? 'signin' : 'welcome');
  };

  // Permanent deletion: the backend removes the data and the sign-in; then this device signs out like a normal logout.
  // A 401 means the session is no longer good: sign out too, so the creator can sign in again and retry.
  const handleDeleteAccount = (typed: string): Promise<string | null> =>
    runAccountDeletion(typed, {
      deleteAccount,
      logout: handleLogout,
      notify: (message) => {
        if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(message);
        else Alert.alert('Signed out', message);
      },
    });

  // The profile (name, handle, photo) is the signed-in user's: built from the
  // session at startup and on every auth change, and cleared on sign-out so the
  // next person never sees the previous one.
  // TODO(profile-save): edits in the profile modal stay local; persist to Supabase user_metadata.
  const [ageGate, setAgeGate] = React.useState(false);
  const appliedIdentity = React.useRef<{ id: string; key: string } | null>(null);
  const knownPro = React.useRef(false);
  // The server decides the plan: it is read at sign-in, whenever the app comes back to the front, and
  // after a purchase until it agrees with the store
  const [planSync] = useState(() =>
    createPlanSync({
      userId: () => appliedIdentity.current?.id ?? null,
      read: (userId) => fetchServerPlan(userId),
      nudge: () => authFetch(PLAN_SYNC_PATH, { method: 'POST' }),
      show: (p) => {
        // Studio is a paid plan: the list of creators is ready when the profile opens
        if (p.plan === 'pro' && !knownPro.current) void refreshCreators();
        knownPro.current = p.plan === 'pro';
        setUserProfile((prev) => ({ ...prev, tier: p.plan, paidTier: p.paidTier, storePlan: p.fromStore, webPlan: p.fromWebsite === true }));
      },
    }),
  );
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void planSync.refresh();
    });
    return () => sub.remove();
  }, [planSync]);
  const sessionSeq = React.useRef(0);
  const applySession = React.useCallback((session: Session | null) => {
    const mine = ++sessionSeq.current;
    if (!session) {
      setAgeGate(false);
      appliedIdentity.current = null;
      knownPro.current = false;
      void cancelFilmReminders();
      clearPersonState();
      resetCreators();
      setTeaching(false);
      setUserProfile((prev) => ({
        ...prev,
        name: '',
        handle: '',
        bio: '',
        niche: '',
        avatarId: undefined,
        avatarSource: undefined,
        customAvatarUri: undefined,
        tier: 'free',
        paidTier: null,
        storePlan: false,
        webPlan: false,
      }));
      return;
    }
    // Any account without an age confirmation (first Google sign-in, or an older account) waits on the age screen
    setAgeGate(needsAgeGate(session.user.user_metadata));
    // A Studio owner may be working as one of their creators: whose things to load is known before any are asked for
    void activeCreator.current().then((creator) => {
      if (mine !== sessionSeq.current) return;
      void refreshStreak(); // the creator's real streak (the card also loads it on open)
      // Sends the sign-up answers, or loads the account's; does nothing when both are in step
      aiConsentFor(creator?.id ?? null);
      creatorBrain.signedIn(creator?.id ?? session.user.id);
      if (creator) void refreshCreators(); // are they still on the account?
      const identity = creator ? { ...EMPTY_IDENTITY, name: creator.name } : profileFromUser(session.user);
      const key = JSON.stringify([creator?.id, identity]);
      const last = appliedIdentity.current;
      // Token refreshes keep the same user and details: do not overwrite local edits.
      if (last && last.id === session.user.id && last.key === key) return;
      appliedIdentity.current = { id: session.user.id, key };
      // A brand-new creator gets the welcome email and the start of the email sequence (the backend sends it at most once)
      void requestWelcome(session.user, { post: () => apiClient.post<{ welcomed?: boolean }>('/api/onboarding/welcome') });
      // The plan comes from the backend; if it cannot be read the creator stays on what they had (free by default)
      void planSync.refresh();
      setUserProfile((prev) => ({
        ...prev,
        name: identity.name,
        handle: identity.handle,
        avatarId: identity.avatarUrl ? 'custom' : undefined,
        avatarSource: undefined,
        customAvatarUri: identity.avatarUrl ?? undefined,
      }));
    });
  }, []);
  // Renamed in the profile, or on another phone
  const workingName = workingAs?.name;
  React.useEffect(() => {
    if (workingName) setUserProfile((prev) => ({ ...prev, name: workingName }));
  }, [workingName]);

  React.useEffect(() => {
    void consentStore.load();
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    getCurrentSession()
      .then((session) => {
        if (cancelled) return;
        applySession(session);
      })
      .catch((err) => console.error('[auth] could not read the profile:', err));
    const stop = onAuthChange((session, event) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT') creatorBrain.signedOut();
      if (event === 'SIGNED_OUT') activeCreator.signedOut();
      applySession(session);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [applySession]);

  // A saved Supabase session (or, on the web, one coming back from Google) skips
  // the welcome / sign-in screens. Without the EXPO_PUBLIC_SUPABASE_* settings this
  // logs the error and the app carries on with its sample-data sign-in.
  React.useEffect(() => {
    let cancelled = false;
    getCurrentSession()
      .then((session) => {
        if (cancelled || !session) return;
        setCurrentScreen(prev => (prev === 'welcome' || prev === 'signin' ? 'dashboard' : prev));
      })
      .catch((err) => console.error('[auth] could not restore the session:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  // Web: the website and the backend send people here with a note on the address
  // (?ref= a referral link, ?payment=success / ?cancelled=true from checkout, ?connected= and
  // ?error= from a connect). Keep the referral code until signup, show one toast, then clean the
  // address so a refresh does not repeat it. See src/api/landingParams.ts.
  const [landingToast, setLandingToast] = useState<string | null>(null);
  // Taken back from a creator without asking (removed, or Studio ended): said once, after the redraw
  const [switchNotice, setSwitchNotice] = useState(takeSwitchNotice);
  React.useEffect(() => {
    if (!switchNotice) return;
    const timer = setTimeout(() => setSwitchNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [switchNotice]);
  const say = (text: string) => {
    setLandingToast(text);
    setTimeout(() => setLandingToast(null), 6000);
  };
  // Web: a plan chosen on the website is paid for once the creator is signed in and on Home
  const [billing, setBilling] = useState(false);
  React.useEffect(() => {
    if (Platform.OS !== 'web' || currentScreen !== 'dashboard') return;
    void getCurrentSession()
      .then(async (session) => {
        if (!session) return;
        const choice = takePlanChoice(window.localStorage);
        if (choice) {
          setLandingToast('Opening the payment page…');
          const problem = await openCheckout(choice, payDeps, window.localStorage);
          if (problem) say(problem);
        }
        setBilling(await hasBilling(session.user.id, getSupabase() as unknown as BillingClient));
      })
      .catch(() => undefined);
  }, [currentScreen]);
  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const choice = readPlanChoice(window.location.search);
    if (choice) {
      keepPlanChoice(choice, window.localStorage);
      window.history.replaceState(null, '', stripPlanChoice(window.location.pathname + window.location.search + window.location.hash));
    }
    const params = parseLandingParams(window.location.search);
    if (!hasLandingParams(params)) return;
    rememberReferral(params.ref, localReferralStore);
    const here = window.location.pathname + window.location.search + window.location.hash;
    window.history.replaceState(null, '', stripLandingParams(here, params));
    const paid = !!(params.payment || params.cancelled) && takeCheckoutStarted(window.localStorage);
    const text = landingNotice(params, PAYMENTS_ENABLED || paid);
    if (text) {
      setLandingToast(text);
      setTimeout(() => setLandingToast(null), 4500);
    }
    // The plan arrives through the billing webhook, a moment after checkout: look again a few times
    if (params.payment === 'success') {
      if (paid) void getCurrentSession().then((session) => session && apiClient.post('/api/payments/stripe/sync')).catch(() => undefined);
      [0, 4000, 10000].forEach((delay) =>
        setTimeout(() => {
          void planSync.refresh();
        }, delay),
      );
    }
  }, []);

  // A referral code kept from the link is claimed once the creator is signed in (the backend
  // links it to the referrer). It stays kept if that fails, and is tried again at the next sign-in.
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    const claim = () =>
      void claimStoredReferral({
        store: localReferralStore,
        post: (code) => apiClient.post('/api/referral/claim', { code }),
      });
    getCurrentSession().then((session) => session && claim()).catch(() => undefined);
    return onAuthChange((session) => {
      if (session) claim();
    });
  }, []);

  const getTransitionType = (screen: Screen): ScreenTransitionType => {
    if (
      screen === 'dashboard' ||
      screen === 'quests' ||
      screen === 'growth' ||
      screen === 'create' ||
      screen === 'schedule'
    ) {
      return 'tab';
    }
    if (
      screen === 'welcome' ||
      screen === 'signup' ||
      screen === 'signin' ||
      screen === 'niche' ||
      screen === 'about' ||
      screen === 'platforms' ||
      screen === 'plan' ||
      screen === 'verify-code'
    ) {
      return 'push';
    }
    // Every other page opens like an iPhone page: in from the right
    return 'push';
  };

  const getBackScreen = (screen: Screen): Screen | null => {
    switch (screen) {
      case 'signup':
        return 'plan';
      case 'plan':
        return 'about';
      case 'signin':
        return Platform.OS === 'web' ? null : 'welcome';
      case 'verify-code':
        return verifyMode === 'signup' ? 'signup' : 'signin';
      case 'niche':
        if (teaching) return 'dashboard';
        return Platform.OS === 'web' ? null : 'welcome';
      case 'about':
        return 'niche';
      case 'platforms':
        return null;
      case 'mission-detail':
        return 'dashboard';
      case 'challenge-detail':
        return 'quests';
      case 'idea-detail':
        return 'create';
      case 'composer':
        return previousScreen && previousScreen !== 'composer' ? previousScreen : 'create';
      case 'content-angle':
        return 'create';
      case 'script':
        return 'create';
      case 'caption':
        return 'create';
      case 'repurpose':
        return 'create';
      case 'jarvis-pro':
        return 'dashboard';
      case 'audience-breakdown':
        return 'growth';
      case 'post-performance':
        return 'growth';
      case 'platform-growth':
        return 'growth';
      case 'voice-studio':
        return 'create';
      case 'hook-studio':
        return 'create';
      case 'video-lab':
        return 'create';
      case 'clip-maker':
      case 'video-editor':
      case 'video-packs':
        return 'video-lab';
      case 'studio-sound':
        return 'video-editor';
      case 'viral-coach':
        return 'create';
      case 'autopilot':
        return 'create';
      case 'schedule':
        return 'dashboard';
      default:
        return null;
    }
  };

  // Desktop: the side menu replaces the bottom tab bar once you're in the app
  const breakpoint = useBreakpoint();
  const SIDEBAR_FOR: Partial<Record<Screen, SidebarId>> = {
    dashboard: 'home', 'mission-detail': 'home', 'jarvis-pro': 'home',
    create: 'create', autopilot: 'create', 'idea-detail': 'create', composer: 'create', 'content-angle': 'create', script: 'create', caption: 'create',
    quests: 'quests', 'challenge-detail': 'quests',
    growth: 'growth', 'audience-breakdown': 'growth', 'post-performance': 'growth', 'platform-growth': 'growth',
    schedule: 'schedule', repurpose: 'repurpose', 'hook-studio': 'hook-studio', 'voice-studio': 'voice-studio',
    // Video Lab and Viral Coach are hidden in v1 (DEMO_SCREENS in src/config/features.ts)
    'video-lab': 'create', 'clip-maker': 'create', 'video-editor': 'create', 'studio-sound': 'create', 'video-packs': 'create',
    'viral-coach': 'growth',
  };
  const inApp = currentScreen in SIDEBAR_FOR;
  // Side menu: desktop, and tablets in a browser. Phones in a browser get the
  // slim web header with a menu drawer instead of the app's tab bar.
  const webSidebar = useWebSidebar();
  const showSidebar = webSidebar && inApp;
  const showMobileBar = IS_WEB_APP && inApp && !webSidebar;
  // Desktop web: sign-up and sign-in get a website header across the top
  const AUTH_STEP: Partial<Record<Screen, number | null>> = {
    niche: 0, about: 0, plan: 1, signup: 2,
    'verify-code': verifyMode === 'signup' ? 3 : null,
    platforms: 4,
    signin: null, 'reset-password': null,
  };
  const showAuthHeader = (IS_WEB_APP || breakpoint === 'desktop') && currentScreen in AUTH_STEP;
  const authStep = teaching ? null : AUTH_STEP[currentScreen] ?? null;
  const signingUp = authStep !== null;
  const authBack = getBackScreen(currentScreen);

  // Desktop web app: a top bar on every signed-in page, and the Today panel
  // on the right of the main pages when the window is wide enough
  const { width: windowW } = useWindowDimensions();
  // The side tab bar for big screens: the page on show hands it up here
  const railRef = React.useRef<{ owner: object; props: FloatingTabBarProps } | null>(null);
  const [railTab, setRailTab] = useState<TabType | null>(null);
  const railHost = React.useMemo<TabRailHost>(
    () => ({
      show: (owner, props) => {
        if (props) {
          railRef.current = { owner, props };
          setRailTab(props.activeTab);
        } else if (railRef.current?.owner === owner) {
          railRef.current = null;
          setRailTab(null);
        }
      },
    }),
    [],
  );

  const MAIN_PAGES: Screen[] = ['dashboard', 'create', 'quests', 'growth', 'schedule', 'repurpose', 'hook-studio', 'voice-studio', 'video-lab', 'viral-coach'];
  // Every signed-in page except the studios (they have their own panel) gets the Today panel
  const RAIL_PAGES: Screen[] = [
    'dashboard', 'create', 'quests', 'growth', 'schedule',
    'composer', 'idea-detail', 'content-angle', 'script', 'caption', 'mission-detail', 'challenge-detail',
    'jarvis-pro', 'audience-breakdown', 'post-performance', 'platform-growth',
  ];
  const wideEnough = windowW >= 1360;
  const showRail = showSidebar && RAIL_PAGES.includes(currentScreen) && wideEnough;
  const STUDIO_FOR: Partial<Record<Screen, StudioKind>> = { repurpose: 'repurpose', 'hook-studio': 'hook', 'voice-studio': 'voice' };
  const studioRail = showSidebar && wideEnough ? STUDIO_FOR[currentScreen] : undefined;
  const PAGE_TITLE: Partial<Record<Screen, string>> = {
    composer: 'New post', 'idea-detail': 'Idea', 'content-angle': 'Ideas', script: 'Script', caption: 'Caption',
    autopilot: 'Autopilot', 'mission-detail': 'Today’s quest', 'challenge-detail': 'Weekly challenge', 'jarvis-pro': 'Plans',
    'audience-breakdown': 'Your audience', 'post-performance': 'Post performance', 'platform-growth': 'Platform growth',
    'clip-maker': 'Clip Maker', 'video-editor': 'Edit & Captions', 'studio-sound': 'Studio Sound', 'video-packs': 'Dub & Avatar',
  };
  const innerBack = MAIN_PAGES.includes(currentScreen) ? null : getBackScreen(currentScreen);
  // Going back (to the parent page, or from an inner page to a main one)
  // plays the slide the other way
  const goingBack =
    getBackScreen(previousScreen) === currentScreen ||
    (previousScreen in SIDEBAR_FOR && !MAIN_PAGES.includes(previousScreen) && MAIN_PAGES.includes(currentScreen));
  const desktopTier: 'free' | 'pro' = userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free';
  const desktopPersona: 'new' | 'returning' = (userPersona || userProfile?.userPersona) === 'returning' ? 'returning' : 'new';
  const openBlankComposer = (title?: string) => {
    setComposerQuestDraft(null);
    setComposerIdeaGoal(null);
    setComposerIdeaPlatform(undefined);
    setComposerFilmStyle(undefined);
    setComposerIdeaFormat(undefined);
    // A blank post still starts from a friendly idea Jarvis can reshape
    setComposerIdeaTitle(title || 'One thing I wish I knew before I started creating');
    navigateTo('composer');
  };
  setComposerOpener(openBlankComposer);
  // From Jarvis's chat: the composer opens with the caption he wrote, not just the topic
  const openReadyComposer = (title: string, ready?: { caption?: string; tags?: string[]; platform?: string }) => {
    openBlankComposer(title);
    if (!ready?.caption) return;
    setComposerIdeaGoal({ caption: ready.caption, tags: ready.tags });
    if (ready.platform) setComposerIdeaPlatform(ready.platform);
  };

  // The iPhone widget: keep it on the real streak, and open what a tap on it asks for
  React.useEffect(() => watchStreakWidget(), []);
  useWidgetLink(inApp && !showSplash && !ageGate, (place) => (place === 'create' ? openBlankComposer() : navigateTo('dashboard')));

  // Video Lab + Viral Coach are parked for after v1 (design/video-lab)

  // The side menu (desktop/tablet), also shown in the phone menu drawer
  const renderMenu = (close?: () => void) => (
    <AppSidebar
      fill={!!close}
      active={SIDEBAR_FOR[currentScreen] ?? null}
      profile={userProfile}
      onNavigate={(id) => { close?.(); navigateTo(SIDEBAR_SCREEN[id] as Screen); }}
      onOpenProfile={() => { close?.(); setShowProfileFromMenu(true); }}
      onOpenPro={() => { close?.(); navigateTo('jarvis-pro'); }}
      persona={desktopPersona}
      onToggleTier={() => requestTier(desktopTier === 'pro' ? 'free' : 'pro')}
      onTogglePersona={handleTogglePersona}
    />
  );

  // The mascot's resting mood follows where you are, and it says hello when you
  // arrive (welcome back for returning creators). Never guilt, only warmth.
  const MASCOT_MOOD: Partial<Record<Screen, Emotion>> = {
    dashboard: 'calm', create: 'idea', 'idea-detail': 'idea', 'content-angle': 'thinking',
    composer: 'working', script: 'working', caption: 'working',
    quests: 'determined', 'mission-detail': 'determined', 'challenge-detail': 'determined',
    growth: 'happy', 'audience-breakdown': 'happy', 'post-performance': 'love', 'platform-growth': 'happy',
    schedule: 'calm', repurpose: 'idea', 'hook-studio': 'idea', 'voice-studio': 'happy', 'jarvis-pro': 'cool',
    'video-lab': 'excited', 'clip-maker': 'idea', 'video-editor': 'working', 'studio-sound': 'calm', 'video-packs': 'excited', 'viral-coach': 'cool',
  };
  // Jarvis chat: the button shows on every signed-in page on wide screens, and
  // on the main pages on phones (inner pages have their own bottom buttons).
  // Not where the right panel already has its Ask Jarvis card (no doubles).
  const showJarvisButton = inApp && !showRail && (webSidebar || MAIN_PAGES.includes(currentScreen));
  const phoneTabBar = !IS_WEB_APP && !webSidebar;
  const jarvisBottom = (initialWindowMetrics?.insets.bottom ?? 0) + (phoneTabBar ? 104 : 20);
  React.useEffect(() => {
    setJarvisContext({ persona: desktopPersona, niches: selectedNiches.length ? selectedNiches : userProfile?.niches ?? [], platforms: connectedPlatforms });
  });
  React.useEffect(() => {
    if (!inApp) closeJarvis();
  }, [inApp]);
  const greeted = React.useRef(false);
  // The first time you open a page, the mascot points out what it's for
  const MASCOT_TIPS: Partial<Record<Screen, string>> = {
    create: 'Pick an idea you like, or ask Jarvis for a fresh one.',
    quests: 'Quests are small goals. Finish one to earn a badge!',
    growth: 'This is how your posts are doing. I’ll point out what works.',
    schedule: 'Plan your posts here and I’ll remind you when it’s time.',
    repurpose: 'Turn one video into posts for every platform.',
    'hook-studio': 'A strong first line keeps people watching. Let’s find yours.',
    'voice-studio': 'Teach me how you talk so everything sounds like you.',
  };
  React.useEffect(() => {
    preloadMascot();
    // Any activity keeps the mascot awake; leave the app alone and it naps
    mascotActivity();
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const wake = () => mascotActivity();
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    events.forEach((e) => document.addEventListener(e, wake, { passive: true }));
    return () => events.forEach((e) => document.removeEventListener(e, wake));
  }, []);
  React.useEffect(() => {
    const mood = MASCOT_MOOD[currentScreen];
    if (mood) setMascotBaseline(mood);
    const tip = MASCOT_TIPS[currentScreen];
    if (tip) tipOnce(currentScreen, tip);
    if (currentScreen === 'dashboard' && justSignedUp.current) {
      justSignedUp.current = false;
      if (desktopPersona === 'new' && desktopTier === 'free') {
        // Ghost says hello through the tour instead
        greeted.current = true;
        closeJarvis();
        setTimeout(startTour, 1100);
      }
    }
    if (currentScreen === 'dashboard' && !greeted.current) {
      greeted.current = true;
      const returning = (userPersona || userProfile?.userPersona) === 'returning';
      setTimeout(() => mascotReact(returning ? 'welcomeBack' : 'hello'), 700);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScreen]);

  // Without the animated opening (web, or a light/dark redraw), drop the launch logo once fonts are in
  React.useEffect(() => {
    if ((fontsLoaded || fontError) && !showSplash) NativeSplash.hide();
  }, [fontsLoaded, fontError, showSplash]);

  // Not once the owner has moved on: a last draw of the old page must not put its profile back
  const drawnFor = React.useRef(getDrawing()).current;
  if (drawnFor === getDrawing()) Object.assign(kept, { showSplash, currentScreen, previousScreen, teaching, connectedPlatforms, userPersona, userProfile });

  // Hold on the brand background for the split second fonts take to load,
  // so text never flashes in the system font. On error, fall back gracefully.
  if (!fontsLoaded && !fontError) {
    return <View style={styles.container} />;
  }

  // Draws one screen. Used for the screen on show, and for the earlier
  // page underneath while you swipe back.
  const renderScreen = (currentScreen: Screen) => (
    <>
          {currentScreen === 'welcome' && (
            <WelcomeScreen
              onGetStarted={handleGetStarted}
              onSignIn={handleOpenSignInFromWelcome}
            />
          )}

        {currentScreen === 'plan' && (
          <PlanPreviewScreen
            niches={selectedNiches}
            platforms={connectedPlatforms}
            onBack={handleBackFromPlan}
            onContinue={handlePlanContinue}
          />
        )}

        {currentScreen === 'signup' && (
          <SignUpScreen
            onBack={handleBackFromSignUp}
            onSignIn={handleOpenSignInFromSignUp}
            onSubmit={handleSignUpSubmit}
            onSocialSignUp={handleSocialSignUp}
            savedIdeaTitle={selectedIdeaTitle}
          />
        )}

        {currentScreen === 'signin' && (
          <SignInScreen
            onBack={Platform.OS === 'web' ? undefined : handleBackFromSignIn}
            onCreateAccount={handleCreateAccountFromSignIn}
            onSubmit={handleSignInSubmit}
            onPasswordSubmit={handleReviewPasswordSignIn}
            onSocialSignIn={(provider) => void handleProviderSignIn(provider, 'signin')}
          />
        )}

        {currentScreen === 'verify-code' && (
          <VerifyCodeScreen
            mode={verifyMode}
            email={authEmail}
            username={authUsername}
            onBack={handleBackFromVerifyCode}
            onEditEmail={handleEditEmailFromVerifyCode}
            onSuccess={handleVerifyCodeSuccess}
            onVerify={handleVerifyCode}
            onResend={handleResendCode}
          />
        )}

        {currentScreen === 'niche' && (
          <NicheSelectionScreen
            onBack={Platform.OS === 'web' && !teaching ? undefined : handleBackFromNiche}
            onContinue={handleNicheContinue}
            initial={selectedNiches}
          />
        )}

        {currentScreen === 'about' && (
          <AboutYouScreen niches={selectedNiches} onBack={() => navigateTo('niche')} onContinue={teaching ? finishTeaching : handleAboutContinue} />
        )}

        {currentScreen === 'platforms' && (
          <PlatformConnectScreen
            onContinue={handlePlatformsContinue}
            onSkipLater={handlePlatformsSkip}
          />
        )}


        {currentScreen === 'dashboard' && (
          (
            <DashboardScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToFree={() => requestTier('free')}
              onOpenVoiceStudio={() => {
                setVoiceScript(undefined);
                navigateTo('voice-studio');
              }}
              onOpenHookStudio={() => navigateTo('hook-studio')}
              onLogout={handleLogout}
              onStartMission={() => navigateTo('mission-detail')}
              onOpenQuest={() => navigateTo('quests')}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onSwitchToPro={() => {
                requestTier('pro');
              }}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onOpenSchedule={() => navigateTo('schedule')}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'mission-detail' && (
          (
            <MissionDetailScreen
              onBack={() => navigateTo(previousScreen ? previousScreen : 'quests')}
              onSwitchToFree={() => requestTier('free')}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onSwitchToPro={() => requestTier('pro')}
              onLogout={handleLogout}
              onOpenCreateIdea={() => navigateTo('create')}
              onOpenScript={(title) => {
                setSelectedIdeaTitle(title);
                setOpenedScript(undefined);
                navigateTo('script');
              }}
              onOpenIdeaAngle={() => navigateTo('content-angle')}
              onOpenPostComposer={(title, platform) => {
                if (title) setComposerIdeaTitle(title);
                setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
                navigateTo('composer');
              }}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'create' && (
          (
            <CreateScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onOpenVoiceStudio={() => {
                setVoiceScript(undefined);
                navigateTo('voice-studio');
              }}
              onOpenHookStudio={() => navigateTo('hook-studio')}
              onOpenAutopilot={() => navigateTo('autopilot')}
              onOpenViralCoach={() => navigateTo('viral-coach')}
              onLogout={handleLogout}
              onOpenSchedule={() => navigateTo('schedule')}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onOpenIdeaDetail={(title) => {
                if (title) setSelectedIdeaTitle(title);
                navigateTo('idea-detail');
              }}
              onOpenPostComposer={(title, platform, caption) => {
                if (title) setComposerIdeaTitle(title);
                // A saved draft opens with everything that was written
                setComposerIdeaGoal(caption ? { caption } : null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
                navigateTo('composer');
              }}
              onOpenIdeaAngle={() => navigateTo('content-angle')}
              onOpenScript={(title, saved) => {
                if (title) setSelectedIdeaTitle(title);
                setOpenedScript(saved);
                navigateTo('script');
              }}
              onOpenCaption={(title) => {
                if (title) setSelectedIdeaTitle(title);
                navigateTo('caption');
              }}
              onOpenRepurpose={(title?: string) => {
                setRepurposeText(title ?? '');
                setStudioVideo(undefined);
                navigateTo('repurpose');
              }}
              onNavigateTab={handleTabNavigation}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onSwitchToPro={() => {
                requestTier('pro');
              }}
              onSwitchToFree={() => {
                requestTier('free');
              }}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'schedule' && (
          (
            <ScheduleScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToPro={() => requestTier('pro')}
              onSwitchToFree={() => requestTier('free')}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onBack={() => navigateTo(previousScreen ? previousScreen : 'dashboard')}
              onLogout={handleLogout}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onOpenCreateIdea={() => navigateTo('create')}
              onOpenPostComposer={(title, platform) => {
                if (title) setComposerIdeaTitle(title);
                setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
                navigateTo('composer');
              }}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'growth' && (
          (
            <GrowthScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToFree={() => requestTier('free')}
              onBackToDashboard={() => navigateTo('dashboard')}
              onLogout={handleLogout}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onSwitchToPro={() => {
                requestTier('pro');
              }}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onOpenAudienceBreakdown={() => navigateTo('audience-breakdown')}
              onOpenPostPerformance={() => navigateTo('post-performance')}
              onOpenPlatformGrowth={() => navigateTo('platform-growth')}
              onNavigateTab={handleTabNavigation}
              onOpenSchedule={() => navigateTo('schedule')}
              onOpenIdeas={() => navigateTo('content-angle')}
              onOpenChallenge={() => navigateTo('challenge-detail')}
              onMakeMoreLikeThis={(video) => {
                setStudioVideo(video);
                setSelectedIdeaTitle(video.name);
                navigateTo('repurpose');
              }}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {/* Reachable only in builds with a plans page (PLANS_PAGE, src/config/features.ts) */}
        {currentScreen === 'jarvis-pro' && (
          <PlansScreen
            testMode={PAYMENTS_TEST}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'dashboard')}
            userProfile={userProfile}
            confirmPlan={planSync.confirm}
            paysOnWebsite={async () => {
              const id = appliedIdentity.current?.id;
              const plan = id ? await fetchServerPlan(id) : null;
              return plan && plan.fromWebsite === true;
            }}
            refreshPlan={() => void planSync.refresh({ askStore: true })}
          />
        )}

        {currentScreen === 'quests' && (
          (
            <QuestsScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onOpenVoiceStudio={() => {
                setVoiceScript(undefined);
                navigateTo('voice-studio');
              }}
              onOpenHookStudio={() => navigateTo('hook-studio')}
              onSwitchToFree={() => requestTier('free')}
              onBackToDashboard={() => navigateTo('dashboard')}
              onLogout={handleLogout}
              onOpenMissionDetail={() => navigateTo('mission-detail')}
              onOpenCommunityChallenge={() => navigateTo('challenge-detail')}
              onOpenSchedule={() => navigateTo('schedule')}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onSwitchToPro={() => {
                requestTier('pro');
              }}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'challenge-detail' && (
          <ChallengeDetailScreen
            onBackToDashboard={() => navigateTo('quests')}
            userPersona={userPersona}
            onTogglePersona={handleTogglePersona}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onSwitchToPro={() => requestTier('pro')}
            onLogout={handleLogout}
            onOpenComposer={(idea?: string, platform?: string, questDraft?: any) => {
              if (idea) setComposerIdeaTitle(idea);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              if (questDraft) {
                setComposerQuestDraft(questDraft);
              } else {
                setComposerQuestDraft(null);
              }
              navigateTo('composer');
            }}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'idea-detail' && (
          <IdeaDetailScreen
            ideaTitle={selectedIdeaTitle}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
            onLogout={handleLogout}
            onOpenSchedule={() => navigateTo('schedule')}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onOpenPostComposer={(title) => {
              if (title) setComposerIdeaTitle(title);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              setComposerQuestDraft(null);
              navigateTo('composer');
            }}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'composer' && (
          <PostComposerScreen
            ideaTitle={composerIdeaTitle}
            ideaGoal={composerIdeaGoal}
            initialPlatform={composerIdeaPlatform}
            initialFilmStyle={composerFilmStyle}
            questDraft={composerQuestDraft}
            initialFormat={composerIdeaFormat}
            attachedAudio={composerAttachedAudio}
            onClearAttachedAudio={() => setComposerAttachedAudio(null)}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
            onLogout={handleLogout}
            onOpenSchedule={() => navigateTo('schedule')}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'content-angle' && (
          (
            <ContentAngleScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToFree={() => requestTier('free')}
              onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
              onLogout={handleLogout}
              onOpenSchedule={() => navigateTo('schedule')}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onUseIdea={handleUseIdea}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'viral-coach' && (
          <ViralCoachScreen
            onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
            onLogout={handleLogout}
            onNavigateTab={handleTabNavigation}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onSwitchToFree={() => requestTier('free')}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'script' && (
          (
            <ScriptScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToFree={() => requestTier('free')}
              onOpenVoiceStudio={(script) => {
                setVoiceScript(script);
                navigateTo('voice-studio');
              }}
              ideaTitle={selectedIdeaTitle}
              saved={openedScript?.title === selectedIdeaTitle ? openedScript : undefined}
              format={composerIdeaFormat}
              onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
              onLogout={handleLogout}
              onOpenSchedule={() => navigateTo('schedule')}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onUseAsPost={(scriptData) => {
                if (scriptData.hook) setComposerIdeaTitle(scriptData.hook);
                setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
                navigateTo('composer');
              }}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'caption' && (
          (
            <CaptionScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToFree={() => requestTier('free')}
              ideaTitle={selectedIdeaTitle}
              onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
              onLogout={handleLogout}
              onOpenSchedule={() => navigateTo('schedule')}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              onAddToPost={(captionText, hashtags, topic) => {
                // The caption goes into the composer's caption box (not the idea title)
                if (topic) setComposerIdeaTitle(topic);
                setComposerIdeaGoal({
                  caption: captionText,
                  tags: (hashtags || '').split(/\s+/).filter((t) => t.startsWith('#')),
                });
                navigateTo('composer');
              }}
              onNavigateTab={handleTabNavigation}
              userProfile={userProfile}
              onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
            />
          )
        )}

        {currentScreen === 'repurpose' &&
          ((
            // Free and Pro share the glass Repurpose studio (Pro: unlimited + plan the order)
            <RepurposeScreen
              tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
              onSwitchToFree={() => requestTier('free')}
              ideaTitle={repurposeText}
              userProfile={userProfile}
              userPersona={userPersona}
              onTogglePersona={handleTogglePersona}
              onSwitchToPro={() => requestTier('pro')}
              onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
              onNavigateTab={handleTabNavigation}
              onOpenJarvisPro={() => navigateTo('jarvis-pro')}
              initialVideo={studioVideo}
              onFilmIdea={(title, style) => {
                handleUseIdea(title, 'short video');
                setComposerFilmStyle(style);
              }}
              onUseVersion={(caption, platform, idea) => {
                setComposerIdeaTitle(idea);
                setComposerIdeaGoal({ caption });
                setComposerIdeaPlatform(platform);
                setComposerFilmStyle(undefined);
                navigateTo('composer');
              }}
            />
          ))}

        {currentScreen === 'voice-studio' && (
          <VoiceStudioScreen
            initialScript={voiceScript}
            userPersona={userPersona}
            onTogglePersona={handleTogglePersona}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
            onLogout={handleLogout}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onOpenPostComposer={(prefillTitle, attachedAudio) => {
              if (prefillTitle) setComposerIdeaTitle(prefillTitle);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              if (attachedAudio) setComposerAttachedAudio(attachedAudio);
              navigateTo('composer');
            }}
            onSwitchToFree={() => {
              if (userProfile) {
                setUserProfile({ ...userProfile, tier: 'free' });
              }
            }}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'hook-studio' && (
          <HookStudioScreen
            ideaTitle={selectedIdeaTitle}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'create')}
            onLogout={handleLogout}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onSwitchToFree={() => requestTier('free')}
            onUseHook={(title, hook, style) => {
              setComposerQuestDraft(null);
              setComposerIdeaTitle(title);
              setComposerIdeaGoal({ hook });
              setComposerIdeaPlatform(undefined);
              setComposerFilmStyle(style);
              navigateTo('composer');
            }}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'autopilot' && (
          <AutopilotScreen
            onBack={() => navigateTo('create')}
            onLogout={handleLogout}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onSwitchToFree={() => requestTier('free')}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'platform-growth' && (
          <PlatformGrowthScreen
            tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'growth')}
            onOpenRepurpose={() => {
              setRepurposeText('');
              setStudioVideo(undefined);
              navigateTo('repurpose');
            }}
            onLogout={handleLogout}
            onOpenSchedule={() => navigateTo('schedule')}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onOpenComposer={(prefillTitle) => {
              if (prefillTitle) setComposerIdeaTitle(prefillTitle);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              navigateTo('composer');
            }}
            onOpenScript={(prefillTitle) => {
              if (prefillTitle) setSelectedIdeaTitle(prefillTitle);
              setOpenedScript(undefined);
              navigateTo('script');
            }}
            onOpenContentAngle={() => navigateTo('content-angle')}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'post-performance' && (
          <PostPerformanceScreen
            tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
            onBack={() => navigateTo(previousScreen ? previousScreen : 'growth')}
            onMakeMoreLikeThis={(video) => {
              setStudioVideo(video);
              setSelectedIdeaTitle(video.name);
              navigateTo('repurpose');
            }}
            onReuseOpening={(title, hook) => {
              setComposerQuestDraft(null);
              setComposerIdeaTitle(title);
              setComposerIdeaGoal({ hook });
              setComposerIdeaPlatform('tiktok');
              setComposerFilmStyle('talking');
              navigateTo('composer');
            }}
            onLogout={handleLogout}
            onOpenSchedule={() => navigateTo('schedule')}
            onOpenAudienceBreakdown={() => navigateTo('audience-breakdown')}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onOpenComposer={(prefillTitle) => {
              if (prefillTitle) setComposerIdeaTitle(prefillTitle);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              navigateTo('composer');
            }}
            onOpenScript={(prefillTitle) => {
              if (prefillTitle) setSelectedIdeaTitle(prefillTitle);
              setOpenedScript(undefined);
              navigateTo('script');
            }}
            onOpenContentAngle={() => navigateTo('content-angle')}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}

        {currentScreen === 'audience-breakdown' && (
          <AudienceBreakdownScreen
            tier={userProfile?.tier === 'pro' || userProfile?.tier === 'founding' ? 'pro' : 'free'}
            onBack={() => navigateTo('growth')}
            onLogout={handleLogout}
            onOpenSchedule={() => navigateTo('schedule')}
            onOpenJarvisPro={() => navigateTo('jarvis-pro')}
            onOpenPlatformConnect={() => navigateTo('platforms')}
            onOpenPostPerformance={() => navigateTo('post-performance')}
            onOpenPlatformGrowth={() => navigateTo('platform-growth')}
            onOpenCreate={(prefillTopic) => {
              if (prefillTopic) setComposerIdeaTitle(prefillTopic);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              navigateTo('create');
            }}
            onOpenPostComposer={(prefillTitle) => {
              if (prefillTitle) setComposerIdeaTitle(prefillTitle);
              setComposerIdeaGoal(null);
                setComposerIdeaPlatform(undefined); setComposerFilmStyle(undefined);
              navigateTo('composer');
            }}
            onNavigateTab={handleTabNavigation}
            userProfile={userProfile}
            onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
          />
        )}
    </>
  );

  // Big screens (tablet, the open iPhone Duo) show the page as a centred
  // column. The swipe area still spans the full width so swipe back works from
  // the real screen edge, and the page's glow and tab bar know the side space.
  const pageColumn = inApp && breakpoint === 'tablet' && !showSidebar;
  const sideGap = pageColumn ? Math.max(0, (windowW - 720) / 2) : 0;
  // Plain object (not a hook): this runs after the app's early returns
  const columnBleed = { top: 0, bottom: 0, left: sideGap, right: sideGap, gap: sideGap };
  return (
    <GestureHandlerRootView style={styles.fill}>
    <TabRailHostContext.Provider value={railHost}>
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <AccountActionsContext.Provider
      value={{
        onLogout: handleLogout,
        onDeleteAccount: handleDeleteAccount,
        onTeachJarvis: startTeaching,
        refreshPlan: () => void planSync.refresh(),
        ...(billing ? { onOpenBilling: () => void openBilling(payDeps).then((problem) => problem && say(problem)) } : {}),
        ...(PLANS_PAGE ? { onOpenPlans: () => navigateTo('jarvis-pro') } : {}),
      }}
    >
      <View style={styles.container} onStartShouldSetResponderCapture={() => { if (Platform.OS !== 'web') mascotActivity(); return false; }}>
        <StatusBar style={isDark() ? 'light' : 'dark'} />
        <BrandToast message={switchNotice ?? connectNotice ?? planNotice ?? landingToast} />
        <ConsentBanner />
        {ageGate ? (
          <AgeGate
            onConfirm={async () => {
              const ok = await confirmAge({
                updateUserData: async (data) => !(await getSupabase().auth.updateUser({ data })).error,
                signOut,
              });
              if (ok) setAgeGate(false);
              return ok;
            }}
            onDecline={() => void declineAge({ signOut }).then(() => { creatorBrain.signedOut(); applySession(null); navigateTo(Platform.OS === 'web' ? 'signin' : 'welcome'); })}
          />
        ) : null}

        <CreatorFrame show={inApp && !ageGate}>
        <View style={showSidebar ? styles.desktopRow : styles.fill}>
          {showSidebar && renderMenu()}
          <View style={styles.fill}>
            {showAuthHeader && (
              <WebAuthHeader
                step={authStep}
                onBack={authBack ? () => navigateTo(authBack) : undefined}
                switchLabel={signingUp ? 'Already have an account?' : 'New here?'}
                switchAction={teaching ? undefined : signingUp ? 'Sign in' : 'Create an account'}
                onSwitch={() => (signingUp ? navigateTo('signin') : startSignUp())}
              />
            )}
            {/* Tablet: the page sits in a centred column over the brand glows.
                Desktop: the page fills the space beside the side menu, under a
                top bar, with the Today panel on the right of the main pages. */}
            {inApp && breakpoint !== 'phone' && <GlassBackdrop />}
            {showSidebar && (
              <WebTopBar
                profile={userProfile}
                persona={desktopPersona}
                tier={desktopTier}
                title={innerBack ? PAGE_TITLE[currentScreen] : undefined}
                onBack={innerBack ? () => navigateTo(innerBack) : undefined}
                onNewPost={currentScreen === 'composer' ? undefined : () => openBlankComposer()}
              />
            )}
            {showMobileBar && (
              <MobileWebBar
                persona={desktopPersona}
                tier={desktopTier}
                title={innerBack ? PAGE_TITLE[currentScreen] : undefined}
                onBack={innerBack ? () => navigateTo(innerBack) : undefined}
                onNewPost={currentScreen === 'composer' ? undefined : () => openBlankComposer()}
                menu={(close) => renderMenu(close)}
              />
            )}
            <View style={showSidebar ? styles.desktopRow : styles.fill}>
        <EdgeSwipeBackWrapper
          enabled={Boolean(getBackScreen(currentScreen))}
          screenKey={currentScreen}
          contentStyle={pageColumn ? [styles.column, { maxWidth: 720 }] : styles.fill}
          renderUnderlay={() => {
            const backTarget = getBackScreen(currentScreen);
            return backTarget ? (
              <UnderlayContext.Provider value>
                <BleedContext.Provider value={columnBleed}>{renderScreen(backTarget)}</BleedContext.Provider>
              </UnderlayContext.Provider>
            ) : null;
          }}
          onSwipeBack={(bySwipe) => {
            const backTarget = getBackScreen(currentScreen);
            if (backTarget) {
              swipedBack.current = bySwipe;
              navigateTo(backTarget);
            }
          }}
        >
          <ScreenTransitionContainer
            screenKey={currentScreen}
            previousScreenKey={previousScreen}
            transitionType={getTransitionType(currentScreen)}
            direction={swipedBack.current ? 'swipe' : goingBack ? 'back' : 'forward'}
          >
          <BleedContext.Provider value={columnBleed}>{renderScreen(currentScreen)}</BleedContext.Provider>
          </ScreenTransitionContainer>
        </EdgeSwipeBackWrapper>
            {studioRail && <StudioRail kind={studioRail} persona={desktopPersona} tier={desktopTier} />}
            {showRail && (
              <TodayRail
                persona={desktopPersona}
                niches={userProfile?.niches}
                onUseIdea={(title) => openBlankComposer(title)}
                onPlan={() => navigateTo('schedule')}
              />
            )}
            </View>
          </View>
        </View>
        </CreatorFrame>

        {railTab && pageColumn && sideGap >= RAIL_WIDTH + 24 && (
          <FloatingTabRail
            activeTab={railTab}
            onTabPress={(t) => railRef.current?.props.onTabPress(t)}
            left={(sideGap - RAIL_WIDTH) / 2}
          />
        )}

        <UserProfileModal
          visible={showAccountsFromNote}
          initialSubTab="accounts"
          onClose={() => setShowAccountsFromNote(false)}
          onLogout={handleLogout}
          onDeleteAccount={handleDeleteAccount}
          initialProfile={userProfile}
          onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
        />

        <UserProfileModal
          visible={showProfileFromMenu}
          onClose={() => setShowProfileFromMenu(false)}
          onLogout={handleLogout}
          onDeleteAccount={handleDeleteAccount}
          initialProfile={userProfile}
          onSaveProfile={(updated) => setUserProfile(prev => ({ ...prev, ...updated, tier: prev.tier || 'free' }))}
        />

        {/* Ask Jarvis from anywhere in the app; Ghost does the jobs */}
        {showJarvisButton && <JarvisLauncher compact={breakpoint === 'phone'} bottom={jarvisBottom} />}
        {inApp && <JarvisChatPanel />}
        {/* Ghost's welcome tour for brand-new creators */}
        {inApp && <GhostTour />}
        {/* Full-screen moment when the real streak reaches a big day (1, 3, 7, 14, 30…) */}
        <StreakCelebration ready={inApp && !showSplash && !ageGate} />

        {showSplash && (
          <SplashScreen onFinish={() => setShowSplash(false)} />
        )}

        {/* Global Animated Ghost Page Transition Loader */}
      </View>
    </AccountActionsContext.Provider>
    </SafeAreaProvider>
    </TabRailHostContext.Provider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: '#FAF8F5',
  },
  fill: { flex: 1 },
  column: { flex: 1, width: '100%', alignSelf: 'center' },
  desktopRow: { flex: 1, flexDirection: 'row' },
});
