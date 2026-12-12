// Every idea spot outside the Ideas screen asks Jarvis (POST /api/ai/ideas) instead of picking from a
// fixed list on a timer: the composer's "Another" button, the desktop "Ask Jarvis" card and the Home
// ideas row. The desktop studio rail no longer counts repurposes on the device.
import React from 'react';
import { act } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const mockAuthFetch = jest.fn();
jest.mock('../api/authFetch', () => ({
  ...jest.requireActual('../api/authFetch'),
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body }) as unknown as Response;

const IDEAS = [
  { title: 'The 2-minute desk reset', angle: 'Tiny routines get shared.', hook: 'My desk was a crime scene.' },
  { title: 'What I stopped buying this year', angle: 'People love a confession.', hook: 'I quit three things.' },
  { title: 'A Sunday that actually rests', angle: 'Slow content is calming.', hook: 'No alarms, no plans.' },
  { title: 'Five meals from one chicken', angle: 'Saves money.', hook: 'One bird. Five dinners.' },
];
const LIMIT = "You've had today's ideas. More tomorrow.";

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });

/** Calls that went to the ideas route */
const ideaCalls = () => mockAuthFetch.mock.calls.filter(([path]) => path === '/api/ai/ideas');

// Old template content that must never come back
const TEMPLATE = /One thing I wish I knew|doubled my views|batch-film 10 videos|Peak Reach Window|Streak Saver Ready|7 and 9 PM|carousels got the most saves|start learning what works|kept people watching longest for you/;

