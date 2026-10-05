import { registerRootComponent } from 'expo';

import App from './App';
import { redirectToWaitlistIfLocked } from './src/config/prelaunch';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
// Before launch, visitors to the live web app go to the waitlist instead
if (!redirectToWaitlistIfLocked()) registerRootComponent(App);
