import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getMode, subscribeMode } from './appearance';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { DESIGN_MODE } from '../config/designMode';

/**
 * The app, following the phone's light/dark setting. Changing the mode redraws
 * the whole app (App keeps the current screen, see `kept`), so every screen
 * picks up its light or dark styles. The light/dark switch is a design tool:
 * it only shows in design mode.
 */
export function ThemedRoot({ App }: { App: React.ComponentType }) {
  const [mode, setModeState] = useState(getMode());
  useEffect(() => subscribeMode(setModeState), []);
  return (
    <View style={{ flex: 1 }}>
      <App key={mode} />
      {DESIGN_MODE ? <ThemeSwitch key={`switch-${mode}`} /> : null}
    </View>
  );
}
