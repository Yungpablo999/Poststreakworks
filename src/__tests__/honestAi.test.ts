// Nothing goes out under a creator's name that they or Jarvis didn't write for them, reports reach the
// team, and creators can see and delete what Jarvis remembers.
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
const mockEdit = jest.fn();
jest.mock('../api/ai', () => ({ ...jest.requireActual('../api/ai'), editCaption: (...a: unknown[]) => mockEdit(...a) }));
const mockReport = jest.fn();
jest.mock('../api/report', () => ({ ...jest.requireActual('../api/report'), reportAiContent: (...a: unknown[]) => mockReport(...a) }));
const mockMemory = { list: jest.fn(), forget: jest.fn(), forgetAll: jest.fn() };
jest.mock('../api/memory', () => ({ ...jest.requireActual('../api/memory'), memoryApi: { list: () => mockMemory.list(), forget: (k: string) => mockMemory.forget(k), forgetAll: () => mockMemory.forgetAll() } }));
(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const settle = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
const find = (r: ReactTestRenderer, label: string) =>
  r.root.findAll((n) => typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === label || n.props.title === label))[0];
const press = async (r: ReactTestRenderer, label: string) => {
  const node = find(r, label);
  if (!node) throw new Error(`nothing to press: ${label}`);
  await act(async () => node.props.onPress());
  await settle();
};

