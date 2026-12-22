// The Studio look (Settings → Appearance, or ?theme=studio on the web):
// Classic stays the default and unchanged, Studio switches at once and is remembered.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readFileSync } from 'fs';
import { join } from 'path';

type Appearance = typeof import('../appearance');

const flush = () => new Promise((r) => setTimeout(r, 0));

/** A fresh copy of the appearance module (and a fresh StyleSheet patch), like a new app start */
function freshAppearance(opts: { os?: string } = {}): Appearance {
  let mod!: Appearance;
  jest.isolateModules(() => {
    // One phone storage across app starts
    jest.doMock('@react-native-async-storage/async-storage', () => AsyncStorage);
    const RN = require('react-native');
    if (opts.os) Object.defineProperty(RN.Platform, 'OS', { configurable: true, get: () => opts.os });
    mod = require('../appearance');
    mod.installAppearance();
  });
  return mod;
}

function withWebWindow(search: string, stored: Record<string, string> = {}) {
  const store = { ...stored };
  (global as any).window = {
    location: { search },
    localStorage: {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    },
  };
  return store;
}

const realOS = require('react-native').Platform.OS;
const realWindow = (global as any).window;

afterEach(async () => {
  Object.defineProperty(require('react-native').Platform, 'OS', { configurable: true, get: () => realOS });
  (global as any).window = realWindow;
  await AsyncStorage.clear();
});

describe('default', () => {
  it('is Classic for everyone, with nothing saved', async () => {
    const ap = freshAppearance();
    expect(ap.getLook()).toBe('classic');
    await expect(ap.loadSavedLook()).resolves.toBe('classic');
  });

  it('a Classic StyleSheet hands back exactly the colours it was written with', () => {
    const ap = freshAppearance();
    const src = {
      page: { flex: 1, backgroundColor: '#F7F5F0' },
      button: { backgroundColor: '#5B3EE8', borderColor: '#3F25BF', borderWidth: 1, borderRadius: 999 },
      title: { color: '#171420', fontWeight: '800' as const, fontSize: 24 },
      glass: { backgroundColor: 'rgba(255, 255, 255, 0.7)', shadowColor: '#3F25BF', shadowOpacity: 0.16 },
    };
    const sheet = ap.createThemed(src, {});
    expect(ap.getLook()).toBe('classic');
    for (const k of Object.keys(src) as (keyof typeof src)[]) expect(sheet[k]).toEqual(src[k]);
  });
});

