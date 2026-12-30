// The creator's own answers reach Jarvis: from sign-up, from the profile sheet, and from Jarvis's
// "Teach me about you" card for creators who joined before the app kept them.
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
const mockGet = jest.fn(async (path: string) => (path === '/api/brain' ? { answers: null, learnFromPosts: true } : { platforms: [], enabled: true }));
jest.mock('../api/authFetch', () => ({
  api: { get: (p: string) => mockGet(p), put: jest.fn(async () => ({})), post: jest.fn(async () => ({})), patch: jest.fn(async () => ({})), delete: jest.fn(async () => ({})) },
  authFetch: jest.fn(async () => { throw new Error('offline in tests'); }),
  ApiError: class extends Error {},
}));
(global as { fetch?: unknown }).fetch = jest.fn(() => Promise.reject(new Error('offline in tests')));
jest.setTimeout(120000);
jest.useFakeTimers({ advanceTimers: true, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { creatorBrain } = require('../config/creatorBrain') as typeof import('../config/creatorBrain');
const { UserProfileModal, NEW_CREATOR_PROFILE } = require('../components/UserProfileModal');
const { AccountActionsContext } = require('../components/accountActions');

const pressable = (r: ReactTestRenderer, label: string) =>
  r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.accessibilityLabel === label)[0];
const press = async (r: ReactTestRenderer, label: string) => {
  const node = pressable(r, label);
  if (!node) throw new Error(`nothing to press: ${label}`);
  await act(async () => node.props.onPress());
};
const pressSave = async (r: ReactTestRenderer) => {
  const node = r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.title === 'Save changes')[0];
  if (!node) throw new Error('nothing to save');
  await act(async () => node.props.onPress());
};
const settle = () => act(async () => creatorBrain.settled());
const app = readFileSync(join(__dirname, '..', '..', 'App.tsx'), 'utf8');

beforeEach(async () => {
  creatorBrain.signedIn('someone');
  creatorBrain.signedOut();
  await creatorBrain.settled();
});

it('a niche in the creator’s own words is passed on in their words, not as an id', async () => {
  const { NicheSelectionScreen } = require('../screens/NicheSelectionScreen');
  const onContinue = jest.fn();
  const r = await mount(React.createElement(NicheSelectionScreen, { onContinue, initial: ['food', 'Plant care'] }));
  const go = r.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.title === 'Continue')[0];
  await act(async () => go.props.onPress());
  expect(onContinue).toHaveBeenCalledWith(['food', 'Plant care']);
});

