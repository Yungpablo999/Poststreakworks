import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { getDrawing, getMode, subscribeMode, subscribeRedraw } from './appearance';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { THEME_SWITCH } from '../config/designMode';

/**
 * The app in the creator's theme, Light or Dark. Changing it redraws the whole
 * app (App keeps the current screen, see `kept`), so every screen picks up its
 * styles. The round Light / Dark button shows with EXPO_PUBLIC_THEME_SWITCH=1
 * (the web app) and in design mode; the setting is always in Settings → Appearance.
 * Moving to another creator (src/creators/switchCreator.ts) redraws it too.
 */
export function ThemedRoot({ App }: { App: React.ComponentType }) {
  const [mode, setModeState] = useState(getMode());
  useEffect(() => subscribeMode(setModeState), []);
  const drawing = useSyncExternalStore(subscribeRedraw, getDrawing, getDrawing);
  return (
    <View style={{ flex: 1 }}>
      <App key={`${mode}-${drawing}`} />
      {THEME_SWITCH ? <ThemeSwitch key={`switch-${mode}`} /> : null}
    </View>
  );
}
