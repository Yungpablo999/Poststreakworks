// Design mode: the preview switches (Free / Pro, New / Returning) and the
// pretend checkout, used to design every version of the app.
//
// On automatically in development (simulator, local web). For a preview web
// build, set EXPO_PUBLIC_DESIGN_MODE=1. Never set it for App Store, Play or
// live website builds: there, a person's plan comes from what they paid for.
export const DESIGN_MODE: boolean =
  __DEV__ || process.env.EXPO_PUBLIC_DESIGN_MODE === '1';

// TEMPORARY: the round look button (Light → Dark → Studio) on its own, without the
// rest of design mode, so the team can compare the three looks on the live web app.
// EXPO_PUBLIC_THEME_SWITCH=1 turns it on; remove it once a look is chosen.
export const THEME_SWITCH: boolean = DESIGN_MODE || process.env.EXPO_PUBLIC_THEME_SWITCH === '1';
