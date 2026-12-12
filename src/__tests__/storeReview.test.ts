// What a free creator can see in the store build (v1 is free-only). App Review rejects made-up
// numbers, placeholder pages and any way to pay outside in-app purchase, so every screen a
// creator can reach is rendered here and checked for them. See docs/demo-data-audit.md.
import React from 'react';
import { act } from 'react-test-renderer';
import { FREE_CREATOR, mount, renderText, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

// Offline: anything that tries the network fails fast and shows its empty or error state
(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
// Timers run in real time but belong to jest, so the mascot's 75-second nap timer
// (src/mascot/mascot.ts) is dropped when the tests end instead of keeping the worker alive.
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const NOT_IN_A_FREE_ONLY_APP: [string, RegExp][] = [
  ['a Pro upsell or tag', /\bPRO\b|\bPro\b|Jarvis Pro/],
  ['an upgrade button', /Upgrade|\bUnlock\b|Get unlimited|Explore Pro|See Pro/],
  ['a plan badge', /\bFREE\b/],
  ['a price', /[$£€]\s?\d/],
  ['a test card or wallet', /4242|Apple Pay|Google Pay/],
  ['a preview switch', /Preview as/],
  ['made-up XP', /\bXP\b/],
  ['a made-up count', /\b\d+\.\d+K\b|\b\d{1,3}(,\d{3})+ (new )?(followers|views)/],
  ['a link to a hidden page', /\bQuests\b|\bGrowth\b|Voice Studio|[Ww]eek[’']s challenge|WEEK[’']S CHALLENGE|[Ww]eekly challenge/],
  ['a hint at a paid plan', /free plans?\b|\d+ free left|free repurpose|today's free ideas/],
];

function expectNothingFake(text: string) {
  for (const [what, pattern] of NOT_IN_A_FREE_ONLY_APP) {
    const hit = text.match(pattern);
    if (hit) throw new Error(`Found ${what}: "${hit[0]}" in\n${text}`);
  }
}

const screen = (file: string, props: Record<string, unknown> = {}) =>
  React.createElement(require(`../screens/${file}`)[file], { tier: 'free', userPersona: 'new', userProfile: FREE_CREATOR, ...props });

describe('screens a free creator can reach', () => {
  const SCREENS: [string, Record<string, unknown>][] = [
    ['DashboardScreen', {}],
    ['CreateScreen', {}],
    ['ScheduleScreen', {}],
    ['PostComposerScreen', { ideaTitle: 'My first post' }],
    ['ContentAngleScreen', {}],
    ['ScriptScreen', { ideaTitle: 'My first post' }],
    ['CaptionScreen', { ideaTitle: 'My first post' }],
    ['RepurposeScreen', { ideaTitle: 'My first post' }],
    ['HookStudioScreen', { ideaTitle: 'My first post' }],
    ['AutopilotScreen', {}],
    ['WelcomeScreen', {}],
    ['NicheSelectionScreen', {}],
    ['PlatformConnectScreen', {}],
    ['PlanPreviewScreen', { niches: ['lifestyle'], platforms: ['tiktok', 'instagram'] }],
  ];
  // Every row has both values: jest would read a missing one as a done() callback and wait for it
  it.each(SCREENS)('%s shows no upsell, price, preview switch or made-up number', async (file, props) => {
    expectNothingFake(await renderText(screen(file, props)));
  });

  it('Welcome makes no earning claim', async () => {
    const text = await renderText(screen('WelcomeScreen'));
    expect(text).toContain('Create. Post. Grow.');
    expect(text).not.toMatch(/\bEarn|money|income|\$/i);
  });

  it('Home has no rows for pages that are not in v1', async () => {
    const text = await renderText(screen('DashboardScreen'));
    expect(text).toContain('Plan your first post');
    expect(text).not.toMatch(/\bInsights\b|\bQuests\b/);
  });

  it('onboarding does not show a made-up snapshot of the creator’s own account', async () => {
    const text = await renderText(screen('PlanPreviewScreen', { niches: ['lifestyle'], platforms: ['tiktok'] }));
    expect(text).toContain('FIRST POST');
    expect(text).not.toMatch(/Sample|of your last \d+ posts|× a week/);
  });

  it('onboarding starter ideas show no fixed posting time and are not passed off as Jarvis-made', async () => {
    const { getStarterIdeas } = require('../data');
    for (const platforms of [['tiktok'], ['instagram', 'youtube'], ['threads']]) {
      const text = await renderText(screen('PlanPreviewScreen', { niches: ['lifestyle', 'comedy'], platforms }));
      expect(text).toContain('starter plan');
      expect(text).toContain('Starter idea');
      expect(text).not.toMatch(/\b\d{1,2}:\d{2}\s?(AM|PM)\b|Best at|Jarvis made you/i);
    }
    // The fixed list itself carries no times to show
    getStarterIdeas(['lifestyle', 'comedy', 'food'], ['tiktok']).forEach((i: { bestTime: string }) => expect(i.bestTime).toBe(''));
  });

  it('Create’s idea card shows no fixed posting time or audience claim', async () => {
    const text = await renderText(screen('CreateScreen'));
    expect(text).not.toMatch(/Best at|Based on what your audience liked/);
  });

  it('connecting an account does not promise growth tracking v1 does not have', async () => {
    const text = await renderText(screen('PlatformConnectScreen', {}));
    expect(text).toContain('LinkedIn');
    expect(text).not.toMatch(/growth|insights/i);
  });

  it('Ideas starts with no saved ideas the creator never saved', async () => {
    expect(await renderText(screen('ContentAngleScreen'))).not.toMatch(/Saved ideas|Saved \d+ h ago|Saved Yesterday/);
  });

  it('a post going out is not rewarded with XP the app does not have', async () => {
    const { AnimatedCompletionModal } = require('../components/AnimatedCompletionModal');
    const r = await mount(screen('PostComposerScreen', { ideaTitle: 'My first post' }));
    const modal = r.root.findByType(AnimatedCompletionModal);
    expect(modal.props.xpEarned ?? 0).toBe(0);
    expect(String(modal.props.speechBubble)).not.toMatch(/XP/);
    act(() => r.unmount());
    expectNothingFake(await renderText(React.createElement(AnimatedCompletionModal, { visible: true, title: 'Post Scheduled!', onDismiss: () => {} })));
  });
});

describe('navigation chrome', () => {
  it('the phone tab bar is Home, Create and Schedule', async () => {
    const { FloatingTabBar } = require('../components/FloatingTabBar');
    const text = await renderText(React.createElement(FloatingTabBar, { activeTab: 'home', onTabPress: () => {} }));
    expect(text.split(' ')).toEqual(['Home', 'Create', 'Schedule']);
  });

  it('the side menu lists only real pages, with no Pro card or preview switches', async () => {
    const { AppSidebar } = require('../components/web/AppSidebar');
    const text = await renderText(
      React.createElement(AppSidebar, { active: 'home', profile: FREE_CREATOR, onNavigate: () => {}, onOpenProfile: () => {} }),
      1440,
    );
    expect(text).toMatch(/Home Create Studios Schedule Repurpose Hook Studio/);
    expectNothingFake(text);
  });

  it.each([
    ['TodayRail', () => React.createElement(require('../components/web/TodayRail').TodayRail, { persona: 'new', onUseIdea: () => {}, onPlan: () => {} })],
    ['StudioRail (repurpose)', () => React.createElement(require('../components/web/StudioRail').StudioRail, { kind: 'repurpose', persona: 'new', tier: 'free' })],
    ['StudioRail (hooks)', () => React.createElement(require('../components/web/StudioRail').StudioRail, { kind: 'hook', persona: 'new', tier: 'free' })],
    ['IdeasStrip', () => React.createElement(require('../components/web/IdeasStrip').IdeasStrip, { niches: ['lifestyle'], platforms: [] })],
    ['WebTopBar', () => React.createElement(require('../components/web/WebTopBar').WebTopBar, { profile: FREE_CREATOR, persona: 'new', tier: 'free' })],
    ['CalendarSheet', () => React.createElement(require('../components/home/CalendarSheet').CalendarSheet, { visible: true, onClose: () => {}, persona: 'new' })],
  ])('%s is clean', async (_name, make) => {
    expectNothingFake(await renderText(make(), 1440));
  });

  it('notifications are real getting-started notes, with no made-up stats or hidden pages', async () => {
    const { NotificationsSheet } = require('../components/notifications/NotificationsSheet');
    for (const persona of ['new', 'returning']) {
      for (const tier of ['free', 'pro']) {
        const text = await renderText(React.createElement(NotificationsSheet, { visible: true, onClose: () => {}, persona, tier }));
        expect(text).toContain('Hi, I’m Jarvis');
        expectNothingFake(text);
        expect(text).not.toMatch(/challenge|stats|\bago\b/i);
      }
    }
  });

  it.each(['profile', 'settings'])('the profile sheet (%s tab) shows no plan badge or made-up level', async (tab) => {
    const { UserProfileModal } = require('../components/UserProfileModal');
    const text = await renderText(React.createElement(UserProfileModal, { visible: true, onClose: () => {}, initialProfile: FREE_CREATOR, initialSubTab: tab }));
    expect(text).toContain('Your profile');
    expectNothingFake(text);
    expect(text).not.toMatch(/\bLevel\b|Your plan|fill in as you post/);
  });
});

describe('after a tap', () => {
  const press = async (node: { props: { onPress?: () => void } }, waitMs: number) => {
    await act(async () => {
      node.props.onPress?.();
      await new Promise((done) => setTimeout(done, waitMs));
    });
  };

  // Running out of Jarvis script rewrites (the server's 429) is covered in scriptScreen.test.ts

  it('repurpose keeps no weekly counter of its own and has no upgrade behind it (the server sets limits)', async () => {
    const onOpenJarvisPro = jest.fn();
    const r = await mount(screen('RepurposeScreen', { ideaTitle: 'My first post', onOpenJarvisPro }));
    const make = r.root.findAll((n) => typeof n.props.onPress === 'function' && /^Make \d+ versions?$/.test(String(n.props.title ?? '')))[0];
    await press(make, 300); // offline here: the request fails and says so
    const text = visibleText(r);
    act(() => r.unmount());
    expect(text).not.toMatch(/this week|next week|\d+ left/i);
    expect(onOpenJarvisPro).not.toHaveBeenCalled();
    expectNothingFake(text);
  });

  it('a celebration shows no XP and no streak day the creator has not reached', async () => {
    const { AnimatedCompletionModal } = require('../components/AnimatedCompletionModal');
    const text = await renderText(
      React.createElement(AnimatedCompletionModal, { visible: true, title: 'Script Saved!', xpEarned: 40, streakCount: 1, speechBubble: 'Saved.', onDismiss: () => {} }),
    );
    expect(text).toContain('Script Saved!');
    expect(text).not.toMatch(/XP|Day \d/);
  });

  it('a new creator’s profile starts with no made-up bio or niche', async () => {
    const { NEW_CREATOR_PROFILE, UserProfileModal } = require('../components/UserProfileModal');
    expect(NEW_CREATOR_PROFILE.bio).toBe('');
    expect(NEW_CREATOR_PROFILE.niche).toBe('');
    const text = await renderText(
      React.createElement(UserProfileModal, { visible: true, onClose: () => {}, initialProfile: { ...NEW_CREATOR_PROFILE, name: 'Sam Rivers', handle: 'samrivers' } }),
    );
    expect(text).toContain('Sam Rivers');
    expect(text).not.toMatch(/Lagos|superpower|Tech & Lifestyle/);
  });
});

describe('what the test itself would catch', () => {
  it('flags the things it is meant to', () => {
    for (const bad of ['Upgrade to Pro', 'Apple Pay (•••• 4242)', '$9.99', '+50 XP', '14.2K views', '1,280 new followers', 'Preview as', 'Home Create Quests Growth', 'FREE', '1 of 1 free left']) {
      expect(() => expectNothingFake(bad)).toThrow();
    }
    expect(() => expectNothingFake('Plan your first post · Grow followers · Profile · 7:30 PM')).not.toThrow();
  });
  it('reads the text of a mounted tree', async () => {
    const { Text } = require('react-native');
    const r = await mount(React.createElement(Text, null, 'hello there'));
    expect(visibleText(r)).toBe('hello there');
    act(() => r.unmount());
  });
});
