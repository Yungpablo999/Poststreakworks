// Settings → Appearance → Theme: Automatic follows the phone, Light and Dark stay put and are remembered.
import AsyncStorage from '@react-native-async-storage/async-storage';

type Mod = typeof import('../appearance');
const flush = () => new Promise((r) => setTimeout(r, 0));

/** A fresh app start on a phone set to light or dark. `phone.set` is the phone changing by itself. */
function start(system: 'light' | 'dark') {
  let mod!: Mod;
  const phone = { scheme: system, forced: null as string | null, listener: (_: any) => {}, set(s: 'light' | 'dark') { this.scheme = s; this.listener({ colorScheme: s }); } };
  // resetModules, not isolateModules: react-native loads Appearance again on every use
  jest.resetModules();
  {
    jest.doMock('@react-native-async-storage/async-storage', () => AsyncStorage);
    const { Appearance } = require('react-native');
    jest.spyOn(Appearance, 'getColorScheme').mockImplementation(() => phone.scheme);
    jest.spyOn(Appearance, 'setColorScheme').mockImplementation((s: any) => void (phone.forced = s));
    jest.spyOn(Appearance, 'addChangeListener').mockImplementation((l: any) => ((phone.listener = l), { remove() {} }));
    mod = require('../appearance');
  }
  return { mod, phone };
}
afterEach(async () => { jest.restoreAllMocks(); await AsyncStorage.clear(); });

it('is Automatic to begin with, and follows the phone', async () => {
  const { mod, phone } = start('light');
  await flush();
  expect([mod.getThemeChoice(), mod.getMode()]).toEqual(['auto', 'light']);
  phone.set('dark');
  expect(mod.getMode()).toBe('dark');
});

it('stays dark when picked, whatever the phone does, and after a restart', async () => {
  const { mod, phone } = start('light');
  mod.setTheme('dark');
  expect([mod.getMode(), phone.forced]).toEqual(['dark', 'dark']);
  phone.set('light');
  expect(mod.getMode()).toBe('dark');
  await flush();
  const next = start('light');
  await flush();
  expect([next.mod.getThemeChoice(), next.mod.getMode()]).toEqual(['dark', 'dark']);
});

it('goes back to following the phone', async () => {
  const { mod, phone } = start('light');
  mod.setTheme('dark');
  mod.setTheme('auto');
  await flush();
  expect([mod.getThemeChoice(), mod.getMode(), phone.forced]).toEqual(['auto', 'light', 'unspecified']);
  expect(await AsyncStorage.getItem('poststreak-theme')).toBeNull();
});

it('a slow read at startup never undoes a fresh pick', async () => {
  await AsyncStorage.setItem('poststreak-theme', 'dark');
  const { mod } = start('light');
  mod.setTheme('light');
  await flush();
  expect(mod.getMode()).toBe('light');
});
