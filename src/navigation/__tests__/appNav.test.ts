import { DEMO_SCREENS_ENABLED, PAYMENTS_ENABLED, isHiddenScreen } from '../../config/features';
import { SIDEBAR_MAIN_IDS, SIDEBAR_SCREEN, SIDEBAR_STUDIO_IDS, isHiddenPlace, resolveScreen, visibleSidebar, visibleTabs } from '../appNav';
import { TOUR_STEPS } from '../../tour/tour';
import { tasksFor } from '../../jarvis/chat';

const HIDDEN = [
  'growth', 'audience-breakdown', 'platform-growth', 'post-performance',
  'quests', 'mission-detail', 'challenge-detail', 'voice-studio', 'idea-detail',
  'jarvis-pro',
];
const REAL = [
  'dashboard', 'create', 'schedule', 'composer', 'content-angle', 'script', 'caption',
  'repurpose', 'hook-studio', 'autopilot', 'platforms', 'plan', 'signin', 'signup', 'niche', 'verify-code',
];

describe('the store build is free-only, with sample data off', () => {
  it('ships with payments and sample-data screens switched off', () => {
    expect(PAYMENTS_ENABLED).toBe(false);
    expect(DEMO_SCREENS_ENABLED).toBe(false);
  });
});

describe('phone tab bar', () => {
  it('is Home, Create and Schedule: no Quests, no Growth', () => {
    expect(visibleTabs().map((t) => t.id)).toEqual(['home', 'create', 'schedule']);
    expect(visibleTabs().map((t) => t.label)).toEqual(['Home', 'Create', 'Schedule']);
  });
  it('only opens screens that are shown', () => {
    for (const t of visibleTabs()) expect(isHiddenScreen(t.screen)).toBe(false);
  });
});

describe('side menu', () => {
  it('lists Home and Create, then the Schedule, Repurpose and Hook Studio studios', () => {
    expect(visibleSidebar(SIDEBAR_MAIN_IDS)).toEqual(['home', 'create']);
    expect(visibleSidebar(SIDEBAR_STUDIO_IDS)).toEqual(['schedule', 'repurpose', 'hook-studio']);
  });
  it('only opens screens that are shown', () => {
    for (const id of [...visibleSidebar(SIDEBAR_MAIN_IDS), ...visibleSidebar(SIDEBAR_STUDIO_IDS)]) {
      expect(isHiddenScreen(SIDEBAR_SCREEN[id])).toBe(false);
    }
  });
});

describe('opening a screen (taps, notifications, the tour, Jarvis, old links)', () => {
  it.each(HIDDEN)('%s is hidden and lands on Home instead', (s) => {
    expect(isHiddenScreen(s)).toBe(true);
    expect(resolveScreen(s)).toBe('dashboard');
  });
  it.each(REAL)('%s opens as asked', (s) => {
    expect(isHiddenScreen(s)).toBe(false);
    expect(resolveScreen(s)).toBe(s);
  });
  it('knows which notification and Ghost places are hidden', () => {
    for (const p of ['growth', 'quests', 'challenge', 'voice-studio', 'jarvis-pro', 'platform-growth', 'post-performance']) {
      expect(isHiddenPlace(p)).toBe(true);
    }
    for (const p of ['create', 'schedule', 'repurpose', 'hook-studio', 'accounts', 'home']) {
      expect(isHiddenPlace(p)).toBe(false);
    }
  });
});

describe('Ghost’s tour', () => {
  it('only visits pages that are shown', () => {
    for (const step of TOUR_STEPS) expect(isHiddenScreen(step.page)).toBe(false);
  });
  it('never talks about Quests, Growth or XP', () => {
    for (const step of TOUR_STEPS) {
      const words = [step.title, step.body, ...Object.values(step.bodyFor ?? {})].join(' ');
      expect(words).not.toMatch(/Quests|Growth|\bXP\b|badges/);
    }
  });
});

describe('Jarvis’s chat buttons', () => {
  it.each([
    ['how do I grow my followers and views?', 'growth'],
    ['can you read it aloud in my voice?', 'voice-studio'],
    ['any quests or challenges this week?', 'quests'],
  ])('“%s” does not offer to open %s', (question, place) => {
    const places = tasksFor(question, 'Here is what I would do.').map((t) => (t.job.kind === 'open' ? t.job.place : null));
    expect(places).not.toContain(place);
  });
  it('still offers the pages that are shown', () => {
    const jobs = tasksFor('when should I post?', 'Around 7:30').map((t) => t.job);
    expect(jobs).toEqual([{ kind: 'open', place: 'schedule' }]);
  });
});
