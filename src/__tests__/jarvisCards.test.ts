// The Jarvis chat as it is drawn: cards under a reply with their own buttons, and the saved chats list.
import React from 'react';
import { act } from 'react-test-renderer';
import { mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
jest.mock('expo-clipboard', () => ({ setStringAsync: async () => true, getStringAsync: async () => '' }));
jest.mock('../config/consent', () => ({ ...jest.requireActual('../config/consent'), withAIConsent: (f: () => void) => f(), requireAIConsent: async () => true }));
jest.mock('../api/ai', () => ({ ...jest.requireActual('../api/ai'), askJarvis: jest.fn() }));
const mockSchedule = jest.fn();
jest.mock('../api/posts', () => ({ ...jest.requireActual('../api/posts'), schedulePost: (...a: unknown[]) => mockSchedule(...a) }));
const mockList = jest.fn();
jest.mock('../api/jarvis', () => ({ ...jest.requireActual('../api/jarvis'), jarvisChatsApi: { list: () => mockList(), open: jest.fn(), remove: jest.fn() } }));

jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { JarvisChatPanel } = require('../components/jarvis/JarvisChat');
const chat = require('../jarvis/chat');
const ask = require('../api/ai').askJarvis as jest.Mock;
const settle = () => act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); });
const button = (tree: { root: { findAll: (f: (n: { props: Record<string, unknown> }) => boolean) => { props: Record<string, unknown> }[] } }, label: RegExp) =>
  tree.root.findAll((n) => typeof n.props.onPress === 'function' && label.test(String(n.props.accessibilityLabel ?? '')))[0];

it('draws every card, schedules only on the tap, shows why it failed, and lists saved chats', async () => {
  mockList.mockResolvedValue([]);
  ask.mockImplementationOnce(async (_q: string, _h: unknown, o: { onCard: (c: unknown) => void }) => {
    o.onCard({ kind: 'ideas', ideas: [{ title: 'Why I quit', hook: 'I stopped at rep nine.', format: 'Short video', platform: 'tiktok', why: 'Your gym posts are personal.' }] });
    o.onCard({ kind: 'hooks', topic: 'gym', hooks: ['Nobody tells you this part.'] });
    o.onCard({ kind: 'post', platform: 'linkedin', text: 'A finished post', hashtags: ['#gym'] });
    o.onCard({ kind: 'script', title: 'Leg day', hook: 'Watch my knee.', body: 'Say this', cta: 'Tell me yours', onScreenText: ['Day 1'] });
    o.onCard({ kind: 'draft', draftId: 'd1', text: 'Draft words', platforms: [], updated: false });
    o.onCard({ kind: 'checkin', date: '2026-12-29', alreadyCheckedIn: false });
    o.onCard({ kind: 'open', place: 'schedule' });
    o.onCard({ kind: 'sources', sources: [{ title: 'A study', url: 'https://www.example.com/a' }] });
    o.onCard({ kind: 'schedule', platform: 'linkedin', text: 'Planned words', scheduledAt: '2099-01-02T18:00:00.000Z' });
    return '';
  });
  let tree!: Parameters<typeof button>[0];
  chat.openJarvis();
  tree = (await mount(React.createElement(JarvisChatPanel))) as never;
  await act(async () => { chat.ask('help'); });
  await settle();
  const seen = visibleText(tree as never);
  for (const words of ['Why I quit', 'Your gym posts are personal.', 'Write this one', 'Nobody tells you this part.', 'A finished post', '#gym', 'Watch my knee.', 'Saved to drafts', 'Checked in for today', 'example.com', 'Planned words', 'Nothing is scheduled until you tap.']) {
    expect(seen).toContain(words);
  }

  expect(mockSchedule).not.toHaveBeenCalled();
  mockSchedule.mockResolvedValue({ outcomes: [], succeeded: [], failed: [{ platform: 'linkedin', message: 'Reconnect LinkedIn first.' }], allOk: false, anyOk: false, signedOut: false });
  await act(async () => { (button(tree, /^Schedule it for/).props.onPress as () => void)(); });
  await settle();
  expect(mockSchedule).toHaveBeenCalledTimes(1);
  expect(visibleText(tree as never)).toContain('Reconnect LinkedIn first.');

  mockList.mockResolvedValue([{ id: 'c1', title: 'Gym hooks', created_at: '2026-12-29T10:00:00Z', updated_at: '2026-12-29T10:00:00Z' }]);
  await act(async () => { (button(tree, /^Your saved chats$/).props.onPress as () => void)(); });
  await settle();
  expect(visibleText(tree as never)).toContain('Gym hooks');
});
