import { Appearance, Platform, StatusBar, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect, Svg, Text as SvgText } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type RGBA, chroma, fromHsl, out, parse, toHsl } from './colorMath';
import { studioColor, studioPalette, studioWarmDark, studioWeight } from './studio';

/*
 * Light / dark appearance.
 *
 * The app was built light-only, with most colours written straight into each
 * screen's StyleSheet. Rather than rewrite 120+ files before the design is
 * signed off, every StyleSheet is compiled twice (as written, and a dark
 * version made by the rules below) and each style lookup returns the one for
 * the current mode. Toggling remounts the app (see ThemedRoot) so every
 * screen picks up the change.
 *
 * The dark rules follow the website's dark mode and the app's darkTheme:
 * deep purple-black page, smoky cards, light text, lighter purple for purple
 * TEXT, brand colours (purple buttons, gold, green, red) kept as they are.
 *
 * The app follows the phone's own light/dark setting unless the creator picks
 * Light or Dark in Settings → Appearance (setTheme).
 *
 * On top of light/dark there is a "look": Classic (the default, the app as
 * designed) or Studio (an opt-in calmer, monochrome look, see studio.ts).
 * The creator picks it in Settings → Appearance; on the web ?theme=studio
 * turns it on too. Classic takes exactly the same path as before Studio
 * existed: its styles are never converted.
 */

export type Mode = 'light' | 'dark';

const STORAGE_KEY = 'poststreak-theme';
const listeners = new Set<(m: Mode) => void>();