beforeEach(() => {
  mockAuthFetch.mockReset();
  // Anything else the screens load (drafts, platforms, queue) answers empty
  mockAuthFetch.mockImplementation(async (path: string) => (path === '/api/ai/ideas' ? reply({ ideas: IDEAS }) : reply({})));
  require('../hooks/useIdeaBuffer').clearSessionIdeas();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const press = async (node: { props: Record<string, any> }) => {
  await act(async () => {
    await node.props.onPress();
  });
  await settle();
};

describe('Composer "Another" idea', () => {
  const composer = (props: Record<string, unknown> = {}) =>
    React.createElement(require('../screens/PostComposerScreen').PostComposerScreen, {
      ideaTitle: 'My first post',
      userProfile: { ...FREE_CREATOR, niches: ['Food'] },
      onBack: () => {},
      ...props,
    });
  const anotherBtn = (r: Awaited<ReturnType<typeof mount>>) =>
    r.root.findAll((n) => n.props.accessibilityLabel === 'Show me another idea' && typeof n.props.onPress === 'function')[0];

  it('asks the ideas API in the creator niche and shows the idea', async () => {
    const r = await mount(composer());
    await settle();
    expect(ideaCalls()).toHaveLength(0);
    expect(visibleText(r)).not.toMatch(TEMPLATE);

    await press(anotherBtn(r));
    expect(ideaCalls()).toHaveLength(1);
    const [, options] = ideaCalls()[0];
    expect(options.method).toBe('POST');
    expect(options.body.niche).toMatch(/^Food \(/);
    expect(options.body.count).toBe(5);
    expect(visibleText(r)).toContain(IDEAS[0].title);
    act(() => r.unmount());
  });

  it('uses the fetched batch for the next taps instead of asking every time', async () => {
    const r = await mount(composer());
    await settle();
    await press(anotherBtn(r));
    await press(anotherBtn(r));
    await press(anotherBtn(r));
    expect(ideaCalls()).toHaveLength(1);
    expect(visibleText(r)).toContain(IDEAS[2].title);
    act(() => r.unmount());
  });

  it('shows "Jarvis is picking" only while the request is open', async () => {
    let answer: (v: Response) => void = () => {};
    mockAuthFetch.mockImplementation((path: string) =>
      path === '/api/ai/ideas' ? new Promise<Response>((res) => (answer = res)) : Promise.resolve(reply({})),
    );
    const r = await mount(composer());
    await settle();
    expect(visibleText(r)).not.toContain('Jarvis is picking');
    const btn = anotherBtn(r);
    let done: Promise<unknown> = Promise.resolve();
    await act(async () => {
      done = btn.props.onPress();
    });
    expect(visibleText(r)).toContain('Jarvis is picking');
    await act(async () => {
      answer(reply({ ideas: IDEAS }));
      await done;
    });
    await settle();
    expect(visibleText(r)).not.toContain('Jarvis is picking');
    expect(visibleText(r)).toContain(IDEAS[0].title);
    act(() => r.unmount());
  });

  it('shows the server message in the toast when the limit is reached', async () => {
    mockAuthFetch.mockImplementation(async (path: string) => (path === '/api/ai/ideas' ? reply({ error: LIMIT }, 429) : reply({})));
    const r = await mount(composer());
    await settle();
    await press(anotherBtn(r));
    expect(visibleText(r)).toContain(LIMIT);
    expect(visibleText(r)).toContain('My first post');
    act(() => r.unmount());
  });
});

describe('Desktop "Ask Jarvis for an idea"', () => {
  const rail = () =>
    React.createElement(require('../components/web/TodayRail').TodayRail, {
      persona: 'returning',
      niches: ['fitness'],
      onUseIdea: () => {},
      onPlan: () => {},
    });

  it('asks the ideas API with the topic and niche, and shows the idea', async () => {
    const r = await mount(rail(), 1400);
    await settle();
    expect(visibleText(r)).not.toMatch(TEMPLATE);
    const chip = r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.accessibilityRole === 'button' && visibleTextOf(n) === 'Morning routine')[0];
    await press(chip);
    expect(ideaCalls()).toHaveLength(1);
    const body = ideaCalls()[0][1].body;
    expect(body.topic).toBe('Morning routine');
    expect(body.niche).toMatch(/^Fitness \(/);
    const text = visibleText(r);
    expect(text).toContain(IDEAS[0].title);
    expect(text).toContain(IDEAS[0].hook);

    // "Another" uses the rest of the batch
    const another = r.root.findAll((n) => typeof n.props.onPress === 'function' && visibleTextOf(n) === 'Another')[0];
    await press(another);
    expect(ideaCalls()).toHaveLength(1);
    expect(visibleText(r)).toContain(IDEAS[1].title);
    act(() => r.unmount());
  });

  it('shows the server message when the limit is reached', async () => {
    mockAuthFetch.mockImplementation(async (path: string) => (path === '/api/ai/ideas' ? reply({ error: LIMIT }, 429) : reply({})));
    const r = await mount(rail(), 1400);
    await settle();
    const chip = r.root.findAll((n) => typeof n.props.onPress === 'function' && visibleTextOf(n) === 'Quick tip')[0];
    await press(chip);
    expect(visibleText(r)).toContain(LIMIT);
    act(() => r.unmount());
  });

  it('has no made-up tips about the creator\'s results', async () => {
    const r = await mount(rail(), 1400);
    await settle();
    expect(visibleText(r)).not.toMatch(TEMPLATE);
    act(() => r.unmount());
  });
});

describe('Home "Ideas for you" row', () => {
  const strip = () =>
    React.createElement(require('../components/web/IdeasStrip').IdeasStrip, { niches: ['beauty'], platforms: [] });

  it('fetches real ideas once and keeps them for the session', async () => {
    const r = await mount(strip(), 1400);
    await settle();
    expect(ideaCalls()).toHaveLength(1);
    expect(ideaCalls()[0][1].body.niche).toMatch(/^Beauty & Fashion \(/);
    const text = visibleText(r);
    expect(text).toContain(IDEAS[0].title);
    expect(text).not.toMatch(/From your topics/);
    act(() => r.unmount());

    // Coming back to Home: no second request
    const again = await mount(strip(), 1400);
    await settle();
    expect(ideaCalls()).toHaveLength(1);
    expect(visibleText(again)).toContain(IDEAS[0].title);
    act(() => again.unmount());
  });

  it('shows a loading line, then the server message on a 429', async () => {
    let answer: (v: Response) => void = () => {};
    mockAuthFetch.mockImplementation((path: string) =>
      path === '/api/ai/ideas' ? new Promise<Response>((res) => (answer = res)) : Promise.resolve(reply({})),
    );
    const r = await mount(strip(), 1400);
    expect(visibleText(r)).toContain('Jarvis is writing ideas');
    await act(async () => {
      answer(reply({ error: LIMIT }, 429));
    });
    await settle();
    expect(visibleText(r)).toContain(LIMIT);
    expect(visibleText(r)).not.toContain('Jarvis is writing ideas');
    act(() => r.unmount());
  });

  it('Shuffle shows the rest of the batch, then asks for a fresh one', async () => {
    const r = await mount(strip(), 1400);
    await settle();
    const shuffle = () => r.root.findAll((n) => n.props.accessibilityLabel === 'Show other ideas' && typeof n.props.onPress === 'function')[0];
    await press(shuffle());
    expect(ideaCalls()).toHaveLength(1);
    expect(visibleText(r)).toContain(IDEAS[3].title);
    await press(shuffle());
    expect(ideaCalls()).toHaveLength(2);
    act(() => r.unmount());
  });
});

describe('Desktop Repurpose rail', () => {
  it('shows no on-device repurpose count', async () => {
    const { StudioRail } = require('../components/web/StudioRail');
    const r = await mount(React.createElement(StudioRail, { kind: 'repurpose', persona: 'new', tier: 'free' }), 1400);
    await settle();
    const text = visibleText(r);
    expect(text).toContain('What each platform gets');
    expect(text).not.toMatch(/THIS WEEK|of \d+ left|one a week|Unlimited/);
    act(() => r.unmount());
  });
});

// Text inside one test node
function visibleTextOf(n: unknown): string {
  const walk = (c: unknown): string =>
    typeof c === 'string' ? c : c && typeof c === 'object' && 'children' in c ? ((c as { children: unknown[] }).children ?? []).map(walk).join('') : '';
  return walk(n).trim();
}
