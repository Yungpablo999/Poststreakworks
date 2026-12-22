import type { WidgetFace } from './moods';
import type { StreakWidgetProps } from './StreakWidget';

/** A tap opens the app: straight to a new post, or Home when today's is done */
export const WIDGET_CREATE_URL = 'poststreak://widget/create';
export const WIDGET_HOME_URL = 'poststreak://widget/home';

/** Which place a widget tap asks for, or null when the link isn't from the widget */
export function widgetLink(url: string | null | undefined): 'create' | 'home' | null {
  const m = url?.match(/^poststreak:\/\/widget\/(create|home)\/?$/);
  return m ? (m[1] as 'create' | 'home') : null;
}

/** The face as the widget wants it. `picture` gives a picture's shared file, or '' if it isn't there. */
export function widgetProps(face: WidgetFace, picture: (name: string) => string): StreakWidgetProps {
  const done = face.days.length > 0 && face.days[face.days.length - 1].state === 'done';
  const next = face.next ? ` ${face.next.inDays} more ${face.next.inDays === 1 ? 'day' : 'days'} to a new ghost.` : '';
  const streak = face.showMark ? `${face.title} posting streak. ${done ? 'Posted today.' : 'Not posted yet today.'}${next}` : face.title;
  return {
    title: face.title,
    line: face.line,
    short: face.short,
    colors: face.colors,
    art: picture(face.art),
    mark: picture('mark'),
    showMark: face.showMark,
    days: face.days,
    nextArt: face.next ? picture(`next-${face.next.day}`) : '',
    nextIn: face.next ? `+${face.next.inDays}` : '',
    spoken: `PostStreak. ${streak} ${face.line}`,
    url: done ? WIDGET_HOME_URL : WIDGET_CREATE_URL,
  };
}
