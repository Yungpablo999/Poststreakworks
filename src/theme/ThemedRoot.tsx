import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getMode, subscribeMode } from './appearance';
import { ThemeSwitch } from '../components/ThemeSwitch';

/**
 * The app plus the temporary light/dark switch. Changing the mode redraws the
 * whole app (App keeps the current screen, see `kept`), so every screen picks
 * up its light or dark styles.
 */
export function ThemedRoot({ App }: { App: React.ComponentType }) {
  const [mode, setModeState] = useState(getMode());
  useEffect(() => subscribeMode(setModeState), []);
  return (
    <View style={{ flex: 1 }}>
      <App key={mode} />
      <ThemeSwitch key={`switch-${mode}`} />
    </View>
  );
}