it('ideas use the creator’s own niche', () => {
  const { nicheBrief, profileNiches } = require('../hooks/useIdeaBuffer');
  expect(nicheBrief(profileNiches(['food', 'Plant care']), 'often')).toMatch(/^Food, Plant care \(/);
  expect(profileNiches([])).toEqual(['lifestyle']);
  expect(profileNiches(['Tech & Business'])).toEqual(['tech']);
  expect(profileNiches(['Life coaching', 'Food photography'])).toEqual(['Life coaching', 'Food photography']);
});

it('a new creator’s profile has no made-up niches', () => {
  expect(NEW_CREATOR_PROFILE.niches).toEqual([]);
});

describe('the profile sheet', () => {
  const sheet = (props: Record<string, unknown> = {}, actions = {}) =>
    React.createElement(AccountActionsContext.Provider, { value: actions },
      React.createElement(UserProfileModal, { visible: true, onClose: () => {}, initialProfile: { ...FREE_CREATOR, niches: [] }, ...props }));

  it('shows the creator’s niches, their own words included, and saves a change', async () => {
    creatorBrain.save({ niches: ['food', 'Plant care'] });
    const r = await mount(sheet({ initialProfile: { ...FREE_CREATOR, niches: ['food', 'Plant care'] } }));
    expect(visibleText(r)).toContain('Plant care');
    await press(r, 'Comedy');
    await press(r, 'Education'); // a fourth: not added
    await pressSave(r);
    expect(creatorBrain.get().niches).toEqual(['food', 'Plant care', 'comedy']);
  });

  it('saving something else sends no niches', async () => {
    const r = await mount(sheet());
    const name = r.root.findAll((n) => typeof n.props.onChangeText === 'function' && n.props.accessibilityLabel === 'Name')[0];
    await act(async () => name.props.onChangeText('Sam R'));
    await pressSave(r);
    expect(creatorBrain.get()).toMatchObject({ niches: [], edited: [], fresh: false });
  });

  it('niches that load after it opened are not wiped by saving something else', async () => {
    let load: (niches: string[]) => void = () => {};
    const Page = () => {
      const [niches, setNiches] = React.useState<string[]>([]);
      load = setNiches;
      return sheet({ initialProfile: { ...FREE_CREATOR, niches } });
    };
    const r = await mount(React.createElement(Page));
    await act(async () => load(['food']));
    const name = r.root.findAll((n) => typeof n.props.onChangeText === 'function' && n.props.accessibilityLabel === 'Name')[0];
    await act(async () => name.props.onChangeText('Sam R'));
    await pressSave(r);
    expect(creatorBrain.get().edited).toEqual([]);
  });

  it('opens the questions about goal and voice', async () => {
    const onTeachJarvis = jest.fn();
    const r = await mount(sheet({}, { onTeachJarvis }));
    await press(r, 'Teach Jarvis about you');
    expect(onTeachJarvis).toHaveBeenCalled();
  });

  it('has a switch to stop Jarvis learning from posts, on until it is switched off', async () => {
    const r = await mount(sheet({ initialSubTab: 'settings' }));
    const row = () => r.root.findAll((n) => n.props.title === 'Learn from my posts' && typeof n.props.onChange === 'function')[0];
    expect(row().props.value).toBe(true);
    await act(async () => row().props.onChange(false));
    expect(creatorBrain.get().learn).toBe(false);
    expect(row().props.value).toBe(false);
  });
});

describe('Jarvis asks a creator he knows nothing about', () => {
  const chat = require('../jarvis/chat') as typeof import('../jarvis/chat');
  const panel = async () => {
    const { JarvisChatPanel } = require('../components/jarvis/JarvisChat');
    await act(async () => chat.openJarvis());
    return mount(React.createElement(JarvisChatPanel));
  };
  it('and opens the questions; the card goes once they are answered', async () => {
    const open = jest.fn();
    chat.setGhostHands({ open, compose: jest.fn() });
    creatorBrain.signedIn('u1');
    await settle();
    const r = await panel();
    await press(r, 'Teach Jarvis about you');
    expect(open).toHaveBeenCalledWith('teach');
    await act(async () => creatorBrain.save({ niches: ['food'] }));
    expect(pressable(r, 'Teach Jarvis about you')).toBeUndefined();
  });
});

describe('App.tsx', () => {
  it('sends the answers after sign-in, and clears them on sign-out', () => {
    const start = app.indexOf('const applySession');
    const body = app.slice(start, app.indexOf('React.useEffect', start));
    // An app opened offline also starts with no session: only a real sign-out clears the answers
    expect(body.slice(0, body.indexOf('return;'))).not.toContain('creatorBrain.signedOut()');
    expect(app).toMatch(/if \(event === 'SIGNED_OUT'\) creatorBrain\.signedOut\(\);/);
    expect(app.slice(app.indexOf('const handleLogout'), app.indexOf('const handleDeleteAccount'))).toContain('creatorBrain.signedOut()');
    // before the "same person" early return, so a change that failed is tried again
    const at = body.indexOf('creatorBrain.signedIn(creator?.id ?? session.user.id)');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(body.indexOf('last.id === session.user.id'));
  });
  it('a signed-in creator answering the questions goes back Home, never to sign-up', () => {
    expect(app).toMatch(/onContinue=\{teaching \? finishTeaching : handleAboutContinue\}/);
    expect(app).toMatch(/case 'niche':\s*if \(teaching\) return 'dashboard';/);
  });
  it('shows them no sign-up step and no "Sign in" link on the web', () => {
    expect(app).toMatch(/const authStep = teaching \? null : /);
    expect(app).toMatch(/switchAction=\{teaching \? undefined : /);
  });
  it('says in sign-up that Jarvis learns from posts, and where to stop it', () => {
    expect(readFileSync(join(__dirname, '..', 'screens', 'AboutYouScreen.tsx'), 'utf8')).toMatch(/learns from your posts[^<]*Settings/);
  });
});
