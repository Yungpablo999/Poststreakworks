// Renders a screen or component the way a signed-in free creator first sees it and returns its
// visible text, so tests can say what must never be on screen. The test file itself mocks
// react-native-reanimated, react-native-worklets and expo-font (see storeReview.test.ts).
import React from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

// The app reads these at runtime; nothing here talks to a real server.
process.env.EXPO_PUBLIC_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://api.test';
process.env.EXPO_PUBLIC_SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'http://supabase.test';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'test-anon-key';

/** A brand-new free creator, as App.tsx builds them after sign-in */
export const FREE_CREATOR = {
  name: 'Sam Rivers',
  handle: 'samrivers',
  tier: 'free' as const,
  userPersona: 'new' as const,
  streakCount: 1,
  level: 1,
  xp: 0,
  postsCount: 0,
  connectedPlatforms: [] as string[],
  niches: ['Lifestyle'],
};

type Node = ReturnType<ReactTestRenderer['toJSON']>;

const textOf = (node: Node | string | null | undefined): string => {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  return (node.children ?? []).map((c) => textOf(c as Node | string)).join(' ');
};

/**
 * Mounts `element` (inside a safe-area provider) and runs its first effects, returns the renderer.
 * No timers are run inside act: the looping animations would keep it busy for ever.
 */
export async function mount(element: React.ReactElement, width = 390): Promise<ReactTestRenderer> {
  const { SafeAreaProvider } = require('react-native-safe-area-context');
  const metrics = { frame: { x: 0, y: 0, width, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
  let r: ReactTestRenderer | undefined;
  await act(async () => {
    r = TestRenderer.create(React.createElement(SafeAreaProvider, { initialMetrics: metrics }, element));
  });
  return r!;
}

/** All visible text, whitespace collapsed */
export function visibleText(r: ReactTestRenderer): string {
  return textOf(r.toJSON()).replace(/\s+/g, ' ').trim();
}

export async function renderText(element: React.ReactElement, width?: number): Promise<string> {
  const r = await mount(element, width);
  const text = visibleText(r);
  act(() => r.unmount());
  return text;
}
