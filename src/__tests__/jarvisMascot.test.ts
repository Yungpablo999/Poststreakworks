// Jarvis is a rounded square with eyes (the cloudy blob in the logo): it renders in every mood and shape, works and
// grows while a reply is being written, hops happy when it lands, and stands still with Reduce Motion.
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act } from 'react-test-renderer';
import fs from 'fs';
import path from 'path';
import { mount } from './helpers/renderText';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useReducedMotion: () => true,
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null], loadAsync: async () => undefined, isLoaded: () => true }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true), getStringAsync: async () => '' }));
jest.mock('../mascot/mascot', () => ({ ...jest.requireActual('../mascot/mascot'), express: jest.fn(), react: jest.fn() }));
jest.mock('../api/ai', () => ({ ...jest.requireActual('../api/ai'), askJarvis: jest.fn() }));

jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
afterAll(() => jest.clearAllTimers());

const { Bloub } = require('../components/Bloub');
const { SHAPE_BY_ID } = require('../bloub/skins');
const {
  JarvisMascot,
  JARVIS_MOODS,
  JARVIS_SHAPES,
  DEFAULT_JARVIS_SHAPE,
  LOGO_JARVIS_SHAPE,
  moodFace,
  shapeRadii,
} = require('../components/jarvis/JarvisMascot');
const { JarvisOrb } = require('../components/JarvisOrb');
const { BrandLogo } = require('../components/BrandLogo');
const { FloatingGhost } = require('../components/home/HomeDayZero');
const { JarvisChatPanel, JarvisLauncher, HAPPY_MS } = require('../components/jarvis/JarvisChat');
const chat = require('../jarvis/chat');
const { askJarvis } = require('../api/ai');

const reduceMotion = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled');
beforeEach(() => reduceMotion.mockResolvedValue(false));

type R = Awaited<ReturnType<typeof mount>>;
const bloubs = (r: R) => r.root.findAll((n) => n.type === Bloub);
const byId = (r: R, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.type !== 'string');
const face = (r: R, id: string) => byId(r, id)[0].findAll((n) => n.type === Bloub)[0].props;

