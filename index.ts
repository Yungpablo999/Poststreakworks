import { registerRootComponent } from 'expo';
// Must come before App: every StyleSheet is built in light and dark versions
import './src/theme/installAppearance';
import React from 'react';

import App from './App';
import { ThemedRoot } from './src/theme/ThemedRoot';
import { redirectToWaitlistIfLocked } from './src/config/prelaunch';
import { initSentry, Sentry } from './src/config/sentry';
import { AIConsentHost } from './src/components/consent/AIConsentHost';

// Error and crash alerts (off when no Sentry address is set)
initSentry();
// The AI consent sheet sits next to the app so any screen can ask for it
const Root = Sentry.wrap(() =>
  React.createElement(React.Fragment, null, React.createElement(ThemedRoot, { App }), React.createElement(AIConsentHost)),
);

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
// Before launch, visitors to the live web app go to the waitlist instead
if (!redirectToWaitlistIfLocked()) registerRootComponent(Root);
