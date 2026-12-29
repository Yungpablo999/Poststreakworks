// TikTok / YouTube / Meta review rules for the post composer:
//  - a video is previewed (playable on web) before Post / Schedule
//  - the creator's caption is posted exactly as written: no preset hashtags, never #PostStreak;
//    suggested hashtags go into the caption only when tapped
//  - YouTube needs a title and a Public / Unlisted / Private choice, sent as publishOptions.youtube
//  - TikTok is never sent without the creator's privacy choice
//  - "Copy caption" copies the finished post
import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { FREE_CREATOR, mount, visibleText } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));

const mockSetString = jest.fn(async (_text: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (t: string) => mockSetString(t) }));

// YouTube, TikTok and LinkedIn are connected
jest.mock('../api/platforms', () => ({
  ...jest.requireActual('../api/platforms'),
  platformsApi: {
    list: jest.fn(async () => [
      { platform: 'youtube', expires_at: null },
      { platform: 'tiktok', expires_at: null },
      { platform: 'linkedin', expires_at: null },
    ]),
    disconnect: jest.fn(async () => undefined),
  },
}));

const mockPick = jest.fn();
jest.mock('../utils/media', () => ({
  ...jest.requireActual('../utils/media'),
  pickFromLibrary: (...a: unknown[]) => mockPick(...a),
  captureWithCamera: (...a: unknown[]) => mockPick(...a),
}));

const mockPublishNow = jest.fn();
const mockSchedule = jest.fn();
jest.mock('../api/posts', () => ({
  ...jest.requireActual('../api/posts'),
  publishNow: (...a: unknown[]) => mockPublishNow(...a),
  schedulePost: (...a: unknown[]) => mockSchedule(...a),
}));

// The TikTok card's state: incomplete until a test fills it in
const TIKTOK_OPTIONS = {
  privacyLevel: 'SELF_ONLY',
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  yourBrand: false,
  brandedContent: false,
};
let mockTikTok: { problem: string | null; options: object | null } = { problem: 'Select who can view this video', options: null };
jest.mock('../hooks/useTikTokSettings', () => ({
  useTikTokSettings: () => ({
    creatorInfo: {
      status: 'ready',
      creator: {
        nickname: 'sam',
        avatarUrl: null,
        privacyLevelOptions: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'],
        commentDisabled: false,
        duetDisabled: false,
        stitchDisabled: false,
        maxVideoPostDurationSec: 600,
      },
    },
    form: require('../api/tiktok').emptyTikTokForm(),
    change: jest.fn(),
    retry: jest.fn(),
    ...mockTikTok,
  }),
}));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const VIDEO = { uri: 'file:///clip.mp4', kind: 'video', duration: 23, mimeType: 'video/mp4', sizeBytes: 1000 };
const OK_SUMMARY = { outcomes: [], succeeded: ['youtube'], failed: [], allOk: true, anyOk: true, signedOut: false };

const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 50));
  });
const press = async (node: { props: Record<string, any> }) => {
  await act(async () => {
    await node.props.onPress();
  });
  await settle();
};
const button = (r: ReactTestRenderer, title: string) =>
  r.root.findAll((n) => n.props.title === title && typeof n.props.onPress === 'function')[0];
const chip = (r: ReactTestRenderer, id: string) =>
  r.root.findAll((n) => n.props.id === id && typeof n.props.name === 'string' && typeof n.props.onPress === 'function')[0];
const captionField = (r: ReactTestRenderer) =>
  r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string' && n.props.multiline)[0];
const hasPreview = (r: ReactTestRenderer) => r.root.findAll((n) => n.props.testID === 'composer-media-preview').length > 0;

