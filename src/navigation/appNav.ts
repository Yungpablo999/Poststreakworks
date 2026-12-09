// The app's production navigation in one place: the phone tab bar, the side menu, and where a
// request to open a screen actually lands. Screens hidden by src/config/features.ts (sample data,
// the Pro page) never appear here, and opening one by name (a notification, Ghost's tour, Jarvis,
// an old link) lands on Home instead, so no route dangles.
import { isHiddenScreen } from '../config/features';

export type TabType = 'home' | 'create' | 'schedule' | 'quests' | 'growth';

/** Phone tab bar, in order. `screen` is the App.tsx screen the tab opens. */
export const TAB_ITEMS: readonly { id: TabType; label: string; screen: string }[] = [
  { id: 'home', label: 'Home', screen: 'dashboard' },
  { id: 'create', label: 'Create', screen: 'create' },
  { id: 'schedule', label: 'Schedule', screen: 'schedule' },
  { id: 'quests', label: 'Quests', screen: 'quests' },
  { id: 'growth', label: 'Growth', screen: 'growth' },
];

/** The tabs the creator sees */
export const visibleTabs = () => TAB_ITEMS.filter((t) => !isHiddenScreen(t.screen));

export type SidebarId = 'home' | 'create' | 'quests' | 'growth' | 'schedule' | 'repurpose' | 'hook-studio' | 'voice-studio';

/** The App.tsx screen each side-menu item opens */
export const SIDEBAR_SCREEN: Record<SidebarId, string> = {
  home: 'dashboard',
  create: 'create',
  quests: 'quests',
  growth: 'growth',
  schedule: 'schedule',
  repurpose: 'repurpose',
  'hook-studio': 'hook-studio',
  'voice-studio': 'voice-studio',
};

export const SIDEBAR_MAIN_IDS: readonly SidebarId[] = ['home', 'create', 'quests', 'growth'];
export const SIDEBAR_STUDIO_IDS: readonly SidebarId[] = ['schedule', 'repurpose', 'hook-studio', 'voice-studio'];

/** The side-menu items the creator sees, in order */
export const visibleSidebar = (ids: readonly SidebarId[]): SidebarId[] => ids.filter((id) => !isHiddenScreen(SIDEBAR_SCREEN[id]));

/** Where a request to open `screen` lands: a hidden screen sends the creator Home */
export function resolveScreen<S extends string>(screen: S): S | 'dashboard' {
  return isHiddenScreen(screen) ? 'dashboard' : screen;
}

/** The screen a notification target or one of Ghost's places opens ('accounts' is the profile sheet) */
export const placeScreen = (place: string): string => (place === 'challenge' ? 'challenge-detail' : place === 'home' ? 'dashboard' : place);

/** Whether a notification target or Ghost place leads to a hidden screen */
export const isHiddenPlace = (place: string): boolean => isHiddenScreen(placeScreen(place));
