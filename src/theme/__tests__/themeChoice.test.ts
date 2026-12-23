// Two themes, Light and Dark, picked in Settings → Appearance and remembered on the device.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readFileSync } from 'fs';
import { join } from 'path';

type Mod = typeof import('../appearance');
const flush = () => new Promise((r) => setTimeout(r, 0));
const realWindow = (global as any).window;

/** A fresh app start on a device set to light or dark. `phone.set` is the phone changing by itself. */
function start(system: 'light' | 'dark', os: 'ios' | 'web' = 'ios') {
  const phone = { scheme: system, forced: null as string | null, listener: (_: any) => {}, set(s: 'light' | 'dark') { this.scheme = s; this.listener({ colorScheme: s }); } };
  // resetModules, not isolateModules: react-native loads Appearance again on every use
  jest.resetModules();
  jest.doMock('@react-native-async-storage/async-storage', () => AsyncStorage);
  const { Appearance, Platform } = require('react-native');
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  jest.spyOn(Appearance, 'getColorScheme').mockImplementation(() => phone.scheme);
  jest.spyOn(Appearance, 'setColorScheme').mockImplementation((s: any) => void (phone.forced = s));
  jest.spyOn(Appearance, 'addChangeListener').mockImplementation((l: any) => ((phone.listener = l), { remove() {} }));
  const mod: Mod = require('../appearance');
  return { mod, phone };
}
function webStorage(stored: Record<string, string> = {}, search = '') {
  (global as any).window = { location: { search }, localStorage: { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => void (stored[k] = v) } };
  return stored;
}
afterEach(async () => {
  jest.restoreAllMocks();
  (global as any).window = realWindow;
  await AsyncStorage.clear();
});

it('offers Light and Dark, nothing else', () => {
  const { mod } = start('light');
  expect(mod.THEMES.map((t) => mod.THEME_NAMES[t])).toEqual(['Light', 'Dark']);
  const settings = readFileSync(join(__dirname, '../../components/UserProfileModal.tsx'), 'utf8');
  expect(settings).toMatch(/styles\.section}>Appearance</);
  expect(settings).toMatch(/THEMES\.map/);
});

it('starts with the one the phone is using, then stays there', async () => {
  const { mod, phone } = start('dark');
  await flush();
  expect([mod.getMode(), phone.forced, await AsyncStorage.getItem('poststreak-theme')]).toEqual(['dark', 'dark', 'dark']);
  phone.set('light');
  expect(mod.getMode()).toBe('dark');
  const next = start('light');
  await flush();
  expect(next.mod.getMode()).toBe('dark');
});

it('switches at once, tells the phone, and is remembered', async () => {
  const { mod, phone } = start('light');
  await flush();
  const seen: string[] = [];
  mod.subscribeMode((m) => seen.push(m));
  mod.setTheme('dark');
  expect([mod.getMode(), phone.forced, seen]).toEqual(['dark', 'dark', ['dark']]);
  await flush();
  const next = start('light');
  await flush();
  expect(next.mod.getMode()).toBe('dark');
});

it('a slow read at startup never undoes a fresh pick', async () => {
  await AsyncStorage.setItem('poststreak-theme', 'dark');
  const { mod } = start('light');
  mod.setTheme('light');
  await flush();
  expect(mod.getMode()).toBe('light');
  expect(await AsyncStorage.getItem('poststreak-theme')).toBe('light');
});

it('web: remembered, and an old Studio choice or link is ignored', () => {
  const stored = webStorage({ 'poststreak-look': 'studio', 'poststreak-theme': 'dark' }, '?theme=studio');
  const { mod } = start('light', 'web');
  mod.installAppearance();
  const sheet = mod.createThemed({ button: { backgroundColor: '#5B3EE8' } }, {});
  expect([mod.getMode(), sheet.button.backgroundColor]).toEqual(['dark', '#5B3EE8']);
  mod.setTheme('light');
  expect(stored['poststreak-theme']).toBe('light');
  expect(sheet.button.backgroundColor).toBe('#5B3EE8');
});

it('light hands back exactly the colours it was written with', () => {
  const { mod } = start('light');
  mod.installAppearance();
  const src = { page: { backgroundColor: '#F7F5F0' }, title: { color: '#171420', fontWeight: '800' as const } };
  const sheet = mod.createThemed(src, {});
  expect([sheet.page, sheet.title]).toEqual([src.page, src.title]);
});

it('dark converts every design colour as it always has', () => {
  // In the same order as recorded (the converter remembers results)
  const baseline: Record<string, [string, string, string]> = JSON.parse(readFileSync(join(__dirname, 'classicDarkBaseline.json'), 'utf8'));
  const { mod } = start('dark');
  mod.installAppearance();
  for (const [v, want] of Object.entries(baseline))
    expect([mod.darkColor('backgroundColor', v), mod.darkColor('color', v), mod.darkColor('borderColor', v)]).toEqual(want);
});

it('the brand colours are untouched', () => {
  const { ds } = require('../colors');
  expect([ds.purple, ds.bg, ds.ink]).toEqual(['#5B3EE8', '#F7F5F0', '#171420']);
});
