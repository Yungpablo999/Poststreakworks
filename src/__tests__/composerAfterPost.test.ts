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
    expect(composer).toMatch(/actionText=\{retryAfterPost \? 'Fix and retry' : 'Done'\}/);
    expect(composer).toMatch(/setViewLink\(null\);\s*if \(retryAfterPost\) \{\s*setRetryAfterPost\(false\);\s*return;\s*\}\s*onBack\(\);/);
  });

  it('keeps the post open for just the failed platforms when only some went out', () => {
    const partial = composer.match(/if \(!summary\.allOk\) \{([\s\S]*?)\n    \}/)?.[1] ?? '';
    expect(partial).toMatch(/setSelectedPlatforms\(summary\.failed\.map\(\(f\) => f\.platform\)\)/);
    expect(partial).toMatch(/formatChosen\.current = true/);
    expect(partial).toMatch(/setRetryAfterPost\(true\)/);
  });

  it('offers to view the post on each platform it can go to', () => {
    for (const p of ['tiktok', 'instagram', 'youtube', 'facebook', 'threads', 'linkedin']) {
      expect(PLATFORM_HOME[p]).toMatch(/^https:\/\//);
    }
    expect(composer).toMatch(/View on \$\{labelFor\(first\)\}/);
  });
});
