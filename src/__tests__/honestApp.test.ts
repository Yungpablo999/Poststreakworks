import { readFileSync } from 'fs';
import { join } from 'path';
import { ApiError } from '../api/createAuthFetch';
import { AUTOPILOT_MESSAGES, describeAutopilotError } from '../api/autopilot';

const src = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

const mockAll: { identifier: string }[] = [];
const mockScheduled: { identifier?: string; trigger: Record<string, unknown> }[] = [];
let mockGranted = true;
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ granted: mockGranted, canAskAgain: false })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: mockGranted })),
  getAllScheduledNotificationsAsync: jest.fn(async () => [...mockAll]),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
    mockAll.splice(mockAll.findIndex((n) => n.identifier === id), 1);
  }),
  scheduleNotificationAsync: jest.fn(async (n: { identifier?: string; trigger: Record<string, unknown> }) => {
    mockScheduled.push(n);
    mockAll.push({ identifier: n.identifier ?? `daily-${mockScheduled.length}` });
  }),
  SchedulableTriggerInputTypes: { CALENDAR: 'calendar', DAILY: 'daily', DATE: 'date' },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 3 },
}));

import { isHiddenScreen } from '../config/features';
import { cancelFilmReminders, disableReminder, enableReminder, scheduleFilmReminder } from '../config/reminders';

describe('a film reminder is only promised when the phone will really send it', () => {
  const later = new Date(Date.now() + 3_600_000);
  beforeEach(() => {
    mockAll.length = 0;
    mockScheduled.length = 0;
    mockGranted = true;
  });

  it('sets one notification at the chosen time', async () => {
    expect(await scheduleFilmReminder(later, 'Three knife skills')).toBe(true);
    expect(mockScheduled[0].trigger).toMatchObject({ type: 'date', date: later });
  });
  it('says no for a time that has passed, or when notifications are refused', async () => {
    expect(await scheduleFilmReminder(new Date(Date.now() - 1000), 'x')).toBe(false);
    mockGranted = false;
    expect(await scheduleFilmReminder(later, 'x')).toBe(false);
    expect(mockScheduled).toHaveLength(0);
  });
  it('survives changing and turning off the daily nudge, which replaces only itself', async () => {
    await scheduleFilmReminder(later, 'x');
    await enableReminder(9, 0);
    await enableReminder(19, 30);
    expect(mockAll).toHaveLength(2);
    await disableReminder();
    expect(mockAll).toHaveLength(1);
    expect(mockAll[0].identifier).toMatch(/^film-/);
  });
  it('two videos planned for the same minute each keep their reminder', async () => {
    await scheduleFilmReminder(later, 'a');
    await scheduleFilmReminder(later, 'b');
    expect(new Set(mockAll.map((n) => n.identifier)).size).toBe(2);
  });
  it('signing out clears film reminders and leaves the daily nudge', async () => {
    await scheduleFilmReminder(later, 'a');
    await enableReminder(9, 0);
    await cancelFilmReminders();
    expect(mockAll).toHaveLength(1);
    expect(mockAll[0].identifier).not.toMatch(/^film-/);
    expect(src('../App.tsx')).toMatch(/void cancelFilmReminders\(\);\s*clearPersonState\(\);/);
  });
  it('the composer saves the plan first, and shows "Reminder set!" only when one was set', () => {
    const composer = src('screens/PostComposerScreen.tsx');
    const block = composer.slice(composer.indexOf("publishMode === 'schedule' && isNativeFilm"), composer.indexOf('// Real publishing'));
    expect(block.indexOf('saveDraftToBackend')).toBeGreaterThan(0);
    expect(block.indexOf('saveDraftToBackend')).toBeLessThan(block.indexOf('scheduleFilmReminder'));
    expect(block).toContain("reminded ? 'Reminder set!'");
  });
});

describe('nothing on screen claims what the app does not know or do', () => {
  it('posting times are offered as common times, not as the creator’s own numbers', () => {
    expect(src('components/composer/ScheduleSheet.tsx')).not.toMatch(/audience is most active|Jarvis picks/);
  });
  it('Repurpose opens empty, never on a sample line that would use credits', () => {
    expect(src('screens/CreateScreen.tsx')).not.toMatch(/onOpenRepurpose\('/);
    const app = src('../App.tsx');
    expect(app).toMatch(/const \[repurposeText, setRepurposeText\] = useState\(''\)/);
  });
  it('shows no weekly allowance that nothing counts', () => {
    expect(src('screens/CreateScreen.tsx')).not.toMatch(/AllowanceMeter|UnlimitedChip/);
  });
  it('the studio tips describe tools that exist', () => {
    expect(src('components/web/StudioRail.tsx')).not.toMatch(/after it’s made|someone else’s post|kept people watching/);
  });
  it('the sample Pro brief stays hidden with the other sample content', () => {
    expect(src('components/home/HomeReturning.tsx')).toMatch(/pro && DEMO_SCREENS_ENABLED && \(/);
  });
});

describe('autopilot is held back until its backend is live', () => {
  it('nothing leads to it, and opening it by name lands on Home', () => {
    expect(isHiddenScreen('autopilot')).toBe(true);
    expect(src('screens/CreateScreen.tsx')).toMatch(/onOpenAutopilot && !isHiddenScreen\('autopilot'\)/);
  });
  it('posts already waiting for an OK can still be approved or discarded', () => {
    expect(src('screens/DashboardScreen.tsx')).toMatch(/AwaitingApprovalSection/);
  });
});

describe('autopilot says what is wrong', () => {
  const say = (status: number, body: unknown) => describeAutopilotError(new ApiError(status, body));
  it('names the plan it needs, and a missing setup step', () => {
    expect(say(403, { error: 'Ghost autopilot is on the Autopilot and Studio plans.', code: 'autopilot_plan_required' })).toBe('Ghost autopilot is on the Autopilot and Studio plans.');
    expect(say(400, { error: 'Connect one of these accounts first.', code: 'not_connected' })).toBe('Connect one of these accounts first.');
  });
  it('does not call used-up credits "too many tries"', () => {
    expect(say(429, { code: 'credits_exhausted' })).toBe(AUTOPILOT_MESSAGES.creditsUsed);
    expect(say(429, { code: 'ai_daily_cap' })).toBe(AUTOPILOT_MESSAGES.capReached);
    expect(say(429, {})).toBe(AUTOPILOT_MESSAGES.tooFast);
  });
});
