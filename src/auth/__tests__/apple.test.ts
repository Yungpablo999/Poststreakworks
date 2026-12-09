const mockSignInWithIdToken = jest.fn();
const mockUpdateUser = jest.fn();
const mockGetSupabase = jest.fn();
const mockAppleSignIn = jest.fn();
const mockAppleIsAvailable = jest.fn();

jest.mock('../supabase', () => ({ getSupabase: () => mockGetSupabase() }));
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  signInAsync: (...args: unknown[]) => mockAppleSignIn(...args),
  isAvailableAsync: () => mockAppleIsAvailable(),
}));
// Real SHA-256 and real random bytes: jest-expo's stand-in for expo-crypto returns empty strings,
// which would hide a nonce that is not actually the hash of the one sent to Supabase.
jest.mock('expo-crypto', () => {
  const nodeCrypto = jest.requireActual('crypto');
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    getRandomBytes: (count: number) => new Uint8Array(nodeCrypto.randomBytes(count)),
    digestStringAsync: async (algorithm: string, data: string) => {
      if (algorithm !== 'SHA-256') throw new Error(`unexpected digest ${algorithm}`);
      return nodeCrypto.createHash('sha256').update(data, 'utf8').digest('hex');
    },
  };
});

import { Platform } from 'react-native';
import { appleFullName, createNonce, isAppleSignInAvailable, signInWithApple } from '../apple';

const sha256Hex = (value: string): string =>
  jest.requireActual('crypto').createHash('sha256').update(value, 'utf8').digest('hex');

const noName = { namePrefix: null, givenName: null, middleName: null, familyName: null, nameSuffix: null, nickname: null };
const credential = (fullName: Record<string, string | null> | null = null) => ({
  user: 'apple-user-1',
  identityToken: 'apple.id.token',
  authorizationCode: 'code',
  email: null,
  fullName,
  state: null,
  realUserStatus: 1,
});
const codedError = (code: string, message: string) => Object.assign(new Error(message), { code });

