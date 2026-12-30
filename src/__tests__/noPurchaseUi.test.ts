// v1 is free-only: no price, checkout, saved card or wallet anywhere in the app's source, so none
// can reach a screen. When in-app purchase is wired, prices come from the store, never from here.
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const ROOT = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === '__tests__' ? [] : sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

const FILES = [join(ROOT, 'App.tsx'), ...sourceFiles(join(ROOT, 'src'))];

const PURCHASE_UI: [string, RegExp][] = [
  ['a price', /[$£€]\s?\d+\.\d{2}|[$£€]\s?\d+\s*\/\s*(mo|month|yr|year|min)\b/],
  ['a test card number', /4242/],
  ['a saved card', /••••\s?\d{4}/],
  ['a wallet', /Apple Pay|Google Pay/],
];

describe('no purchase UI in the app source', () => {
  it('scans the whole app', () => {
    expect(FILES.length).toBeGreaterThan(100);
  });
  it.each(PURCHASE_UI)('has no %s', (_what, pattern) => {
    const hits = FILES.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .map((line, i) => (pattern.test(line) ? `${relative(ROOT, f)}:${i + 1}: ${line.trim()}` : null))
        .filter((x): x is string => x !== null),
    );
    expect(hits).toEqual([]);
  });
  it('would catch the old Pro page and voice-minute packs', () => {
    expect(PURCHASE_UI.some(([, p]) => p.test("const PRICE = '$9.99';"))).toBe(true);
    expect(PURCHASE_UI.some(([, p]) => p.test("{ minutes: 30, price: '$4.99' }"))).toBe(true);
    expect(PURCHASE_UI.some(([, p]) => p.test('Apple Pay (•••• 4242)'))).toBe(true);
    expect(PURCHASE_UI.some(([, p]) => p.test('`${count} posts`'))).toBe(false);
  });
});

// What Ghost says in a celebration, on the screens a creator can reach (the render tests cover what
// is on screen at first; these lines appear after a tap). No XP, no made-up person, no invented stat.
const REACHABLE_SCREENS = ['DashboardScreen', 'CreateScreen', 'ScheduleScreen', 'PostComposerScreen', 'ContentAngleScreen', 'ScriptScreen', 'CaptionScreen', 'RepurposeScreen', 'HookStudioScreen', 'AutopilotScreen'];
const CELEBRATION_LINE = /set(?:Celebration|Completion)(?:Speech|Subtitle|Title)\(([^;]*?)\);|const \[(?:celebration|completion)(?:Speech|Subtitle|Title), \w+\] = useState\(([^;]*?)\);/g;
const MADE_UP = /\bXP\b|\bAmara\b|\d+%|\bDay 1\b/;
const celebrationLines = (src: string) => [...src.matchAll(CELEBRATION_LINE)].map((m) => (m[1] ?? m[2]).trim());

describe('celebrations', () => {
  it.each(REACHABLE_SCREENS)('%s celebrates without made-up XP, names or numbers', (name) => {
    const lines = celebrationLines(readFileSync(join(ROOT, 'src', 'screens', `${name}.tsx`), 'utf8'));
    expect(lines.filter((l) => MADE_UP.test(l))).toEqual([]);
  });
  it('would catch the old lines', () => {
    const old = `const [celebrationSpeech, setCelebrationSpeech] = useState('Day 1 post scheduled! +50 XP added to your creator level.');
      setCompletionSpeech('Ghost says: Your consistency is protected Amara!');
      setCelebrationSpeech('Viewer retention probability boosted by +24%!');`;
    expect(celebrationLines(old).filter((l) => MADE_UP.test(l))).toHaveLength(3);
  });
});

describe('App.tsx', () => {
  it('starts a creator from the empty new-creator profile', () => {
    expect(readFileSync(join(ROOT, 'App.tsx'), 'utf8')).toMatch(/useState<UserProfileData>\((kept\.userProfile \?\? )?NEW_CREATOR_PROFILE\)/); // kept: the same profile carried across a light/dark redraw
  });

  const app = readFileSync(join(ROOT, 'App.tsx'), 'utf8');
  it('bundles no screen it never shows', () => {
    const imported = [...app.matchAll(/^import \{ (\w+Screen) \} from '\.\/src\/screens\/\w+';$/gm)].map((m) => m[1]);
    expect(imported.length).toBeGreaterThan(10);
    const unused = imported.filter((name) => !new RegExp(`<${name}\\b`).test(app));
    expect(unused).toEqual([]);
  });
  it('sends every navigation through the hidden-screen guard', () => {
    expect(app).toMatch(/const navigateTo = \(requested: Screen\) => \{\s*const nextScreen = resolveScreen\(requested\)/);
  });
});

// Turning payments on is one line, so everything it brings back must already be true.
describe('when payments are turned on', () => {
  const read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');
  it('the only page that sells is the real plans page', () => {
    const app = read('App.tsx');
    expect(app).toMatch(/currentScreen === 'jarvis-pro' && \(\s*<PlansScreen/);
    expect(app).not.toMatch(/JarvisProScreen/);
  });
  it('upgrade cards show only where a plan can be bought, and promise only what plans give', () => {
    for (const file of ['screens/DashboardScreen.tsx', 'components/web/AppSidebar.tsx']) {
      const src = read('src', ...file.split('/'));
      expect(src).toMatch(/UPGRADE_CARDS &&/);
      expect(src).not.toMatch(/Unlimited ideas/);
    }
  });
  it('no screen says posting or scheduling needs a paid plan: the server lets everyone do both', () => {
    const { showAutoPostUpsell, canAutoPost } = require('../config/features');
    expect(showAutoPostUpsell(false)).toBe(false);
    expect(canAutoPost(false)).toBe(true);
    expect(read('src', 'config', 'features.ts')).toMatch(/AUTO_POST_NEEDS_PLAN = false/);
  });
  it('the app never writes the plan', () => {
    const writers = FILES.filter((f) => /from\('user_plans'\)[\s\S]{0,40}\.(update|insert|upsert|delete)\(/.test(readFileSync(f, 'utf8')));
    expect(writers).toEqual([]);
  });
});
