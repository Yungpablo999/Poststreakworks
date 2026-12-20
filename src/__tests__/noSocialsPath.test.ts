// App Review: the reviewer will not connect TikTok, Instagram or any other account. Every flow they
// can reach must still work with zero connected platforms: onboarding can be skipped, a post can be
// written and saved as a draft, and Autopilot's Review first mode writes drafts.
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

// No connected platforms, from the backend's point of view
jest.mock('../api/platforms', () => ({
  ...jest.requireActual('../api/platforms'),
  platformsApi: { list: jest.fn(async () => []), disconnect: jest.fn(async () => undefined) },
}));

const mockCreateDraft = jest.fn();
jest.mock('../api/drafts', () => ({
  ...jest.requireActual('../api/drafts'),
  draftsApi: {
    list: jest.fn(async () => []),
    create: (input: unknown) => mockCreateDraft(input),
    update: jest.fn(),
    remove: jest.fn(),
  },
}));

const mockRun = jest.fn();
const mockConfig = { topics: ['building in public'], platforms: ['linkedin'], frequency: 1, mode: 'suggest', enabled: false, last_run_at: null };
jest.mock('../api/autopilot', () => ({
  ...jest.requireActual('../api/autopilot'),
  autopilotApi: {
    getConfig: jest.fn(async () => ({ ...mockConfig })),
    saveConfig: jest.fn(async (c: object) => c),
    run: () => mockRun(),
  },
}));

(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 50));
  });
const button = (r: ReactTestRenderer, title: string) =>
  r.root.findAll((n) => n.props.title === title && typeof n.props.onPress === 'function')[0];

describe('No connected platforms', () => {
  it('onboarding: the connect step can be skipped, and the plan step still follows', async () => {
    const { PlatformConnectScreen } = require('../screens/PlatformConnectScreen');
    const onContinue = jest.fn();
    const r = await mount(React.createElement(PlatformConnectScreen, { onBack: () => {}, onContinue, onSkipLater: () => {} }));
    await settle();
    const skip = button(r, 'Skip for now');
    expect(skip).toBeDefined();
    expect(skip.props.disabled).toBeFalsy();
    expect(visibleText(r)).toMatch(/skip and connect later/);
    expect(visibleText(r)).not.toMatch(/Connect one to continue|Connect at least one/);
    await act(async () => {
      skip.props.onPress();
    });
    expect(onContinue).toHaveBeenCalledWith([]);
    act(() => r.unmount());
  });

  it('composer: a post can be written and saved as a draft without a platform', async () => {
    mockCreateDraft.mockImplementation(async (input: { content: string }) => ({ id: 'd1', content: input.content, platforms: [], format: null, created_at: 'T', updated_at: 'T' }));
    const { PostComposerScreen } = require('../screens/PostComposerScreen');
    const r = await mount(React.createElement(PostComposerScreen, { ideaTitle: 'My first post', userProfile: FREE_CREATOR, onBack: () => {} }));
    await settle();
    const caption = r.root.findAll((n) => typeof n.props.onChangeText === 'function' && typeof n.type !== 'string' && n.props.multiline)[0];
    expect(caption).toBeDefined();
    await act(async () => {
      caption.props.onChangeText('Writing my first post without any account connected.');
    });
    await act(async () => {
      // With no account connected the composer starts on "Save draft"
      (button(r, 'Save draft') ?? button(r, 'Save as draft')).props.onPress();
    });
    await settle();
    expect(mockCreateDraft).toHaveBeenCalledWith(expect.objectContaining({ content: 'Writing my first post without any account connected.' }));
    act(() => r.unmount());
  });

  it('autopilot: Review first says no account is needed and Run now writes drafts', async () => {
    mockRun.mockResolvedValue({ message: 'Jarvis wrote 1 draft', generated: [{ platform: 'linkedin', content: 'A draft', status: 'draft' }], errors: [] });
    const { AutopilotScreen } = require('../screens/AutopilotScreen');
    const r = await mount(React.createElement(AutopilotScreen, { onBack: () => {} }));
    await settle();
    expect(visibleText(r)).toContain('No account needed');
    await act(async () => {
      button(r, 'Run now').props.onPress();
    });
    await settle();
    expect(mockRun).toHaveBeenCalled();
    act(() => r.unmount());
  });
});
