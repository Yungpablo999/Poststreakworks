import { type RGBA, chroma, fromHsl, out, parse, toHsl } from './colorMath';

/*
 * The "Studio" look: an opt-in second theme (Settings → Appearance, or
 * ?theme=studio on the web). Classic stays the default and is never changed
 * by anything in this file.
 *
 * Style: calm and monochrome. A warm off-white page, plain white cards with
 * a faint hairline and almost no shadow, near-black ink, warm greys, and
 * near-black pill buttons instead of the purple. Gold (Pro), green and red
 * keep their meaning. On dark phones: warm charcoal surfaces and one coral
 * accent for the main buttons.
 *
 * Like dark mode (appearance.ts), it works by converting the colours the
 * screens already use, so no screen needs editing and Classic is untouched.
 */

export const studioPalette = {
  light: {
    page: '#FAF8F5', // warm off-white page
    card: '#FFFFFF',
    surface: '#F3EFEC', // tinted fills inside cards (was cream / lavender)
    hairline: '#EAE6E3',
    ink: '#0F0E0D', // headings and body
    action: '#1D1D1C', // primary pill buttons, selected states
    text2: '#554F4C', // warm grey
    text3: '#7A6F6B',
    track: '#DCD2CE', // switch tracks, progress tracks
  },
  dark: {
    page: '#1D1D1C',
    card: '#242321',
    surface: '#2B2A29',
    ink: '#F6F0EC',
    accent: '#F56138', // coral: the main buttons on dark
  },
} as const;

const L = studioPalette.light;

/** PostStreak's brand purple family (buttons, links, selected states, lavender tints) */
const isPurple = (c: RGBA) => {
  const { h, s } = toHsl(c);
  return h >= 235 && h <= 300 && s >= 0.3 && chroma(c) >= 10;
};

const rgba = (hex: string, a: number) => {
  const c = parse(hex)!;
  return out({ ...c, a: Math.round(a * 1000) / 1000 });
};

/** Known Classic surface tokens and their Studio versions */
const SURFACES: Record<string, string> = {
  '#F7F5F0': L.page, // ds.bg, colors.background
  '#FAF9F6': '#FBFAF9',
  '#F0ECE1': L.surface,
  '#EFEBE3': L.surface, // ds.cream
  '#F0EBE1': L.surface, // ds.sand
  '#DDD8CE': L.track, // switch track
};

const BORDERS: Record<string, string> = {
  '#ECE8E0': L.hairline,
  '#E7E2D8': L.hairline, // ds.line
};

function studioBg(c: RGBA, hex: string): string {
  const { l } = toHsl(c);
  if (c.a >= 1 && SURFACES[hex]) return SURFACES[hex];
  // Frosted glass cards → plain white cards (Studio has no glows to frost)
  if (l > 0.97 && chroma(c) < 12 && c.a >= 0.5) return L.card;
  if (isPurple(c)) {
    if (l >= 0.8) return rgba(L.surface, c.a); // lavender tints → warm grey
    if (c.a < 0.5) return out({ r: 73, g: 21, b: 0, a: Math.min(0.08, c.a * 0.8) }); // faint purple wash → faint warm wash
    return rgba(L.action, c.a); // purple fills → near-black
  }
  return out(c);
}

function studioText(c: RGBA): string {
  const { s, l } = toHsl(c);
  if (isPurple(c)) return l >= 0.8 ? out(c) : rgba(L.ink, c.a); // purple text → ink (pale lavender on dark stays)
  if (s < 0.35 && chroma(c) < 60) {
    if (l < 0.2) return rgba(L.ink, c.a);
    if (l < 0.8) return fromHsl(20, 0.07, l, c.a); // cool greys → warm greys
  }
  return out(c);
}

function studioBorder(c: RGBA, hex: string): string {
  const { l } = toHsl(c);
  if (c.a >= 1 && BORDERS[hex]) return BORDERS[hex];
  if (isPurple(c)) {
    if (l >= 0.75) return rgba(L.hairline, c.a); // lavender edges → hairline
    return rgba(L.action, c.a); // selected purple edges → near-black
  }
  if (c.a < 0.4 && l < 0.2 && chroma(c) < 40) return out({ r: 15, g: 14, b: 13, a: c.a }); // ink hairlines, warmer
  return out(c);
}

type Group = 'bg' | 'text' | 'line';
const groupOf = (prop: string): Group | null => {
  if (prop === 'backgroundColor') return 'bg';
  if (prop.startsWith('border') || prop === 'outlineColor') return 'line';
  if (prop === 'color' || prop === 'textDecorationColor' || prop === 'tintColor' || prop === 'placeholderTextColor' || prop === 'shadowColor') return 'text';
  return null;
};

const cache = new Map<string, string>();

/** One Classic (light) colour → its Studio (light) version */
export function studioColor(prop: string, value: string): string {
  const key = prop + '|' + value;
  const hit = cache.get(key);
  if (hit) return hit;
  const group = groupOf(prop);
  const c = parse(value);
  let result = value;
  if (c && group) {
    const hex = out({ ...c, a: 1 });
    if (prop === 'shadowColor') result = isPurple(c) ? L.ink : value;
    else if (group === 'bg') result = studioBg(c, hex);
    else if (group === 'line') result = studioBorder(c, hex);
    else result = studioText(c);
  }
  cache.set(key, result);
  return result;
}

const warmCache = new Map<string, string>();

/**
 * One Classic dark-mode colour (already converted by appearance.ts) → its
 * Studio dark version: the purple-black surfaces become warm charcoal, purple
 * buttons become coral, lavender text becomes warm white.
 */
export function studioWarmDark(prop: string, value: string): string {
  const key = prop + '|' + value;
  const hit = warmCache.get(key);
  if (hit) return hit;
  const group = groupOf(prop);
  const c = parse(value);
  let result = value;
  if (c && group && prop !== 'shadowColor') {
    const { h, s, l } = toHsl(c);
    const purpleHue = h >= 230 && h <= 300;
    if (group === 'bg') {
      if (isPurple(c) && l >= 0.3 && l <= 0.75 && c.a >= 0.5) result = rgba(studioPalette.dark.accent, c.a);
      else if (purpleHue && l < 0.32) result = fromHsl(30, 0.03, 0.07 + l * 0.6, c.a); // purple-black → charcoal
      else if (isPurple(c) && c.a < 0.5) result = out({ r: 255, g: 233, b: 213, a: Math.min(0.1, c.a) });
    } else if (group === 'text') {
      if (isPurple(c)) result = rgba(studioPalette.dark.ink, c.a);
      else if (s < 0.3 && l >= 0.4) result = fromHsl(25, Math.min(s, 0.12), l, c.a); // greys, warmer
    } else if (group === 'line') {
      if (purpleHue && l < 0.4) result = out({ r: 255, g: 233, b: 213, a: c.a < 1 ? Math.min(0.14, c.a) : 0.1 });
      else if (isPurple(c) && c.a >= 0.5) result = rgba(studioPalette.dark.accent, c.a);
    }
  }
  warmCache.set(key, result);
  return result;
}

/** Studio's type is a touch lighter: extra-bold headings drop to bold */
export function studioWeight(weight: unknown): unknown {
  if (weight === '800' || weight === 800 || weight === '900' || weight === 900) return '700';
  return weight;
}