describe('JarvisMascot', () => {
  it('is the square by default, everywhere Jarvis shows', async () => {
    expect(DEFAULT_JARVIS_SHAPE).toBe('square');
    const r = await mount(React.createElement(JarvisOrb, { size: 32 }));
    const [b] = bloubs(r);
    expect(b.props.radii).toBe(SHAPE_BY_ID.get('squircle').radii);
    act(() => r.unmount());
  });

  it('the logo and the Home welcome card use the cloudy blob', async () => {
    expect(LOGO_JARVIS_SHAPE).toBe('blob');
    const logo = await mount(React.createElement(BrandLogo, { size: 'md' }));
    expect(face(logo, 'brand-logo-mascot').radii).toBe(SHAPE_BY_ID.get('galet').radii);
    act(() => logo.unmount());

    const home = await mount(React.createElement(FloatingGhost));
    const [b] = bloubs(home);
    expect(b.props.radii).toBe(SHAPE_BY_ID.get('galet').radii);
    act(() => home.unmount());
  });

  it('the splash screen blob comes out, glances around, then smiles', async () => {
    const { SplashScreen, SPLASH_GLANCE_MS, SPLASH_SMILE_MS } = require('../screens/SplashScreen');
    const r = await mount(React.createElement(SplashScreen, { onFinish: () => {} }));
    const now = () => face(r, 'splash-mascot');
    expect(now().radii).toBe(SHAPE_BY_ID.get('galet').radii);
    expect(now().expression).toBe(moodFace('idle').expression);
    await act(async () => jest.advanceTimersByTime(SPLASH_GLANCE_MS + 10));
    expect(now().expression).toBe(moodFace('thinking').expression);
    await act(async () => jest.advanceTimersByTime(SPLASH_SMILE_MS - SPLASH_GLANCE_MS));
    expect(now().expression).toBe(moodFace('happy').expression);
    act(() => r.unmount());
  });

  it('the companion mascot is Jarvis on phones too, the same as the desktop sidebar', () => {
    const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    for (const f of ['components/FreeAppHeader.tsx', 'components/web/MobileWebBar.tsx', 'components/web/AppSidebar.tsx']) {
      const companions = read(f).match(/<LiveMascot[^>]*\/>/g) ?? [];
      expect(companions.length).toBeGreaterThan(0);
      for (const tag of companions) expect(tag).toContain('face="bloub"');
    }
  });

  it('renders every mood in every shape', async () => {
    for (const shape of JARVIS_SHAPES) {
      for (const mood of JARVIS_MOODS) {
        const r = await mount(React.createElement(JarvisMascot, { size: 96, mood, shape }));
        const [b] = bloubs(r);
        expect(b.props.radii).toBe(shapeRadii(shape));
        expect(b.props.radii.every((x: number) => x > 0.3 && x <= 1.2)).toBe(true);
        expect({ state: b.props.state, expression: b.props.expression }).toEqual(moodFace(mood));
        act(() => r.unmount());
      }
    }
  });

  it('shows a different face for idle, thinking, working, happy', () => {
    const faces = (['idle', 'thinking', 'working', 'happy'] as const).map((m) => JSON.stringify(moodFace(m)));
    expect(new Set(faces).size).toBe(4);
  });

  it('always keeps its body and eyes (no state that turns it into dots or drops the shape)', () => {
    for (const mood of JARVIS_MOODS) expect(['thinking', 'sleep', 'orbit']).not.toContain(moodFace(mood).state);
  });

  it('changes its face when the mood changes', async () => {
    const r = await mount(React.createElement(JarvisMascot, { size: 80, mood: 'idle' }));
    expect(bloubs(r)[0].props.state).toBe('idle');
    await act(async () => r.update(React.createElement(JarvisMascot, { size: 80, mood: 'working' })));
    expect(bloubs(r)[0].props.state).toBe('wide');
    await act(async () => r.update(React.createElement(JarvisMascot, { size: 80, mood: 'happy' })));
    expect(bloubs(r)[0].props.expression).toBe('heureux');
    act(() => r.unmount());
  });

  it('has a glow when big, none when it is a small icon', async () => {
    const big = await mount(React.createElement(JarvisMascot, { size: 80, testID: 'm' }));
    expect(byId(big, 'm-halo')).toHaveLength(1);
    act(() => big.unmount());
    const small = await mount(React.createElement(JarvisMascot, { size: 26, testID: 'm' }));
    expect(byId(small, 'm-halo')).toHaveLength(0);
    act(() => small.unmount());
  });

  it('moves when allowed, stands still with Reduce Motion', async () => {
    const r = await mount(React.createElement(JarvisMascot, { size: 64 }));
    expect(bloubs(r)[0].props.animated).toBe(true);
    act(() => r.unmount());

    reduceMotion.mockResolvedValue(true);
    const still = await mount(React.createElement(JarvisMascot, { size: 64, mood: 'working' }));
    expect(bloubs(still)[0].props.animated).toBe(false);
    // the face still says what it's doing
    expect(bloubs(still)[0].props.state).toBe('wide');
    act(() => still.unmount());
  });

  it('keeps its eyes in dark mode (the eye holes opt out of the dark-mode recolouring)', async () => {
    const { Mask } = require('react-native-svg');
    const r = await mount(React.createElement(JarvisMascot, { size: 64 }));
    const mask = r.root.findAll((n) => n.type === Mask)[0];
    const shapes = mask.findAll((n) => typeof n.type !== 'string' && typeof n.props.fill === 'string');
    const holes = shapes.filter((n) => n.props.fill === '#000');
    expect(holes.length).toBeGreaterThanOrEqual(2);
    for (const n of shapes) expect(n.props['data-keep-colors']).toBe(true);
    act(() => r.unmount());
  });

  it('can be drawn still on purpose (long lists of avatars)', async () => {
    const r = await mount(React.createElement(JarvisOrb, { size: 26, animated: false }));
    expect(bloubs(r)[0].props.animated).toBe(false);
    act(() => r.unmount());
  });
});

describe('Jarvis in the chat', () => {
  afterEach(() => {
    act(() => chat.resetJarvis());
    act(() => chat.closeJarvis());
  });

  it('the Ask Jarvis button shows a big Jarvis', async () => {
    const r = await mount(React.createElement(JarvisLauncher, {}));
    const b = face(r, 'jarvis-launcher-mascot');
    expect(b.size).toBeGreaterThanOrEqual(40);
    expect(b.radii).toBe(shapeRadii('square'));
    act(() => r.unmount());
  });

  it('works big while replying, then looks happy, then settles', async () => {
    let finish: (t: string) => void = () => {};
    (askJarvis as jest.Mock).mockImplementation(() => new Promise<string>((res) => (finish = res)));

    const r = await mount(React.createElement(JarvisChatPanel));
    await act(async () => chat.openJarvis());
    expect(face(r, 'jarvis-head-mascot').size).toBeGreaterThanOrEqual(56);
    expect(face(r, 'jarvis-head-mascot').state).toBe('idle');
    expect(byId(r, 'jarvis-working-mascot')).toHaveLength(0);

    await act(async () => chat.ask('Give me a hook about mornings'));
    const working = face(r, 'jarvis-working-mascot');
    expect(working.size).toBeGreaterThanOrEqual(96);
    expect(working.state).toBe('wide');
    expect(face(r, 'jarvis-head-mascot').state).toBe('wide');

    await act(async () => finish('Wake up before your excuses do.'));
    expect(byId(r, 'jarvis-working-mascot')).toHaveLength(0);
    expect(face(r, 'jarvis-head-mascot').expression).toBe('heureux');

    await act(async () => jest.advanceTimersByTime(HAPPY_MS + 10));
    expect(face(r, 'jarvis-head-mascot').state).toBe('idle');
    expect(face(r, 'jarvis-head-mascot').expression).toBe('attentif');
    act(() => r.unmount());
  });
});
