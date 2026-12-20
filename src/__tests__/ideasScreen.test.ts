// The Ideas screen asks Jarvis (POST /api/ai/ideas) for the creator's niche and shows what comes back.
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
];

const screen = (props: Record<string, unknown> = {}) =>
  React.createElement(require('../screens/ContentAngleScreen').ContentAngleScreen, {
    tier: 'free',
    userProfile: { ...FREE_CREATOR, niches: ['Food'] },
    onBack: () => {},
    ...props,
  });

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => mockAuthFetch.mockReset());

describe('Ideas screen with real AI', () => {
  it('asks for ideas in the creator niche on open and shows them', async () => {
    mockAuthFetch.mockResolvedValue(reply({ ideas: IDEAS }));
    const r = await mount(screen());
    await settle();

    expect(mockAuthFetch).toHaveBeenCalledTimes(1);
    const [path, options] = mockAuthFetch.mock.calls[0];
    expect(path).toBe('/api/ai/ideas');
    expect(options.method).toBe('POST');
    expect(options.body.niche).toMatch(/^Food \(/);
    expect(options.body.count).toBe(5);

    const text = visibleText(r);
    for (const idea of IDEAS) expect(text).toContain(idea.title);
    expect(text).toContain(IDEAS[0].hook);
    expect(text).toContain(IDEAS[0].angle);
    // Nothing local: no sample ideas, no made-up posting time, no counter
    expect(text).not.toMatch(/Best at|of 5|Saved ideas|morning reset/);
    act(() => r.unmount());
  });

  it('shows the server message when the daily limit is reached (429)', async () => {
    mockAuthFetch.mockResolvedValue(reply({ error: "You've had today's ideas. More tomorrow." }, 429));
    const r = await mount(screen());
    await settle();
    expect(visibleText(r)).toContain("You've had today's ideas. More tomorrow.");
    act(() => r.unmount());
  });

  it('Generate new ideas adds the next ideas from the server', async () => {
    mockAuthFetch
      .mockResolvedValueOnce(reply({ ideas: IDEAS }))
      .mockResolvedValueOnce(reply({ ideas: [{ title: 'Five meals from one chicken', angle: 'Saves money.', hook: 'One bird. Five dinners.' }] }));
    const r = await mount(screen());
    await settle();
    const btn = r.root.findAll((n) => n.props.title === 'Generate new ideas' && typeof n.props.onPress === 'function')[0];
    await act(async () => {
      btn.props.onPress();
    });
    await settle();
    expect(mockAuthFetch).toHaveBeenCalledTimes(2);
    expect(mockAuthFetch.mock.calls[1][1].body.count).toBe(3);
    expect(visibleText(r)).toContain('Five meals from one chicken');
    act(() => r.unmount());
  });
});
