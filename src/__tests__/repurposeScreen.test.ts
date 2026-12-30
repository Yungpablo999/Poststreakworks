// The Repurpose screen on the real backend: paste text, pick platforms, Jarvis writes each
// version (POST /api/ai/repurpose); or a video / YouTube link, which Jarvis really watches
// (POST /api/ai/repurpose/video). No fake timed "watching" steps, no local weekly counter.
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
const mockPastChecks = jest.fn(async (_kind: string): Promise<unknown[]> => []);
jest.mock('../api/aiJobs', () => ({ ...jest.requireActual('../api/aiJobs'), pastChecks: (kind: string) => mockPastChecks(kind) }));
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
    await tap(radio(r, 'Text'));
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
    await tap(radio(r, 'Text'));
    await type(r, 'Your text or transcript', 'Some post');
    await tap(makeButton(r));
    expect(visibleText(r)).toContain('You’ve used your repurposes for this week.');
    act(() => r.unmount());
  });

  it('opens on A video, and the text side never claims to watch anything', async () => {
    const r = await open();
    expect(visibleText(r)).toContain('Add a video you made');
    await tap(radio(r, 'Text'));
    const textSide = visibleText(r);
    act(() => r.unmount());
    expect(textSide).not.toMatch(/watching|watched|listening to/i);
    expect(textSide).not.toMatch(/this week|\d+ left/i);
    const src = readFileSync(join(__dirname, '..', 'screens', 'RepurposeScreen.tsx'), 'utf8');
    // The old fake, timed watching card and local counters stay gone
    expect(src).not.toMatch(/setReadStep|WatchingCard|spendRepurpose|getRepurposeVersions|getVideoBreakdown|getLikeThisIdeas/);
  });

  it('a video checked while the creator was away is under Past checks, and opens', async () => {
    const plan = { platform: 'tiktok', format: 'Vertical', length: '15 seconds', clips: [], hook: 'Stop doing this', sound: '', caption: 'Saved caption.', hashtags: [] };
    mockPastChecks.mockResolvedValueOnce([
      { id: 'a', status: 'done', createdAt: new Date().toISOString(), result: { summary: 'A coach explains three gym mistakes.', plans: [plan] } },
      { id: 'b', status: 'failed', createdAt: new Date().toISOString(), error: 'Your credits are back.' },
    ]);
    const r = await open();
    expect(mockPastChecks).toHaveBeenCalledWith('repurpose_video');
    expect(visibleText(r)).toMatch(/Past checks[\s\S]*A coach explains three gym mistakes\.[\s\S]*Your credits are back\./);
    await tap(r.root.findAll((n) => n.props.title === 'Open' && typeof n.props.onPress === 'function')[0]);
    const text = visibleText(r);
    act(() => r.unmount());
    expect(text).toContain('Stop doing this');
    expect(text).not.toContain('Past checks');
  });

  it('a YouTube link is watched: plans render with clips, text on screen and the caption with hashtags', async () => {
    mockAuthFetch.mockResolvedValue(
      json({
        durationSeconds: 48,
        formatLabel: 'Talking to camera',
        niche: 'fitness',
        sound: null,
        summary: 'A coach explains three gym mistakes.',
        moments: [{ at: 0, label: 'Opening', note: 'Starts with a question.' }],
        recipe: [{ id: 'opening', label: 'Opening', value: 'A question' }],
        plans: [
          { platform: 'tiktok', format: 'Vertical', length: '15-20 seconds', clips: [{ start: 28, end: 46, why: 'The best mistake.' }], hook: 'Stop doing this', sound: 'Keep your voice.', caption: 'Mistake 3 is the worst', hashtags: ['gymtok'] },
          { platform: 'linkedin', format: 'Square', length: '40 seconds', clips: [], hook: '3 gym mistakes', sound: 'Subtitles on.', caption: 'Most people get this wrong.', hashtags: [] },
        ],
        ideas: [{ id: 'idea-1', title: 'Three kitchen mistakes', keeps: ['Question opening'], tweaks: { tiktok: 'Cut to 20 s.' } }],
        trendNotes: ['TikTok: 15-25 seconds does best in fitness'],
      }),
    );
    const r = await open();
    await tap(radio(r, 'A link'));
    await type(r, 'Link', 'https://youtu.be/dQw4w9WgXcQ');
    expect(visibleText(r)).toContain('Jarvis will watch it');
    const plan = r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.title === 'Plan 2 versions')[0];
    await tap(plan);

    const [path, options] = mockAuthFetch.mock.calls[0];
    expect(path).toBe('/api/ai/repurpose/video');
    expect(options.body.youtubeUrl).toBe('https://youtu.be/dQw4w9WgXcQ');
    const text = visibleText(r);
    for (const t of ['A coach explains three gym mistakes.', 'Talking to camera', 'Stop doing this', 'WORKING RIGHT NOW', 'Three kitchen mistakes', 'Cut to 20 s.']) expect(text).toContain(t);
    expect(text).toMatch(/0:28\s*–\s*0:46/);
    const caption = r.root.findAll((n) => n.props.accessibilityLabel === 'TikTok caption' && typeof n.props.onChangeText === 'function')[0];
    expect(caption.props.value).toBe('Mistake 3 is the worst\n\n#gymtok');
    act(() => r.unmount());
  });
});