/** The phone's (or browser's) own light/dark setting */
const systemMode = (): Mode => (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

/** What the creator picked: follow the phone, or always light / always dark */
export type ThemeChoice = 'auto' | Mode;
export const THEME_CHOICES: ThemeChoice[] = ['auto', 'light', 'dark'];
export const THEME_CHOICE_NAMES: Record<ThemeChoice, string> = { auto: 'Automatic', light: 'Light', dark: 'Dark' };

const asMode = (v: unknown): Mode | null => (v === 'dark' || v === 'light' ? v : null);

/** Web: the saved choice, read straight away. Phones load theirs in loadSavedTheme. */
function readOverride(): Mode | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    return asMode(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

let override: Mode | null = readOverride();
let mode: Mode = override ?? systemMode();
/** Set once the creator picks, so a slow read at startup can't undo it */
let picked = false;

// Follow the phone when it switches between light and dark (e.g. at sunset)
Appearance.addChangeListener(({ colorScheme }) => {
  if (override) return;
  setModeInternal(colorScheme === 'dark' ? 'dark' : 'light');
});

export const getMode = () => mode;

// ─── Look: Classic (default) or Studio ──────────────────────────────────────
export type Look = 'classic' | 'studio';
export const LOOKS: Look[] = ['classic', 'studio'];
export const LOOK_NAMES: Record<Look, string> = { classic: 'Classic', studio: 'Studio' };
export const LOOK_STORAGE_KEY = 'poststreak-look';
const lookListeners = new Set<(l: Look) => void>();

const asLook = (v: unknown): Look | null => (v === 'studio' || v === 'classic' ? v : null);

/** ?theme=studio / ?theme=classic in a web address (anything else is ignored) */
export function lookFromUrl(search: string | null | undefined): Look | null {
  if (!search) return null;
  const m = search.match(/[?&]theme=([^&#]*)/i);
  return m ? asLook(decodeURIComponent(m[1]).toLowerCase()) : null;
}

/** Web: the address first (and remember it), then the saved choice. Phones load theirs in loadSavedLook. */
function readInitialLook(): Look {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'classic';
  try {
    const fromUrl = lookFromUrl(window.location?.search);
    if (fromUrl) {
      window.localStorage.setItem(LOOK_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return asLook(window.localStorage.getItem(LOOK_STORAGE_KEY)) ?? 'classic';
  } catch {
    return 'classic';
  }
}

let look: Look = readInitialLook();

export const getLook = () => look;

/** Switch the look now (the app redraws in place) and keep the choice on this device */
export function setLook(next: Look) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOOK_STORAGE_KEY, next);
    } catch {}
  }
  AsyncStorage.setItem(LOOK_STORAGE_KEY, next).catch(() => {});
  if (next !== look) lastUserChange = { from: look, to: next };
  setLookInternal(next);
}

/** The creator's last switch (for the "Studio look on · Undo" note), read once */
let lastUserChange: { from: Look; to: Look } | null = null;
export function takeLookChange() {
  const change = lastUserChange;
  lastUserChange = null;
  return change;
}

function setLookInternal(next: Look) {
  if (next === look) return;
  look = next;
  applyWebPage();
  lookListeners.forEach((l) => l(next));
}

export function subscribeLook(l: (look: Look) => void) {
  lookListeners.add(l);
  return () => {
    lookListeners.delete(l);
  };
}

/** Phones: read the saved look once at startup (Classic until then, and if nothing is saved) */
export async function loadSavedLook(): Promise<Look> {
  try {
    const saved = asLook(await AsyncStorage.getItem(LOOK_STORAGE_KEY));
    if (saved) setLookInternal(saved);
  } catch {}
  return look;
}
if (Platform.OS !== 'web') void loadSavedLook();

/** Which set of styles is showing: Classic light/dark, or Studio light/dark */
type Variant = 'light' | 'dark' | 'studio' | 'studioDark';
const variant = (): Variant => (look === 'studio' ? (mode === 'dark' ? 'studioDark' : 'studio') : mode);

/** App state carried across the redraw when the mode changes (see App.tsx) */
export const kept: Record<string, any> = {};
export const isDark = () => mode === 'dark';

function setModeInternal(next: Mode) {
  if (next === mode) return;
  mode = next;
  applyWebPage();
  listeners.forEach((l) => l(next));
}

/** The three looks the round button steps through, in order */
export type Appearance3 = 'light' | 'dark' | 'studio';
export const currentAppearance = (l: Look = look, m: Mode = mode): Appearance3 =>
  l === 'studio' ? 'studio' : m;
export const nextAppearance = (a: Appearance3): Appearance3 =>
  a === 'light' ? 'dark' : a === 'dark' ? 'studio' : 'light';

/** The round look button: Light (Classic) → Dark (Classic) → Studio (light) → Light */
export function cycleAppearance(): Appearance3 {
  const next = nextAppearance(currentAppearance());
  if (next === 'studio') {
    setMode('light');
    setLook('studio');
  } else {
    if (look !== 'classic') setLook('classic');
    setMode(next);
  }
  return next;
}

export const getThemeChoice = (): ThemeChoice => override ?? 'auto';

/** Phones: tell the system too, so the keyboard, alerts and pickers match the app */
function tellPhone(choice: ThemeChoice) {
  if (Platform.OS === 'web') return;
  Appearance.setColorScheme(choice === 'auto' ? 'unspecified' : choice);
}

/** Settings → Appearance: switch now (the app redraws in place) and keep the choice on this device */
export function setTheme(choice: ThemeChoice) {
  picked = true;
  override = choice === 'auto' ? null : choice;
  if (Platform.OS === 'web') {
    try {
      if (override) window.localStorage.setItem(STORAGE_KEY, override);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {}
  } else {
    (override ? AsyncStorage.setItem(STORAGE_KEY, override) : AsyncStorage.removeItem(STORAGE_KEY)).catch(() => {});
  }
  tellPhone(choice);
  setModeInternal(override ?? systemMode());
}

/** Phones: read the saved choice once at startup (the phone's own setting until then) */
export async function loadSavedTheme(): Promise<ThemeChoice> {
  try {
    const saved = asMode(await AsyncStorage.getItem(STORAGE_KEY));
    if (saved && !picked) {
      override = saved;
      tellPhone(saved);
      setModeInternal(saved);
    }
  } catch {}
  return getThemeChoice();
}
if (Platform.OS !== 'web') void loadSavedTheme();

/** Pin light or dark (the round look button) */
export const setMode = (next: Mode) => setTheme(next);

export function subscribeMode(l: (m: Mode) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Page background behind the app on web (overscroll, gaps) */
export function applyWebPage() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const bg =
    look === 'studio'
      ? mode === 'dark' ? studioPalette.dark.page : studioPalette.light.page
      : mode === 'dark' ? PAGE_DARK : '#F7F5F0';
  document.documentElement.style.backgroundColor = bg;
  document.body.style.backgroundColor = bg;
  document.documentElement.style.colorScheme = mode;
}

// ─── Colour maths (colorMath.ts) ─────────────────────────────────────────────

// The dark palette (matches the website's dark mode)
const PAGE_DARK = '#0C0A12';
const CARD_DARK = { r: 26, g: 22, b: 38 };   // #1A1626, cards
const SURFACE_DARK = '#13101C';              // tinted fills inside cards
const INK_LIGHT = '#F5F3FA';

/** PostStreak's Pro gold family (warm yellow hues with real colour) */
const isGold = (h: number, s: number) => h >= 34 && h <= 52 && s >= 0.45;

/** A light surface colour → its dark version (keeps the hue of tinted fills) */
function darkSurface(c: RGBA): string {
  const { h, s, l } = toHsl(c);
  const neutral = chroma(c) < 18; // warm creams and sand count as neutral
  // Glass: see-through white → see-through dark card
  if (c.a < 1 && l > 0.9) return out({ ...CARD_DARK, a: Math.min(0.92, c.a + 0.05) });
  // Ink-tinted overlays on light (hairlines, subtle fills) → white tints
  if (c.a < 0.4 && l < 0.2) return out({ r: 255, g: 255, b: 255, a: Math.min(0.14, c.a * 1.2) });
  if (l >= 0.995 && c.a >= 1) return out({ ...CARD_DARK, a: 1 });          // white cards
  if (neutral && l > 0.9) {
    if (c.a < 1) return out({ ...CARD_DARK, a: c.a });
    return l > 0.955 ? PAGE_DARK : SURFACE_DARK; // the cream page, then grey fills
  }
  // Gold cream (Pro badges, Pro cards) → deep warm gold, not muddy brown
  if (l > 0.82 && isGold(h, s)) return fromHsl(42, 0.62, 0.15, c.a);
  if (l > 0.82) {
    // Pastel tints (lavender, mint) → deep tints of the same hue
    return fromHsl(h, Math.min(s, 0.5) * 0.9, 0.15 + (1 - l) * 0.3, c.a);
  }
  return out(c);
}

/** A dark or saturated text colour → readable on dark */
function darkText(c: RGBA): string {
  const { h, s, l } = toHsl(c);
  if (l > 0.8) return out(c);                         // already light (white on purple etc.)
  if (s < 0.3) return fromHsl(h, Math.min(s, 0.18), 0.97 - l * 0.62, c.a); // ink & greys
  // Gold text → warm bright gold on dark (rich, not lemon-pale)
  if (isGold(h, s)) return fromHsl(43, Math.min(Math.max(s, 0.75), 0.86), 0.72, c.a);
  return fromHsl(h, Math.min(s, 0.9), Math.max(l, 0.74), c.a);              // purple, green text
}

/** Borders: light hairlines → faint white; pastel edges → deep tint */
function darkBorder(c: RGBA): string {
  const { h, s, l } = toHsl(c);
  if (l > 0.85 && chroma(c) < 20) return out({ r: 255, g: 255, b: 255, a: c.a < 1 ? Math.min(0.12, c.a * 0.15) : 0.09 });
  if (c.a < 0.4 && l < 0.2) return out({ r: 255, g: 255, b: 255, a: Math.min(0.14, c.a * 1.4) });
  if (l > 0.75 && isGold(h, s)) return fromHsl(42, 0.62, 0.3, c.a);      // gold edges stay gold
  if (l > 0.75) return fromHsl(h, Math.min(s, 0.6) * 0.6, 0.26, c.a);
  return out(c);
}

const cache = new Map<string, string>();
// Colours that are already dark-mode results: never convert them twice
const produced = new Set<string>();
const groupOf = (prop: string) =>
  prop === 'backgroundColor' ? 'bg' : prop.startsWith('border') || prop === 'outlineColor' ? 'line' : 'text';

export function darkColor(prop: string, value: string): string {
  const group = groupOf(prop);
  if (produced.has(group + '|' + value)) return value;
  const key = prop + '|' + value;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = parse(value);
  let result = value;
  if (c) {
    if (prop === 'color' || prop === 'textDecorationColor' || prop === 'tintColor' || prop === 'placeholderTextColor') result = darkText(c);
    else if (prop.startsWith('border') || prop === 'outlineColor') result = darkBorder(c);
    else if (prop === 'backgroundColor') result = darkSurface(c);
  }
  cache.set(key, result);
  // Remember real conversions only (not just a re-spelling like #FFF → #FFFFFF)
  if (c && result !== out(c)) produced.add(group + '|' + result);
  return result;
}

const COLOR_PROPS = /^(color|backgroundColor|border(Top|Bottom|Left|Right|Start|End)?Color|outlineColor|textDecorationColor|tintColor)$/;

function darkStyle(style: any): any {
  if (!style || typeof style !== 'object') return style;
  if (Array.isArray(style)) return style.map(darkStyle);
  const outStyle: any = {};
  for (const k of Object.keys(style)) {
    const v = style[k];
    if (typeof v === 'string' && COLOR_PROPS.test(k)) outStyle[k] = darkColor(k, v);
    else if (k === 'shadowColor' && typeof v === 'string') outStyle[k] = v; // shadows read fine on dark
    else outStyle[k] = v;
  }
  return outStyle;
}

/** A Classic colour → the one for the current variant (Classic light: unchanged) */
function colorFor(v: Variant, prop: string, value: string): string {
  if (v === 'light') return value;
  if (v === 'dark') return darkColor(prop, value);
  if (v === 'studio') return studioColor(prop, value);
  return studioWarmDark(prop, darkColor(prop, value));
}

/** A Classic style → its Studio version: Studio colours, lighter headings, softer shadows */
function studioStyle(style: any, v: 'studio' | 'studioDark', alreadyDark = false): any {
  if (!style || typeof style !== 'object') return style;
  if (Array.isArray(style)) return style.map((x) => studioStyle(x, v, alreadyDark));
  const outStyle: any = {};
  for (const k of Object.keys(style)) {
    const val = style[k];
    if (typeof val === 'string' && (COLOR_PROPS.test(k) || k === 'shadowColor')) {
      outStyle[k] = alreadyDark ? studioWarmDark(k, val) : k === 'shadowColor' && v === 'studioDark' ? val : colorFor(v, k, val);
    } else if (k === 'fontWeight') outStyle[k] = studioWeight(val);
    else if (k === 'fontFamily' && val === 'PlusJakartaSans_800ExtraBold') outStyle[k] = 'PlusJakartaSans_700Bold';
    else if (k === 'shadowOpacity' && typeof val === 'number') outStyle[k] = Math.round(val * 0.5 * 1000) / 1000;
    else outStyle[k] = val;
  }
  return outStyle;
}

/** Any style for the current variant (inline styles, StyleSheet sources) */
function variantStyle(style: any, v: Variant): any {
  if (v === 'light') return style;
  if (v === 'dark') return darkStyle(style);
  return studioStyle(style, v);
}

// ─── StyleSheet: compile both versions, hand out the one for the mode ────────
// Dark StyleSheet styles are already converted; inline styles are not
const fromSheets = new WeakSet<object>();

/** Inline style (object or array): convert anything not from a StyleSheet */
/** Opt a style out of the dark conversion (its colours are already picked per mode) */
export function asIs<T extends object>(style: T): T {
  fromSheets.add(style);
  return style;
}

function darkInline(style: any): any {
  if (!style || typeof style !== 'object') return style;
  if (fromSheets.has(style)) return style;
  if (Array.isArray(style)) {
    let changed = false;
    const next = style.map((x) => {
      const y = darkInline(x);
      if (y !== x) changed = true;
      return y;
    });
    if (!changed) return style;
    fromSheets.add(next);
    return next;
  }
  const converted = variantStyle(style, variant());
  fromSheets.add(converted);
  return converted;
}

/** Props on any element that carry colours outside StyleSheets */
function darkProps(type: any, props: any): any {
  if (!props) return props;
  let next: any = null;
  const set = (k: string, v: any) => {
    if (v === props[k]) return;
    if (!next) next = { ...props };
    next[k] = v;
  };
  const v = variant();
  // Icons (lucide's color prop), spinners, text inputs
  if (typeof props.color === 'string') set('color', colorFor(v, 'color', props.color));
  if (typeof props.placeholderTextColor === 'string') set('placeholderTextColor', colorFor(v, 'color', props.placeholderTextColor));
  // Status bar: screens written for light mode ask for dark text; flip it on dark
  if (type === StatusBar && props.barStyle === 'dark-content' && mode === 'dark') set('barStyle', 'light-content');
  // Gradients are almost always backgrounds
  if (type === LinearGradient && Array.isArray(props.colors) && props.colors.every((c: any) => typeof c === 'string')) {
    set('colors', props.colors.map((c: string) => colorFor(v, 'backgroundColor', c)));
  }
  // Hand-drawn icons: dark ink strokes and fills turn light (brand colours stay)
  if (SHAPES.has(type) && mode === 'dark') {
    if (typeof props.stroke === 'string') set('stroke', inkToLight(props.stroke));
    if (typeof props.fill === 'string') set('fill', inkToLight(props.fill));
  }
  if (props.style) set('style', darkInline(props.style));
  if (props.contentContainerStyle) set('contentContainerStyle', darkInline(props.contentContainerStyle));
  return next ?? props;
}

const SHAPES = new Set<any>([Svg, G, Path, Circle, Rect, Line, Polyline, Polygon, Ellipse, SvgText]);

/** Only neutral dark colours (ink, greys); anything colourful or light is kept */
function inkToLight(value: string): string {
  const c = parse(value);
  if (!c || chroma(c) >= 24 || toHsl(c).l >= 0.5) return value;
  return darkColor('color', value);
}

let installed = false;
let baseCreate: (s: any) => any = (s) => s;

/** Compile a light and a dark sheet, and hand out the one for the current mode */
function pickByMode<T extends Record<string, any>>(
  lightSrc: T,
  darkSrc: Record<string, any>,
  darkOverrides: Record<string, any> = {},
): T {
  const light = baseCreate(lightSrc);
  const dark = baseCreate(darkSrc);
  for (const k of Object.keys(dark)) if (dark[k] && typeof dark[k] === 'object') fromSheets.add(dark[k]);
  // Studio sheets are only built if someone turns Studio on
  let studio: Record<string, any> | null = null;
  let studioDark: Record<string, any> | null = null;
  const sheet = (src: Record<string, any>) => {
    const built = baseCreate(src);
    for (const k of Object.keys(built)) if (built[k] && typeof built[k] === 'object') fromSheets.add(built[k]);
    return built;
  };
  const getStudio = () =>
    (studio ??= sheet(Object.fromEntries(Object.keys(lightSrc).map((k) => [k, studioStyle((lightSrc as any)[k], 'studio')]))));
  const getStudioDark = () =>
    (studioDark ??= sheet(
      Object.fromEntries(
        Object.keys(lightSrc).map((k) => [
          k,
          { ...studioStyle((lightSrc as any)[k], 'studioDark'), ...studioStyle(darkOverrides[k] ?? {}, 'studioDark', true) },
        ]),
      ),
    ));
  const picked: Record<string, any> = {};
  for (const k of new Set([...Object.keys(light), ...Object.keys(dark)])) {
    Object.defineProperty(picked, k, {
      enumerable: true,
      get: () =>
        look === 'studio'
          ? (mode === 'dark' ? getStudioDark()[k] : getStudio()[k]) ?? light[k]
          : mode === 'dark' ? dark[k] ?? light[k] : light[k],
    });
  }
  return picked as T;
}

/**
 * Like StyleSheet.create, with hand-picked dark styles where the automatic
 * ones aren't right. Each dark entry is merged over the automatic version.
 *   createThemed({ btn: { backgroundColor: '#111' } }, { btn: { backgroundColor: '#FFF' } })
 */
export function createThemed<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  light: T & StyleSheet.NamedStyles<any>,
  darkOverrides: { [K in keyof T]?: Record<string, any> },
): T {
  const darkSrc: Record<string, any> = {};
  const src = light as Record<string, any>;
  const over = darkOverrides as Record<string, any>;
  for (const k of Object.keys(src)) darkSrc[k] = { ...darkStyle(src[k]), ...(over[k] ?? {}) };
  return pickByMode(src, darkSrc, over) as T;
}

export function installAppearance() {
  if (installed) return;
  installed = true;
  applyWebPage();

  baseCreate = StyleSheet.create.bind(StyleSheet);
  (StyleSheet as any).create = (styles: Record<string, any>) => {
    const darkSrc: Record<string, any> = {};
    for (const k of Object.keys(styles)) darkSrc[k] = darkStyle(styles[k]);
    return pickByMode(styles, darkSrc);
  };

  // Every element goes through these; in light mode they pass straight through.
  // Only components are converted: the DOM/native elements they render
  // underneath (string types) already receive converted values.
  // An element marked data-keep-colors has colours picked per mode by hand.
  const wrap = (fn: any) =>
    function (this: any, type: any, props: any, ...rest: any[]) {
      if (props && props['data-keep-colors'] !== undefined) {
        const { ['data-keep-colors']: _keep, ...clean } = props;
        return fn.call(this, type, clean, ...rest);
      }
      return fn.call(this, type, (mode === 'dark' || look === 'studio') && typeof type !== 'string' ? darkProps(type, props) : props, ...rest);
    };
  /* eslint-disable @typescript-eslint/no-var-requires */
  for (const id of ['react/jsx-runtime', 'react/jsx-dev-runtime']) {
    try {
      const rt = id === 'react/jsx-runtime' ? require('react/jsx-runtime') : require('react/jsx-dev-runtime');
      for (const k of ['jsx', 'jsxs', 'jsxDEV']) if (typeof rt[k] === 'function') rt[k] = wrap(rt[k]);
    } catch {}
  }
  const React = require('react');
  React.createElement = wrap(React.createElement);
}

/** For colours used outside StyleSheets (icon colours, gradients, inline styles) */
export function themed<T extends string>(light: T, dark: string): string {
  return mode === 'dark' ? dark : light;
}

/** Same rules as the StyleSheets, for one-off colours: tc('color', '#171420') */
export function tc(prop: 'color' | 'backgroundColor' | 'borderColor', value: string): string {
  return colorFor(variant(), prop, value);
}

export const DARK = { page: PAGE_DARK, card: out({ ...CARD_DARK, a: 1 }), surface: SURFACE_DARK, ink: INK_LIGHT };
