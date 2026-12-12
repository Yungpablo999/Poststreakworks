import { describeAutopilotPlan, describeCadence, describeLastRun } from '../autopilotSchedule';

describe('describeCadence', () => {
  it('says how often the scheduled run writes (backend allows 1–5 a day)', () => {
    expect(describeCadence(1)).toBe('Once a day');
    expect(describeCadence(2)).toBe('Twice a day');
    expect(describeCadence(3)).toBe('3 times a day');
    expect(describeCadence(9)).toBe('5 times a day');
    expect(describeCadence(0)).toBe('Once a day');
    expect(describeCadence(NaN)).toBe('Once a day');
  });
});

describe('describeAutopilotPlan', () => {
  it('says plainly that nothing happens while it is off', () => {
    expect(describeAutopilotPlan({ enabled: false, frequency: 1, mode: 'suggest', platforms: [] })).toMatch(/^Off\. Nothing is written/);
  });
  it('describes the real scheduled run for each mode', () => {
    expect(describeAutopilotPlan({ enabled: true, frequency: 1, mode: 'suggest', platforms: ['linkedin'] })).toBe(
      'Once a day, Jarvis writes one post on one of your topics, saved as drafts for you to review.',
    );
    expect(describeAutopilotPlan({ enabled: true, frequency: 2, mode: 'auto', platforms: ['linkedin', 'threads'] })).toBe(
      'Twice a day, Jarvis writes one post for each platform on one of your topics, waiting for your OK before it is scheduled.',
    );
  });
});

describe('describeLastRun', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('uses the saved last_run_at only', () => {
    expect(describeLastRun(null, now)).toBe('Hasn’t run yet');
    expect(describeLastRun('not a date', now)).toBeNull();
    expect(describeLastRun('2026-12-10T11:59:30Z', now)).toBe('Last ran just now');
    expect(describeLastRun('2026-12-10T11:40:00Z', now)).toBe('Last ran 20 min ago');
    expect(describeLastRun('2026-12-10T11:00:00Z', now)).toBe('Last ran 1 hour ago');
    expect(describeLastRun('2026-12-10T05:00:00Z', now)).toBe('Last ran 7 hours ago');
    expect(describeLastRun('2026-12-08T12:00:00Z', now)).toBe('Last ran 2 days ago');
  });
});
