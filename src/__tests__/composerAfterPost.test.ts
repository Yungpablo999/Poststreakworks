// After a post goes out (or is scheduled, saved or checked in) the composer is done with it:
// the pop-up says Done and goes back, and offers to open the post's platform. Posts are edited on
// the platform, not here (TikTok, Instagram and Threads let no app edit a published post).
import { readFileSync } from 'fs';
import { join } from 'path';
import { PLATFORM_HOME } from '../api/posts';

const composer = readFileSync(join(__dirname, '..', 'screens', 'PostComposerScreen.tsx'), 'utf8');

describe('composer after posting', () => {
  it('says Done and leaves instead of "Keep Editing"', () => {
    expect(composer).not.toMatch(/Keep Editing/);
    expect(composer).toMatch(/actionText="Done"/);
    expect(composer).toMatch(/setShowCelebrationModal\(false\);\s*setViewLink\(null\);\s*onBack\(\);/);
  });

  it('offers to view the post on each platform it can go to', () => {
    for (const p of ['tiktok', 'instagram', 'youtube', 'facebook', 'threads', 'linkedin']) {
      expect(PLATFORM_HOME[p]).toMatch(/^https:\/\//);
    }
    expect(composer).toMatch(/View on \$\{labelFor\(first\)\}/);
  });
});
