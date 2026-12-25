const mockSignInWithOAuth = jest.fn();
const mockSignInWithIdToken = jest.fn();
const mockConfigure = jest.fn();
const mockHasPlayServices = jest.fn();
const mockGoogleSignIn = jest.fn();

jest.mock('../supabase', () => ({
  getSupabase: () => ({ auth: { signInWithOAuth: mockSignInWithOAuth, signInWithIdToken: mockSignInWithIdToken } }),
}));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn() }));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `poststreak://${path}` }));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: (...args: unknown[]) => mockConfigure(...args),
    hasPlayServices: (...args: unknown[]) => mockHasPlayServices(...args),
    signIn: (...args: unknown[]) => mockGoogleSignIn(...args),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
  isErrorWithCode: (err: unknown) => typeof err === 'object' && err !== null && 'code' in err,
}));

import { Platform } from 'react-native';
import { googleRedirectUrl, signInWithGoogle } from '../google';

const codeError = (code: string, message = code) => Object.assign(new Error(message), { code });
const signedInUser = (idToken: string | null) => ({ type: 'success', data: { idToken, user: { email: 'ada@example.com' } } });

const ENV_KEYS = ['EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID'] as const;
const savedEnv: Record<string, string | undefined> = {};

// jest-expo's default preset runs as iOS, i.e. the phone flow.
describe('signInWithGoogle (phone, native Google sheet)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web-id.apps.googleusercontent.com';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios-id.apps.googleusercontent.com';
    mockHasPlayServices.mockResolvedValue(true);
    mockGoogleSignIn.mockResolvedValue(signedInUser('google-id-token'));
    mockSignInWithIdToken.mockResolvedValue({ data: { session: { access_token: 't' } }, error: null });
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    jest.restoreAllMocks();
  });

  it('hands the Google ID token to Supabase and never opens a browser', async () => {
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'signedIn' });
    expect(mockConfigure).toHaveBeenCalledWith({
      webClientId: 'web-id.apps.googleusercontent.com',
      iosClientId: 'ios-id.apps.googleusercontent.com',
    });
    expect(mockSignInWithIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'google-id-token' });
    expect(mockSignInWithOAuth).not.toHaveBeenCalled();
  });

  it('reports a closed Google sheet as cancelled, with no error', async () => {
    mockGoogleSignIn.mockResolvedValue({ type: 'cancelled', data: null });
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'cancelled' });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('treats a cancel reported as an error code as cancelled too', async () => {
    mockGoogleSignIn.mockRejectedValue(codeError('SIGN_IN_CANCELLED'));
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'cancelled' });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('is an error when Google returns no ID token', async () => {
    mockGoogleSignIn.mockResolvedValue(signedInUser(null));
    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Could not sign in with Google: Google did not return an ID token.',
    });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('passes on an error from Supabase', async () => {
    mockSignInWithIdToken.mockResolvedValue({ data: { session: null, user: null }, error: { message: 'Unacceptable audience' } });
    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Could not sign in with Google: Unacceptable audience',
    });
  });

  it('passes on an error from the Google sheet', async () => {
    mockGoogleSignIn.mockRejectedValue(codeError('-4', 'Network error'));
    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Could not sign in with Google: Network error',
    });
  });

  it('throws MissingEnvError before the sheet opens when a client ID is not set', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    await expect(signInWithGoogle()).rejects.toMatchObject({ name: 'MissingEnvError' });
    expect(mockGoogleSignIn).not.toHaveBeenCalled();
  });

  it('on Android needs only the web client ID', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'signedIn' });
    expect(mockConfigure).toHaveBeenCalledWith({ webClientId: 'web-id.apps.googleusercontent.com' });
    expect(mockHasPlayServices).toHaveBeenCalled();
  });
});

describe('signInWithGoogle (web)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.replaceProperty(Platform, 'OS', 'web');
    (globalThis as { window?: unknown }).window = { location: { origin: 'https://app.poststreak.app' } };
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    jest.restoreAllMocks();
  });

  it('still redirects the page to Google through Supabase', async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: { url: 'https://supabase.test/authorize' }, error: null });
    await expect(signInWithGoogle()).resolves.toEqual({ status: 'redirecting' });
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'https://app.poststreak.app/auth/callback' },
    });
    expect(mockGoogleSignIn).not.toHaveBeenCalled();
  });
});

describe('googleRedirectUrl', () => {
  it('is the poststreak:// callback on phones', () => {
    expect(googleRedirectUrl()).toBe('poststreak://auth/callback');
  });

  it('is <origin>/auth/callback on web, never the bare origin', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    (globalThis as { window?: unknown }).window = { location: { origin: 'https://app.poststreak.app' } };
    try {
      expect(googleRedirectUrl()).toBe('https://app.poststreak.app/auth/callback');
    } finally {
      delete (globalThis as { window?: unknown }).window;
      jest.restoreAllMocks();
    }
  });
});
