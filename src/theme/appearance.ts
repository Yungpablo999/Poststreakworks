import { Appearance, Platform, StatusBar, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect, Svg, Text as SvgText } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type RGBA, chroma, fromHsl, out, parse, toHsl } from './colorMath';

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
 * There are two themes, Light and Dark, picked in Settings → Appearance
 * (setTheme) and kept on the device. The first time the app opens it starts
 * with the one the phone is using, then stays there until the creator changes it.
 */

export type Mode = 'light' | 'dark';

const STORAGE_KEY = 'poststreak-theme';
const listeners = new Set<(m: Mode) => void>();

/** The phone's (or browser's) own light/dark setting */
const systemMode = (): Mode => (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

export const THEMES: Mode[] = ['light', 'dark'];
export const THEME_NAMES: Record<Mode, string> = { light: 'Light', dark: 'Dark' };

const asMode = (v: unknown): Mode | null => (v === 'dark' || v === 'light' ? v : null);

/** Web: the saved theme, read straight away. Phones load theirs in loadSavedTheme. */
function readSavedOnWeb(): Mode | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    return asMode(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Keep the theme on this device */
function save(m: Mode) {
  if (Platform.OS !== 'web') {
    AsyncStorage.setItem(STORAGE_KEY, m).catch(() => {});
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, m);
  } catch {}
}

const savedOnWeb = readSavedOnWeb();
let mode: Mode = savedOnWeb ?? systemMode();
if (Platform.OS === 'web' && !savedOnWeb) save(mode);
/** Set once the creator picks, so a slow read at startup can't undo it */
let picked = false;

export const getMode = () => mode;

/** App state carried across the redraw when the mode changes (see App.tsx) */
export const kept: Record<string, any> = {};
export const isDark = () => mode === 'dark';

// Drawing the whole app again from the start, when the owner moves to another creator: every screen, open sheet
// and half-written post goes, and only what is in `kept` carries over.
let drawing = 0;
const redrawListeners = new Set<() => void>();
export const getDrawing = () => drawing;
export function redrawApp() {
  drawing++;
  redrawListeners.forEach((l) => l());
}
export function subscribeRedraw(l: () => void) {
  redrawListeners.add(l);
  return () => void redrawListeners.delete(l);
}

function setModeInternal(next: Mode) {
  if (next === mode) return;
  mode = next;
  applyWebPage();
  listeners.forEach((l) => l(next));
}

/** Phones: tell the system too, so the keyboard, alerts and pickers match the app */
function tellPhone(m: Mode) {
  if (Platform.OS !== 'web') Appearance.setColorScheme(m);
}

/** Settings → Appearance: switch now (the app redraws in place) and keep the choice on this device */
export function setTheme(next: Mode) {
  picked = true;
  save(next);
  tellPhone(next);
  setModeInternal(next);
}

/** Phones: read the saved theme once at startup. The first time, keep the one the phone is using. */
export async function loadSavedTheme(): Promise<Mode> {
  try {
    const saved = asMode(await AsyncStorage.getItem(STORAGE_KEY));
    if (!picked) {
      if (!saved) save(mode);
      tellPhone(saved ?? mode);
      setModeInternal(saved ?? mode);
    }
  } catch {}
  return mode;
}
if (Platform.OS !== 'web') void loadSavedTheme();

export function subscribeMode(l: (m: Mode) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Page background behind the app on web (overscroll, gaps) */
export function applyWebPage() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const bg = mode === 'dark' ? PAGE_DARK : '#F7F5F0';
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

/** A colour as written → the one for the current theme (light: unchanged) */
const colorFor = (prop: string, value: string) => (mode === 'dark' ? darkColor(prop, value) : value);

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
  const converted = darkStyle(style);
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
  // Icons (lucide's color prop), spinners, text inputs
  if (typeof props.color === 'string') set('color', colorFor('color', props.color));
  if (typeof props.placeholderTextColor === 'string') set('placeholderTextColor', colorFor('color', props.placeholderTextColor));
  // Status bar: screens written for light mode ask for dark text; flip it on dark
  if (type === StatusBar && props.barStyle === 'dark-content' && mode === 'dark') set('barStyle', 'light-content');
  // Gradients are almost always backgrounds
  if (type === LinearGradient && Array.isArray(props.colors) && props.colors.every((c: any) => typeof c === 'string')) {
    set('colors', props.colors.map((c: string) => colorFor('backgroundColor', c)));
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
): T {
  const light = baseCreate(lightSrc);
  const dark = baseCreate(darkSrc);
  for (const k of Object.keys(dark)) if (dark[k] && typeof dark[k] === 'object') fromSheets.add(dark[k]);
  const picked: Record<string, any> = {};
  for (const k of new Set([...Object.keys(light), ...Object.keys(dark)])) {
    Object.defineProperty(picked, k, {
      enumerable: true,
      get: () => (mode === 'dark' ? dark[k] ?? light[k] : light[k]),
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
  return pickByMode(src, darkSrc) as T;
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
      return fn.call(this, type, mode === 'dark' && typeof type !== 'string' ? darkProps(type, props) : props, ...rest);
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
  return colorFor(prop, value);
}

export const DARK = { page: PAGE_DARK, card: out({ ...CARD_DARK, a: 1 }), surface: SURFACE_DARK, ink: INK_LIGHT };
