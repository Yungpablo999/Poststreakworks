// Design mode: the preview switches (Free / Pro, New / Returning) and the
// pretend checkout, used to design every version of the app.
//
// On automatically in development (simulator, local web). For a preview web
// build, set EXPO_PUBLIC_DESIGN_MODE=1. Never set it for App Store, Play or
// live website builds: there, a person's plan comes from what they paid for.
export const DESIGN_MODE: boolean =
  __DEV__ || process.env.EXPO_PUBLIC_DESIGN_MODE === '1';

// The round Light / Dark button, on its own without the rest of design mode.
// The web app is built with EXPO_PUBLIC_THEME_SWITCH=1; phones use Settings → Appearance.
export const THEME_SWITCH: boolean = DESIGN_MODE || process.env.EXPO_PUBLIC_THEME_SWITCH === '1';