async function openComposer() {
  const { PostComposerScreen } = require('../screens/PostComposerScreen');
  const r = await mount(React.createElement(PostComposerScreen, { userProfile: FREE_CREATOR, onBack: () => {} }));
  await settle();
  await settle();
  return r;
}
async function pick(r: ReactTestRenderer, platform: string) {
  await press(chip(r, platform));
}
async function setCaption(r: ReactTestRenderer, text: string) {
  await act(async () => {
    captionField(r).props.onChangeText(text);
  });
}
async function setMode(r: ReactTestRenderer, mode: 'now' | 'schedule' | 'draft') {
  const sw = r.root.findAll((n) => typeof n.props.mode === 'string' && typeof n.props.onChange === 'function')[0];
  await act(async () => {
    sw.props.onChange(mode);
  });
}
/** Short video: switch to "upload a finished video" so the media step is the upload zone */
async function useUpload(r: ReactTestRenderer) {
  const picker = r.root.findAll((n) => typeof n.props.method === 'string' && typeof n.props.onChange === 'function')[0];
  if (picker) {
    await act(async () => {
      picker.props.onChange('upload');
    });
  }
}
async function attachVideo(r: ReactTestRenderer) {
  mockPick.mockResolvedValue(VIDEO);
  const zone = r.root.findAll((n) => typeof n.props.addLabel === 'string' && typeof n.props.onAdd === 'function')[0];
  await act(async () => {
    await zone.props.onAdd();
  });
  await settle();
}

beforeEach(() => {
  mockPublishNow.mockReset().mockResolvedValue(OK_SUMMARY);
  mockSchedule.mockReset().mockResolvedValue(OK_SUMMARY);
  mockSetString.mockClear();
  mockTikTok = { problem: 'Select who can view this video', options: null };
});

describe('Composer: video preview before posting', () => {
  it('shows a preview of the attached video in the media step', async () => {
    const r = await openComposer();
    await pick(r, 'youtube');
    await useUpload(r);
    expect(hasPreview(r)).toBe(false);
    await attachVideo(r);
    expect(hasPreview(r)).toBe(true);
    expect(visibleText(r)).toMatch(/this is the video that will be posted \(0:23\)/);
    act(() => r.unmount());
  });

  it('on web the preview is a playable <video> of exactly the picked file', async () => {
    const RN = require('react-native');
    const original = RN.Platform.OS;
    Object.defineProperty(RN.Platform, 'OS', { value: 'web', configurable: true });
    try {
      const { VideoPreview } = require('../components/composer/VideoPreview');
      const r = await mount(React.createElement(VideoPreview, { uri: VIDEO.uri, duration: 23 }));
      const video = r.root.findAll((n) => n.type === 'video')[0];
      expect(video).toBeDefined();
      expect(video.props.src).toBe(VIDEO.uri);
      expect(video.props.controls).toBe(true);
      act(() => r.unmount());
    } finally {
      Object.defineProperty(RN.Platform, 'OS', { value: original, configurable: true });
    }
  });
});

