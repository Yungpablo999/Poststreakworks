// The widget runs apart from the app and its data is saved by the phone as a property list, so two
// mistakes would only show on a real iPhone: using something from outside it, and sending a null.
import { MILESTONE_DAYS } from '../../streak/milestones';
import { watDate } from '../../api/streakMapping';
import { planWidget } from '../moods';
import { widgetLink, widgetProps } from '../props';

let mockLayout: any;
jest.mock('expo-widgets', () => ({ createWidget: (_n: string, layout: any) => ((mockLayout = layout), {}) }));
require('../StreakWidget');

const PARTS = ['Circle', 'HStack', 'Image', 'Spacer', 'Text', 'VStack', 'ZStack'];
const MODS = ['accessibilityElement', 'accessibilityLabel', 'containerBackground', 'font', 'foregroundStyle', 'frame', 'lineLimit', 'minimumScaleFactor', 'offset', 'opacity', 'padding', 'resizable', 'widgetAccentedRenderingMode', 'widgetURL'];

/** Runs the widget's code the way the phone does: from its text, with only Expo's own parts around it */
function run(props: object, environment: object): any {
  const jsx = (type: string, p: object) => ({ type, props: p });
  const names = ['_jsx', '_jsxs', ...PARTS, ...MODS];
  const values = [jsx, jsx, ...PARTS, ...MODS.map((m) => (...args: unknown[]) => ({ m, args }))];
  return new Function(...names, `return (${mockLayout})`)(...values)(props, environment);
}
const FAMILIES = ['systemSmall', 'systemMedium', 'accessoryCircular', 'accessoryRectangular'];
const now = new Date(2026, 11, 22, 8);
const streaks = [0, 1, 2, 12, 400, ...MILESTONE_DAYS].flatMap((currentDays) =>
  [true, false].map((posted) => ({ currentDays, countedToday: posted && currentDays > 0, today: watDate(now), totalPosts: currentDays })),
);

it('is sent to the phone as text', () => expect(typeof mockLayout).toBe('string'));

it('draws every size, for every face, without anything from outside', () => {
  for (const s of streaks)
    for (const { face } of planWidget(s, now)) {
      const props = widgetProps(face, (n) => `file:///g/${n}.png`);
      for (const widgetFamily of FAMILIES) {
        const out = JSON.stringify(run(props, { widgetFamily }));
        expect(out).toContain(widgetFamily === 'accessoryCircular' && face.showMark ? face.title.split(' ')[0] : widgetFamily === 'accessoryCircular' ? 'Post' : face.title);
      }
    }
});

it('draws something friendly before the app has been opened once', () => {
  for (const widgetFamily of FAMILIES) expect(JSON.stringify(run({}, { widgetFamily }))).toMatch(/PostStreak/);
});

it('never sends a missing value (the phone would crash saving it)', () => {
  const bad = (v: unknown): boolean => v == null || (typeof v === 'object' && Object.values(v as object).some(bad));
  for (const s of streaks) for (const { face } of planWidget(s, now)) expect(bad(widgetProps(face, () => ''))).toBe(false);
});

it('opens a new post until today is posted, then Home', () => {
  const url = (countedToday: boolean) => widgetLink(widgetProps(planWidget({ currentDays: 5, countedToday, today: watDate(now), totalPosts: 9 }, now)[0].face, () => '').url);
  expect([url(false), url(true)]).toEqual(['create', 'home']);
});

it('leaves other links alone', () => {
  for (const u of [null, 'poststreak://auth/callback?code=x', 'https://poststreak.app/widget/create', 'poststreak://widget/delete']) expect(widgetLink(u)).toBeNull();
});
