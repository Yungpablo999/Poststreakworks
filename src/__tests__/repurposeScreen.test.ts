// The Repurpose screen on the real backend: paste text, pick platforms, Jarvis writes each
// version (POST /api/ai/repurpose). No fake "watching" or timed read steps, no local weekly counter.
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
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
  ApiError: jest.requireActual('../api/createAuthFetch').ApiError,
  authFetch: (...args: unknown[]) => mockAuthFetch(...args),
}));
jest.mock('../hooks/usePlatforms', () => ({
  usePlatforms: () => ({ platforms: [{ platform: 'linkedin', expires_at: null }, { platform: 'tiktok', expires_at: null }], loading: false, error: null }),
}));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(30000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const json = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

const { RepurposeScreen } = require('../screens/RepurposeScreen');
const open = () => mount(React.createElement(RepurposeScreen, { tier: 'free', userPersona: 'new', userProfile: FREE_CREATOR, onBack: () => {} }));

type R = Awaited<ReturnType<typeof open>>;
const byLabel = (r: R, label: string) => r.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function')[0];
const makeButton = (r: R) => r.root.findAll((n) => typeof n.props.onPress === 'function' && /^Make \d+ versions?$/.test(String(n.props.title ?? '')))[0];
const radio = (r: R, label: string) =>
  r.root.findAll((n) => n.props.accessibilityRole === 'radio' && typeof n.props.onPress === 'function' && n.findAll((c) => c.props.children === label).length > 0)[0];

async function type(r: R, label: string, value: string) {
  await act(async () => byLabel(r, label).props.onChangeText(value));
}
async function tap(node: { props: { onPress?: () => unknown } }) {
  await act(async () => {
    await node.props.onPress?.();
  });
}

beforeEach(() => mockAuthFetch.mockReset());

describe('Repurpose screen', () => {
  it('pasted text goes to the API for the connected platforms and each version renders', async () => {
    mockAuthFetch.mockResolvedValue(
      json({ versions: [{ platform: 'tiktok', content: 'Short TikTok caption here' }, { platform: 'linkedin', content: 'A longer LinkedIn post here' }] }),
    );
    const r = await open();
    await type(r, 'Your text or transcript', 'I posted every day for a month and here is what I learned.');
    expect(makeButton(r).props.title).toBe('Make 2 versions');
    await tap(makeButton(r));

    expect(mockAuthFetch).toHaveBeenCalledTimes(1);
    const [path, options] = mockAuthFetch.mock.calls[0];
    expect(path).toBe('/api/ai/repurpose');
    expect(options.method).toBe('POST');
    expect(options.body.source).toBe('I posted every day for a month and here is what I learned.');
    expect([...options.body.platforms].sort()).toEqual(['linkedin', 'tiktok']);

    const text = visibleText(r);
    expect(text).toContain('Your versions');
    expect(text).toContain('TikTok');
    expect(text).toContain('LinkedIn');
    const bodies = r.root.findAll((n) => typeof n.props.onChangeText === 'function' && /version$/.test(String(n.props.accessibilityLabel ?? '')));
    expect([...new Set(bodies.map((b) => b.props.value))].sort()).toEqual(['A longer LinkedIn post here', 'Short TikTok caption here']);
    act(() => r.unmount());
  });

  it('a link the server can’t read shows its message by the input', async () => {
    const msg = "We couldn't read that link. Paste the text or transcript instead.";
    mockAuthFetch.mockResolvedValue(json({ error: msg }, 422));
    const r = await open();
    await tap(radio(r, 'A link'));
    await type(r, 'Link', 'https://example.com/some/post');
    await tap(makeButton(r));
    expect(mockAuthFetch.mock.calls[0][1].body.source).toBe('https://example.com/some/post');
    expect(visibleText(r)).toContain(msg);
    act(() => r.unmount());
  });

  it('the server’s limit message is shown as sent', async () => {
    mockAuthFetch.mockResolvedValue(json({ error: 'You’ve used your repurposes for this week.' }, 429));
    const r = await open();
    await type(r, 'Your text or transcript', 'Some post');
    await tap(makeButton(r));
    expect(visibleText(r)).toContain('You’ve used your repurposes for this week.');
    act(() => r.unmount());
  });

  it('never claims to watch or listen to a video', async () => {
    const r = await open();
    const textSide = visibleText(r);
    await tap(radio(r, 'A link'));
    const linkSide = visibleText(r);
    act(() => r.unmount());
    for (const t of [textSide, linkSide]) {
      expect(t).not.toMatch(/watching|watch my video|watched|listening to|Moments in your video/i);
      expect(t).not.toMatch(/this week|\d+ left/i);
    }
    const src = readFileSync(join(__dirname, '..', 'screens', 'RepurposeScreen.tsx'), 'utf8');
    expect(src).not.toMatch(/setReadStep|WatchingCard|spendRepurpose|getRepurposeVersions|Watching the video/);
  });
});