describe('the composer', () => {
  const open = async (props: Record<string, unknown> = {}) => {
    const { PostComposerScreen } = require('../screens/PostComposerScreen');
    const r = await mount(React.createElement(PostComposerScreen, { userProfile: FREE_CREATOR, onBack: () => {}, ...props }));
    await settle();
    return r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string' && n.props.multiline)[0].props.value as string;
  };

  it('opens with an empty caption, whatever the idea is about', async () => {
    expect(await open()).toBe('');
    for (const ideaTitle of ['A lesson from my first story', '3 habits', 'My planning routine', 'Viral hooks']) {
      expect(await open({ ideaTitle })).toBe('');
    }
  });

  it('keeps a caption Jarvis wrote', async () => {
    expect(await open({ ideaGoal: { caption: 'Written for me.' } })).toBe('Written for me.');
  });

  it('starts a goal caption with the idea and a question, and claims nothing', () => {
    const { getGoalCaption } = require('../data') as typeof import('../data');
    for (const goal of ['followers', 'saves', 'comments', 'often'] as const) {
      const { caption } = getGoalCaption('Plant care for beginners', goal, 'Your plant is not thirsty.');
      expect(caption.startsWith('Your plant is not thirsty.')).toBe(true);
      expect(caption).not.toMatch(/changed more than|Start small|under 5 minutes|\bI\b/);
    }
  });

  it('Rewrite, Shorten and Ask viewers work on the creator’s own words, and leave them alone when it fails', async () => {
    const { PostComposerScreen } = require('../screens/PostComposerScreen');
    const r = await mount(React.createElement(PostComposerScreen, { userProfile: FREE_CREATOR, onBack: () => {}, ideaGoal: { caption: 'My own caption here.' } }));
    await settle();
    const field = () => r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string' && n.props.multiline)[0].props.value as string;
    const tap = async (label: string) => {
      await act(async () => r.root.findAll((n) => n.props.label === label && typeof n.props.onPress === 'function')[0].props.onPress());
      await settle();
    };
    mockEdit.mockRejectedValueOnce(new Error('offline'));
    await tap('Rewrite');
    expect(field()).toBe('My own caption here.');
    mockEdit.mockResolvedValueOnce('My caption, shorter.');
    await tap('Shorten');
    expect(mockEdit).toHaveBeenLastCalledWith('My own caption here.', 'shorter', undefined);
    expect(field()).toBe('My caption, shorter.');
    mockEdit.mockResolvedValueOnce('My caption, shorter. Yours?');
    await tap('Ask viewers');
    expect(mockEdit).toHaveBeenLastCalledWith('My caption, shorter.', 'question', undefined);
  });

  it('no screen carries the invented success story', () => {
    for (const f of ['PostComposerScreen.tsx', 'ProPostComposerScreen.tsx']) {
      const src = readFileSync(join(__dirname, '..', 'screens', f), 'utf8');
      expect(src).not.toMatch(/50k views|post 5x faster|saves me 4\+ hours|built my entire creator momentum|perfect idea" to post|I used to wait until everything was perfect/);
    }
  });
});

describe('reporting what the AI wrote', () => {
  const button = () => {
    const { ReportAIButton } = require('../components/ai/ReportAIButton');
    return mount(React.createElement(ReportAIButton, { surface: 'jarvis', content: 'Bad reply' }));
  };
  const choose = async (r: ReactTestRenderer, label: string) => {
    await press(r, 'Bad result or report a problem');
    const row = r.root.findAll((n) => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function' && n.findAll((t) => t.props.children === label).length > 0)[0];
    await act(async () => row.props.onPress());
    await press(r, 'Send feedback');
  };
  beforeEach(() => mockReport.mockReset());

  it('goes to the team', async () => {
    mockReport.mockResolvedValue(undefined);
    const r = await button();
    await choose(r, 'Harmful or offensive');
    expect(mockReport).toHaveBeenCalledWith({ surface: 'jarvis', reason: 'harmful', content: 'Bad reply', note: '' });
    expect(visibleText(r)).toContain("We'll review it");
  });

  it('says so when it did not go, and keeps it to send again', async () => {
    mockReport.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const r = await button();
    await choose(r, 'Harmful or offensive');
    expect(visibleText(r)).toContain("That didn't send");
    await press(r, 'Send feedback');
    expect(visibleText(r)).toContain("We'll review it");
  });

  it('a matter of taste is feedback, not a report, and promises nothing', async () => {
    const r = await button();
    await choose(r, 'Not good enough');
    expect(mockReport).not.toHaveBeenCalled();
    expect(visibleText(r)).not.toMatch(/learns from this/);
  });
});

describe('what Jarvis remembers', () => {
  const row = async () => {
    const { JarvisMemory } = require('../components/jarvis/JarvisMemory');
    const r = await mount(React.createElement(JarvisMemory));
    await press(r, 'What Jarvis remembers');
    return r;
  };
  beforeEach(() => Object.values(mockMemory).forEach((m) => m.mockReset()));

  it('shows it in plain words, and forgets one thing or everything', async () => {
    mockMemory.list.mockResolvedValue([{ key: 'preferred_tone', value: 'Dry and short' }, { key: 'no_emojis', value: 'Never use emojis' }]);
    mockMemory.forget.mockResolvedValue(undefined);
    mockMemory.forgetAll.mockResolvedValue(undefined);
    const r = await row();
    expect(visibleText(r)).toContain('Preferred tone');
    expect(visibleText(r)).toContain('Dry and short');
    await press(r, 'Forget: Preferred tone');
    expect(mockMemory.forget).toHaveBeenCalledWith('preferred_tone');
    expect(visibleText(r)).not.toContain('Dry and short');
    await press(r, 'Forget everything');
    expect(mockMemory.forgetAll).not.toHaveBeenCalled(); // asks first
    await press(r, 'Yes, forget everything');
    expect(mockMemory.forgetAll).toHaveBeenCalled();
    expect(visibleText(r)).toContain('Nothing yet');
  });

  it('keeps showing it when forgetting failed', async () => {
    mockMemory.list.mockResolvedValue([{ key: 'preferred_tone', value: 'Dry and short' }]);
    mockMemory.forget.mockRejectedValue(new Error('offline'));
    const r = await row();
    await press(r, 'Forget: Preferred tone');
    expect(visibleText(r)).toContain('Dry and short');
    expect(visibleText(r)).toContain("Couldn't forget that");
  });
});