beforeEach(() => {
  jest.clearAllMocks();
  mockGetSupabase.mockReturnValue({ auth: { signInWithIdToken: mockSignInWithIdToken, updateUser: mockUpdateUser } });
  mockSignInWithIdToken.mockResolvedValue({
    data: { session: { access_token: 't' }, user: { id: 'u1', user_metadata: {} } },
    error: null,
  });
  mockUpdateUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('isAppleSignInAvailable', () => {
  it('is true on iOS when the system offers Sign in with Apple', async () => {
    mockAppleIsAvailable.mockResolvedValue(true);
    await expect(isAppleSignInAvailable()).resolves.toBe(true);
  });

  it('is false on iOS when the system does not offer it', async () => {
    mockAppleIsAvailable.mockResolvedValue(false);
    await expect(isAppleSignInAvailable()).resolves.toBe(false);
  });

  it('is false if the check itself fails', async () => {
    mockAppleIsAvailable.mockRejectedValue(new Error('boom'));
    await expect(isAppleSignInAvailable()).resolves.toBe(false);
  });

  it.each(['android', 'web'] as const)('is false on %s without asking the system', async (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    mockAppleIsAvailable.mockResolvedValue(true);
    await expect(isAppleSignInAvailable()).resolves.toBe(false);
    expect(mockAppleIsAvailable).not.toHaveBeenCalled();
  });
});

describe('createNonce', () => {
  it('gives a long random raw nonce and its SHA-256 in hex', async () => {
    const { raw, hashed } = await createNonce();
    expect(raw.length).toBeGreaterThanOrEqual(32);
    expect(hashed).toBe(sha256Hex(raw));
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is different every time', async () => {
    const a = await createNonce();
    const b = await createNonce();
    expect(a.raw).not.toBe(b.raw);
  });
});

describe('appleFullName', () => {
  it('joins the parts Apple shares', () => {
    expect(appleFullName({ ...noName, givenName: 'Ada', familyName: 'Lovelace' })).toBe('Ada Lovelace');
    expect(appleFullName({ ...noName, givenName: ' Ada ', middleName: 'King', familyName: 'Lovelace' })).toBe('Ada King Lovelace');
  });

  it('is empty when Apple shares no name (every sign-in after the first)', () => {
    expect(appleFullName(null)).toBe('');
    expect(appleFullName(undefined)).toBe('');
    expect(appleFullName(noName)).toBe('');
    expect(appleFullName({ ...noName, givenName: '  ' })).toBe('');
  });
});

describe('signInWithApple', () => {
  it('asks Apple for name and email with a hashed nonce, then signs in to Supabase with the raw nonce', async () => {
    mockAppleSignIn.mockResolvedValue(credential());

    await expect(signInWithApple()).resolves.toEqual({ status: 'signedIn' });

    expect(mockAppleSignIn).toHaveBeenCalledTimes(1);
    const appleOptions = mockAppleSignIn.mock.calls[0][0];
    expect(appleOptions.requestedScopes).toEqual([0, 1]); // FULL_NAME, EMAIL

    expect(mockSignInWithIdToken).toHaveBeenCalledTimes(1);
    const supabaseArgs = mockSignInWithIdToken.mock.calls[0][0];
    expect(supabaseArgs).toEqual({ provider: 'apple', token: 'apple.id.token', nonce: expect.any(String) });
    // Apple gets SHA-256(raw); Supabase gets raw and checks it against the token's nonce
    expect(supabaseArgs.nonce).not.toBe(appleOptions.nonce);
    expect(appleOptions.nonce).toBe(sha256Hex(supabaseArgs.nonce));
  });

  it('uses a fresh nonce for every attempt', async () => {
    mockAppleSignIn.mockResolvedValue(credential());
    await signInWithApple();
    await signInWithApple();
    expect(mockAppleSignIn.mock.calls[0][0].nonce).not.toBe(mockAppleSignIn.mock.calls[1][0].nonce);
  });

  it('saves the name Apple shares on the first sign-in', async () => {
    mockAppleSignIn.mockResolvedValue(credential({ ...noName, givenName: 'Ada', familyName: 'Lovelace' }));

    await expect(signInWithApple()).resolves.toEqual({ status: 'signedIn' });
    expect(mockUpdateUser).toHaveBeenCalledWith({ data: { full_name: 'Ada Lovelace' } });
  });

  it('saves nothing when Apple shares no name', async () => {
    mockAppleSignIn.mockResolvedValue(credential(noName));
    await expect(signInWithApple()).resolves.toEqual({ status: 'signedIn' });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it('keeps a name the account already has', async () => {
    mockAppleSignIn.mockResolvedValue(credential({ ...noName, givenName: 'Ada', familyName: 'L' }));
    mockSignInWithIdToken.mockResolvedValue({
      data: { session: { access_token: 't' }, user: { id: 'u1', user_metadata: { full_name: 'Ada Lovelace' } } },
      error: null,
    });

    await expect(signInWithApple()).resolves.toEqual({ status: 'signedIn' });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it('stays signed in if saving the name fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockAppleSignIn.mockResolvedValue(credential({ ...noName, givenName: 'Ada' }));
    mockUpdateUser.mockResolvedValue({ data: { user: null }, error: { message: 'network' } });

    await expect(signInWithApple()).resolves.toEqual({ status: 'signedIn' });
  });

  it('treats closing the Apple sheet as a quiet cancel', async () => {
    mockAppleSignIn.mockRejectedValue(codedError('ERR_REQUEST_CANCELED', 'The user canceled the authorization attempt.'));

    await expect(signInWithApple()).resolves.toEqual({ status: 'cancelled' });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('reports any other Apple error with a clear message', async () => {
    mockAppleSignIn.mockRejectedValue(codedError('ERR_REQUEST_FAILED', 'The authorization attempt failed.'));

    const result = await signInWithApple();
    expect(result).toEqual({ status: 'error', message: 'Could not sign in with Apple: The authorization attempt failed.' });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('reports an Apple error without a message', async () => {
    mockAppleSignIn.mockRejectedValue({ code: 'ERR_REQUEST_UNKNOWN' });
    await expect(signInWithApple()).resolves.toEqual({
      status: 'error',
      message: 'Could not sign in with Apple. Please try again.',
    });
  });

  it('reports an Apple answer with no identity token', async () => {
    mockAppleSignIn.mockResolvedValue({ ...credential(), identityToken: null });
    const result = await signInWithApple();
    expect(result).toEqual({ status: 'error', message: expect.stringMatching(/^Could not sign in with Apple/) });
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('passes on a Supabase error (for example the Apple provider is not enabled)', async () => {
    mockAppleSignIn.mockResolvedValue(credential({ ...noName, givenName: 'Ada' }));
    mockSignInWithIdToken.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: 'Provider (issuer "https://appleid.apple.com") is not enabled' },
    });

    await expect(signInWithApple()).resolves.toEqual({
      status: 'error',
      message: 'Could not sign in with Apple: Provider (issuer "https://appleid.apple.com") is not enabled',
    });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it('fails loudly on missing Supabase settings before showing the Apple sheet', async () => {
    const missing = Object.assign(new Error('EXPO_PUBLIC_SUPABASE_URL is not set.'), { name: 'MissingEnvError' });
    mockGetSupabase.mockImplementation(() => {
      throw missing;
    });

    await expect(signInWithApple()).rejects.toBe(missing);
    expect(mockAppleSignIn).not.toHaveBeenCalled();
  });
});
