import { AppState } from 'react-native';
import { Asset } from 'expo-asset';
import { Directory, File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';
import { getStreakState, refreshStreakIfStale, subscribeToStreak } from '../api/streak';
import type { StreakSnapshot } from '../api/streakMapping';
import { activeCreator } from '../creators/activeCreator';
import { planWidget } from './moods';
import { widgetProps } from './props';
import StreakWidget from './StreakWidget';

// Keeps the iPhone widget in step with the creator's real streak. A widget can't see inside the app,
// so its pictures are copied once to a folder both can read.

/** Change this when a picture in assets/widget changes, so phones copy the new ones */
const PICTURES_VERSION = 'v1';

const PICTURES: Record<string, number> = {
  mark: require('../../assets/widget/mark.png'),
  wave: require('../../assets/widget/wave.png'),
  idea: require('../../assets/widget/idea.png'),
  determined: require('../../assets/widget/determined.png'),
  happy: require('../../assets/widget/happy.png'),
  sleepy: require('../../assets/widget/sleepy.png'),
  love: require('../../assets/widget/love.png'),
  excited: require('../../assets/widget/excited.png'),
  'day-1': require('../../assets/widget/day-1.png'),
  'day-3': require('../../assets/widget/day-3.png'),
  'day-7': require('../../assets/widget/day-7.png'),
  'day-14': require('../../assets/widget/day-14.png'),
  'day-30': require('../../assets/widget/day-30.png'),
  'day-50': require('../../assets/widget/day-50.png'),
  'day-100': require('../../assets/widget/day-100.png'),
  'day-200': require('../../assets/widget/day-200.png'),
  'day-365': require('../../assets/widget/day-365.png'),
  'next-3': require('../../assets/widget/next-3.png'),
  'next-7': require('../../assets/widget/next-7.png'),
  'next-14': require('../../assets/widget/next-14.png'),
  'next-30': require('../../assets/widget/next-30.png'),
  'next-50': require('../../assets/widget/next-50.png'),
  'next-100': require('../../assets/widget/next-100.png'),
  'next-200': require('../../assets/widget/next-200.png'),
  'next-365': require('../../assets/widget/next-365.png'),
};

let copied: Promise<Record<string, string>> | null = null;

/** Copies the pictures to the shared folder. A picture that can't be copied is left out: the words still show. */
async function sharePictures(): Promise<Record<string, string>> {
  const shared: Record<string, string> = {};
  if (!widgetsDirectory) return shared;
  const dir = new Directory(widgetsDirectory, `ghosts-${PICTURES_VERSION}`);
  dir.create({ intermediates: true, idempotent: true });
  await Promise.all(
    Object.entries(PICTURES).map(async ([name, source]) => {
      try {
        const to = new File(dir, `${name}.png`);
        if (!to.exists) {
          const asset = await Asset.fromModule(source).downloadAsync();
          if (!asset.localUri) return;
          await new File(asset.localUri).copy(to);
        }
        shared[name] = to.uri;
      } catch {}
    }),
  );
  return shared;
}

const SIGNED_OUT = { currentDays: 0, countedToday: false, totalPosts: 0, today: '1970-01-01' };

let updateId = 0;
async function update(streak: Pick<StreakSnapshot, 'currentDays' | 'countedToday' | 'today' | 'totalPosts'>) {
  const id = ++updateId;
  try {
    const pictures = await (copied ??= sharePictures());
    if (id !== updateId) return; // a newer streak is on its way
    StreakWidget.updateTimeline(
      planWidget(streak, new Date()).map(({ date, face }) => ({ date, props: widgetProps(face, (name) => pictures[name] ?? '') })),
    );
  } catch (e) {
    copied = null; // try the pictures again next time
    console.warn('[widget] not updated:', e instanceof Error ? e.message : e);
  }
}

/** Starts keeping the widget up to date. Returns a stop function. */
export function watchStreakWidget(): () => void {
  let last: StreakSnapshot | 'signed-out' | null = null;
  const check = () => {
    // The widget has no name on it, so it stays the owner's while they work on one of their creators
    if (activeCreator.peek()) return;
    const { snapshot, loading, loaded } = getStreakState();
    if (snapshot) {
      if (snapshot === last) return;
      last = snapshot;
      void update(snapshot);
    } else if (!loading && !loaded && last !== 'signed-out') {
      // Signed out: the next person to look at this phone must not see this creator's streak
      last = 'signed-out';
      void update(SIGNED_OUT);
    }
  };
  const stop = subscribeToStreak(check);
  if (getStreakState().snapshot) check();
  // Coming back to the app: a scheduled post may have gone out meanwhile
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active' && getStreakState().snapshot) void refreshStreakIfStale();
  });
  return () => {
    stop();
    app.remove();
  };
}
