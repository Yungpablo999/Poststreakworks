import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

const mockSignInWithPassword = jest.fn();
const mockSignInWithOtp = jest.fn();
jest.mock('../supabase', () => ({
  getSupabase: () => ({ auth: { signInWithPassword: mockSignInWithPassword, signInWithOtp: mockSignInWithOtp } }),
}));

import { REVIEW_LOGIN_MESSAGES, getReviewEmail, isReviewEmail, signInWithReviewPassword } from '../reviewLogin';

const REVIEW = 'review@poststreak.app';

beforeEach(() => jest.clearAllMocks());

describe('getReviewEmail', () => {
  it('is off when the env var is unset or empty', () => {
    expect(getReviewEmail(undefined)).toBeNull();
    expect(getReviewEmail('')).toBeNull();
    expect(getReviewEmail('   ')).toBeNull();
    expect(getReviewEmail('not-an-email')).toBeNull();
  });
  it('normalizes the configured email', () => {
    expect(getReviewEmail('  Review@PostStreak.app ')).toBe(REVIEW);
  });
  it('reads EXPO_PUBLIC_REVIEW_EMAIL by default', () => {
    const before = process.env.EXPO_PUBLIC_REVIEW_EMAIL;
    process.env.EXPO_PUBLIC_REVIEW_EMAIL = REVIEW;
    expect(getReviewEmail()).toBe(REVIEW);
    delete process.env.EXPO_PUBLIC_REVIEW_EMAIL;
    expect(getReviewEmail()).toBeNull();
    if (before !== undefined) process.env.EXPO_PUBLIC_REVIEW_EMAIL = before;
  });
});

describe('isReviewEmail', () => {
  it('matches only the exact review email, case-insensitively', () => {
    expect(isReviewEmail('review@poststreak.app', REVIEW)).toBe(true);
    expect(isReviewEmail(' REVIEW@PostStreak.App ', REVIEW)).toBe(true);
    expect(isReviewEmail('review@poststreak.app.evil.com', REVIEW)).toBe(false);
    expect(isReviewEmail('xreview@poststreak.app', REVIEW)).toBe(false);
    expect(isReviewEmail('ada@example.com', REVIEW)).toBe(false);
  });
  it('matches nothing when the feature is off', () => {
    expect(isReviewEmail(REVIEW, null)).toBe(false);
    expect(isReviewEmail('', null)).toBe(false);
  });
});

describe('signInWithReviewPassword', () => {
  it('calls signInWithPassword for the review email', async () => {
    mockSignInWithPassword.mockResolvedValue({ data: { session: { access_token: 't' } }, error: null });
    await expect(signInWithReviewPassword(' Review@PostStreak.app', 'pw-123', REVIEW)).resolves.toEqual({ status: 'signedIn' });
    expect(mockSignInWithPassword).toHaveBeenCalledWith({ email: REVIEW, password: 'pw-123' });
    expect(mockSignInWithOtp).not.toHaveBeenCalled();
  });

  it('never calls Supabase for any other email', async () => {
    await expect(signInWithReviewPassword('ada@example.com', 'pw', REVIEW)).resolves.toEqual({
      status: 'error',
      message: REVIEW_LOGIN_MESSAGES.unavailable,
    });
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('never calls Supabase when the feature is off', async () => {
    await signInWithReviewPassword(REVIEW, 'pw', null);
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('asks for a password when it is empty', async () => {
    await expect(signInWithReviewPassword(REVIEW, '', REVIEW)).resolves.toEqual({
      status: 'error',
      message: REVIEW_LOGIN_MESSAGES.missingPassword,
    });
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('a wrong password is an error, without the server message', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: { session: null },
      error: new AuthApiError('Invalid login credentials (internal)', 400, 'invalid_credentials'),
    });
    await expect(signInWithReviewPassword(REVIEW, 'wrong', REVIEW)).resolves.toEqual({
      status: 'error',
      message: REVIEW_LOGIN_MESSAGES.wrongPassword,
    });
  });

  it('reports a network failure', async () => {
    mockSignInWithPassword.mockRejectedValue(new AuthRetryableFetchError('fetch failed', 0));
    await expect(signInWithReviewPassword(REVIEW, 'pw', REVIEW)).resolves.toEqual({
      status: 'error',
      message: REVIEW_LOGIN_MESSAGES.network,
    });
  });

  it('no session is a failure', async () => {
    mockSignInWithPassword.mockResolvedValue({ data: { session: null }, error: null });
    await expect(signInWithReviewPassword(REVIEW, 'pw', REVIEW)).resolves.toEqual({
      status: 'error',
      message: REVIEW_LOGIN_MESSAGES.failed,
    });
  });
});
