import { DEMO_SCREENS, HELD_SCREENS, PURCHASE_SCREENS, isHiddenScreen } from '../features';

// Screens that run on sample data, and the Pro sales page, are taken out of the app (no tab, menu
// item, button or link reaches them) instead of being covered: a cover still showed the made-up
// numbers through it. The flags bring each group back with no other change.
describe('hidden screens', () => {
  it('hides every sample-data screen while sample data is off', () => {
    for (const s of ['quests', 'mission-detail', 'challenge-detail', 'growth', 'audience-breakdown', 'platform-growth', 'post-performance', 'voice-studio', 'idea-detail']) {
      expect(isHiddenScreen(s, false, false)).toBe(true);
    }
  });
  it('hides the Pro sales page while payments are off', () => {
    expect(isHiddenScreen('jarvis-pro', false, false)).toBe(true);
    expect(isHiddenScreen('jarvis-pro', true, false)).toBe(true);
  });
  it('brings each group back with its own flag', () => {
    for (const s of DEMO_SCREENS) expect(isHiddenScreen(s, true, false)).toBe(false);
    for (const s of PURCHASE_SCREENS) expect(isHiddenScreen(s, false, true)).toBe(false);
  });
  it('holds back the real screens whose backend is not live, whatever the other flags say', () => {
    for (const s of HELD_SCREENS) expect(isHiddenScreen(s, true, true)).toBe(true);
  });
  it('never hides the real screens', () => {
    for (const s of ['dashboard', 'create', 'composer', 'schedule', 'platforms', 'caption', 'script', 'content-angle', 'repurpose', 'hook-studio']) {
      expect(isHiddenScreen(s, false, false)).toBe(false);
    }
  });
});
