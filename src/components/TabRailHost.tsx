import { createContext } from 'react';
import type { FloatingTabBarProps } from './FloatingTabBar';

/**
 * On big screens the tab bar sits in the left margin, outside the page column.
 * Taps only reach things inside their parent's area, so the page hands its tab
 * bar details up to the app, which draws the side bar at screen level.
 */
export type TabRailHost = {
  show: (owner: object, props: FloatingTabBarProps | null) => void;
};

export const TabRailHostContext = createContext<TabRailHost | null>(null);

/** True for the copy of the earlier page drawn underneath a swipe */
export const UnderlayContext = createContext(false);