describe('Composer: caption posted exactly as written', () => {
  it('sends the caption unchanged, with no preset hashtags and no #PostStreak', async () => {
    const r = await openComposer();
    await pick(r, 'linkedin');
    await setCaption(r, 'My own words, nothing else.');
    await setMode(r, 'now');
    await press(button(r, 'Post now'));
    expect(mockPublishNow).toHaveBeenCalledTimes(1);
    const input = mockPublishNow.mock.calls[0][0];
    expect(input.content).toBe('My own words, nothing else.');
    expect(input.content).not.toMatch(/#/);
    act(() => r.unmount());
  });

  it('a suggested hashtag is only added when tapped, and then it is in the caption the creator sees', async () => {
    const r = await openComposer();
    await pick(r, 'linkedin');
    await setCaption(r, 'Short lesson about consistency.');
    // Nothing is suggested until they ask
    expect(r.root.findAll((n) => typeof n.props.tag === 'string' && typeof n.props.onAdd === 'function')).toHaveLength(0);
    await press(button(r, 'Suggest'));
    expect(visibleText(r)).not.toMatch(/#PostStreak/);
    const suggestion = r.root.findAll((n) => typeof n.props.tag === 'string' && typeof n.props.onAdd === 'function')[0];
    expect(suggestion).toBeDefined();
    const tag: string = suggestion.props.tag;
    await act(async () => {
      suggestion.props.onAdd();
    });
    expect(captionField(r).props.value).toBe(`Short lesson about consistency.\n\n${tag}`);
    await setMode(r, 'now');
    await press(button(r, 'Post now'));
    expect(mockPublishNow.mock.calls[0][0].content).toBe(`Short lesson about consistency.\n\n${tag}`);
    act(() => r.unmount());
  });
});

describe('Composer: YouTube title and visibility', () => {
  it('blocks Post until a title and visibility are set, then sends them in the contract shape', async () => {
    const r = await openComposer();
    await pick(r, 'youtube');
    await useUpload(r);
    await attachVideo(r);
    await setCaption(r, 'A description for my video.');
    await setMode(r, 'now');

    // Nothing is preselected
    const radios = r.root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityRole === 'radio' && /YouTube visibility/.test(n.props.accessibilityLabel ?? ''));
    expect(radios.map((n) => n.props.accessibilityLabel)).toEqual([
      'YouTube visibility: Public',
      'YouTube visibility: Unlisted',
      'YouTube visibility: Private',
    ]);
    expect(radios.every((n) => !n.props.accessibilityState?.checked)).toBe(true);

    await press(button(r, 'Post now'));
    expect(mockPublishNow).not.toHaveBeenCalled();
    expect(visibleText(r)).toContain('Add a YouTube title.');

    const title = r.root.findAll((n) => n.props.testID === 'youtube-title' && typeof n.props.onChangeText === 'function')[0];
    await act(async () => {
      title.props.onChangeText('My <b> title');
    });
    await press(button(r, 'Post now'));
    expect(mockPublishNow).not.toHaveBeenCalled();
    expect(visibleText(r)).toContain('can’t contain < or >');

    await act(async () => {
      title.props.onChangeText('  How I film in 10 minutes  ');
    });
    await press(button(r, 'Post now'));
    expect(mockPublishNow).not.toHaveBeenCalled();
    expect(visibleText(r)).toContain('Choose who can see it on YouTube');

    await press(r.root.findAll((n) => n.props.accessibilityLabel === 'YouTube visibility: Unlisted' && typeof n.props.onPress === 'function')[0]);
    await press(button(r, 'Post now'));
    expect(mockPublishNow).toHaveBeenCalledTimes(1);
    const input = mockPublishNow.mock.calls[0][0];
    expect(input.youtube).toStrictEqual({ privacyStatus: 'unlisted', title: 'How I film in 10 minutes' });
    expect(input.content).toBe('A description for my video.');
    act(() => r.unmount());
  });

  it('also blocks Schedule without the YouTube settings', async () => {
    const r = await openComposer();
    await pick(r, 'youtube');
    await useUpload(r);
    await attachVideo(r);
    await setMode(r, 'schedule');
    await press(button(r, 'Schedule post'));
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(visibleText(r)).toContain('Add a YouTube title.');
    act(() => r.unmount());
  });
});

describe('Composer: TikTok privacy is required', () => {
  it('never sends TikTok until the privacy choice is made, then sends the options', async () => {
    const r = await openComposer();
    await pick(r, 'tiktok');
    await useUpload(r);
    await attachVideo(r);
    await setCaption(r, 'My TikTok caption here.');
    await setMode(r, 'now');
    await press(button(r, 'Post now'));
    expect(mockPublishNow).not.toHaveBeenCalled();
    expect(visibleText(r)).toContain('Select who can view this video');

    mockTikTok = { problem: null, options: TIKTOK_OPTIONS };
    await setCaption(r, 'My TikTok caption here!'); // re-render with the new card state
    await press(button(r, 'Post now'));
    expect(mockPublishNow).toHaveBeenCalledTimes(1);
    expect(mockPublishNow.mock.calls[0][0].tiktok).toEqual(TIKTOK_OPTIONS);
    act(() => r.unmount());
  });
});

describe('Composer: copy caption', () => {
  it('copies the caption exactly as written', async () => {
    const r = await openComposer();
    await setCaption(r, 'Copy me exactly.');
    await press(button(r, 'Copy caption'));
    expect(mockSetString).toHaveBeenCalledWith('Copy me exactly.');
    expect(visibleText(r)).toContain('Caption copied');
    act(() => r.unmount());
  });
});
