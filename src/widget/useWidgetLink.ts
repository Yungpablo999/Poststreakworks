import { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { widgetLink } from './props';

/** A tap that opened the app waits this long for it to be ready (signed in, past the opening) */
const WAIT_MS = 15_000;

// The link that started the app stays readable for as long as the app runs, and the app is redrawn when
// the theme changes: open it once only.
let startLinkRead = false;

/** Opens what a tap on the iPhone widget asks for, once the app is ready to show it */
export function useWidgetLink(ready: boolean, open: (place: 'create' | 'home') => void) {
  const [tap, setTap] = useState<{ place: 'create' | 'home'; at: number } | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const take = (url: string | null) => {
      const place = widgetLink(url);
      if (place) setTap({ place, at: Date.now() });
    };
    if (!startLinkRead) {
      startLinkRead = true;
      Linking.getInitialURL().then(take).catch(() => undefined);
    }
    const sub = Linking.addEventListener('url', ({ url }) => take(url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!tap || !ready) return;
    setTap(null);
    if (Date.now() - tap.at < WAIT_MS) openRef.current(tap.place);
  }, [tap, ready]);
}
