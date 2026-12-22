// Connecting a social account needs a signed-in PostStreak account, so the
// Platforms step comes after Account and Verify, as the last onboarding step.
import { readFileSync } from 'fs';
import { join } from 'path';

const app = readFileSync(join(__dirname, '..', '..', 'App.tsx'), 'utf8');
const screen = (name: string) => readFileSync(join(__dirname, '..', 'screens', name), 'utf8');

describe('onboarding order', () => {
  it('ends with Platforms, after the account is made', () => {
    const src = readFileSync(join(__dirname, '..', 'components', 'onboarding', 'OnboardingProgress.tsx'), 'utf8');
    expect(src).toContain("ONBOARDING_STEPS = ['You', 'Your plan', 'Account', 'Verify', 'Platforms'] as const");
  });

  it('each screen shows its own step', () => {
    expect(screen('PlanPreviewScreen.tsx')).toMatch(/<OnboardingProgress current=\{1\} \/>/);
    expect(screen('SignUpScreen.tsx')).toMatch(/<OnboardingProgress current=\{2\} \/>/);
    expect(screen('VerifyCodeScreen.tsx')).toMatch(/<OnboardingProgress current=\{3\} \/>/);
    expect(screen('PlatformConnectScreen.tsx')).toMatch(/<OnboardingProgress current=\{4\} \/>/);
  });

  it('About you goes to the plan; a new account (code, Apple or Google) goes to Platforms, then Home', () => {
    expect(app).toMatch(/handleAboutContinue = \(\) => \{\s*navigateTo\('plan'\)/);
    expect(app).toContain("navigateTo(verifyMode === 'signup' ? 'platforms' : 'dashboard')");
    expect(app).toContain("navigateTo(mode === 'signup' ? 'platforms' : 'dashboard')");
    expect(app).toMatch(/handlePlatformsSkip = \(\) => \{\s*navigateTo\('dashboard'\)/);
    expect(app).toMatch(/case 'platforms':\s*return null;/);
  });
});