describe('switching', () => {
  it('applies at once: styles read after the switch are the Studio ones, and back again', () => {
    const ap = freshAppearance();
    const sheet = ap.createThemed(
      {
        page: { backgroundColor: '#F7F5F0' },
        button: { backgroundColor: '#5B3EE8' },
        title: { color: '#171420', fontWeight: '800' as const },
        pro: { backgroundColor: '#F2C14E' },
      },
      {},
    );
    const seen: string[] = [];
    const stop = ap.subscribeLook((l) => seen.push(l));

    ap.setLook('studio');
    expect(seen).toEqual(['studio']);
    expect(sheet.page.backgroundColor).toBe('#FAF8F5'); // warm off-white page
    expect(sheet.button.backgroundColor).toBe('#1D1D1C'); // purple buttons → near-black pills
    expect(sheet.title).toEqual({ color: '#0F0E0D', fontWeight: '700' }); // ink, a touch lighter
    expect(sheet.pro.backgroundColor).toBe('#F2C14E'); // Pro gold keeps its meaning

    ap.setLook('classic');
    expect(seen).toEqual(['studio', 'classic']);
    expect(sheet.button.backgroundColor).toBe('#5B3EE8');
    expect(sheet.title).toEqual({ color: '#171420', fontWeight: '800' });
    stop();
  });

  it('is saved on the device and comes back at the next start', async () => {
    const ap = freshAppearance();
    ap.setLook('studio');
    await flush();
    expect(await AsyncStorage.getItem(ap.LOOK_STORAGE_KEY)).toBe('studio');

    const next = freshAppearance(); // the app starts again
    await expect(next.loadSavedLook()).resolves.toBe('studio');
    expect(next.getLook()).toBe('studio');
  });

  it('notes the creator’s own switch once, for the Undo message', () => {
    const ap = freshAppearance();
    ap.setLook('studio');
    expect(ap.takeLookChange()).toEqual({ from: 'classic', to: 'studio' });
    expect(ap.takeLookChange()).toBeNull();
  });

  it('works with dark mode too: warm charcoal page and coral buttons', () => {
    const ap = freshAppearance();
    const sheet = ap.createThemed({ page: { backgroundColor: '#F7F5F0' }, button: { backgroundColor: '#5B3EE8' } }, {});
    ap.setLook('studio');
    ap.setMode('dark');
    expect(sheet.button.backgroundColor).toBe('#F56138');
    const page = sheet.page.backgroundColor as string;
    expect(page).not.toBe('#13101C'); // not Classic's purple-black
    expect(page.toUpperCase()).toMatch(/^#(1|2)[0-9A-F]{5}$/);
  });
});

describe('web address switch', () => {
  it('?theme=studio turns Studio on and remembers it', () => {
    const store = withWebWindow('?start=signin&theme=studio');
    const ap = freshAppearance({ os: 'web' });
    expect(ap.getLook()).toBe('studio');
    expect(store['poststreak-look']).toBe('studio');

    withWebWindow('', store); // a later visit without the address switch
    expect(freshAppearance({ os: 'web' }).getLook()).toBe('studio');
  });

  it('?theme=classic turns it back off; anything else is ignored', () => {
    const store = withWebWindow('?theme=classic', { 'poststreak-look': 'studio' });
    expect(freshAppearance({ os: 'web' }).getLook()).toBe('classic');
    expect(store['poststreak-look']).toBe('classic');

    withWebWindow('?theme=fish', {});
    expect(freshAppearance({ os: 'web' }).getLook()).toBe('classic');
  });

  it('reads the address switch', () => {
    const { lookFromUrl } = freshAppearance();
    expect(lookFromUrl('?theme=studio')).toBe('studio');
    expect(lookFromUrl('?a=1&theme=Studio')).toBe('studio');
    expect(lookFromUrl('?theme=classic')).toBe('classic');
    expect(lookFromUrl('?theme=dark')).toBeNull();
    expect(lookFromUrl('')).toBeNull();
    expect(lookFromUrl(undefined)).toBeNull();
  });
});

describe('Classic is unchanged', () => {
  it('dark mode converts every design-system colour exactly as before Studio existed', () => {
    // Recorded from main before this change, in the same order (the converter remembers results)
    const baseline: Record<string, [string, string, string]> = JSON.parse(
      readFileSync(join(__dirname, 'classicDarkBaseline.json'), 'utf8'),
    );
    const ap = freshAppearance();
    for (const [value, [bg, text, line]] of Object.entries(baseline)) {
      expect([ap.darkColor('backgroundColor', value), ap.darkColor('color', value), ap.darkColor('borderColor', value)]).toEqual([
        bg,
        text,
        line,
      ]);
    }
  });

  it('the Classic colour tokens are untouched', () => {
    const { colors, ds, lightTheme } = require('../colors');
    expect(ds.purple).toBe('#5B3EE8');
    expect(ds.bg).toBe('#F7F5F0');
    expect(ds.ink).toBe('#171420');
    expect(colors.primary).toBe('#5B3EE8');
    expect(lightTheme.bg).toBe('#F7F5F0');
  });

  it('Settings offers the theme, and Classic and Studio, under Appearance', () => {
    const src = readFileSync(join(__dirname, '../../components/UserProfileModal.tsx'), 'utf8');
    expect(src).toMatch(/styles\.section}>Appearance</);
    expect(src).toMatch(/<AppearanceRow \/>/);
    expect(src).toMatch(/options=\{LOOKS\}[\s\S]*onPick=\{setLook\}/);
    expect(src).toMatch(/options=\{THEME_CHOICES\}[\s\S]*setTheme\(t\)/);
  });
});

describe('the round look button: Light → Dark → Studio', () => {
  it('steps through the three looks in order and back to Light', () => {
    const a = freshAppearance();
    a.setLook('classic');
    a.setMode('light');
    expect(a.currentAppearance()).toBe('light');
    expect(a.cycleAppearance()).toBe('dark');
    expect([a.getLook(), a.getMode()]).toEqual(['classic', 'dark']);
    expect(a.cycleAppearance()).toBe('studio');
    expect([a.getLook(), a.getMode()]).toEqual(['studio', 'light']);
    expect(a.cycleAppearance()).toBe('light');
    expect([a.getLook(), a.getMode()]).toEqual(['classic', 'light']);
  });

  it('from Studio in dark mode the next step is Light Classic', () => {
    const a = freshAppearance();
    a.setLook('studio');
    a.setMode('dark');
    expect(a.currentAppearance()).toBe('studio');
    expect(a.cycleAppearance()).toBe('light');
    expect([a.getLook(), a.getMode()]).toEqual(['classic', 'light']);
  });
});
