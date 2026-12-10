// Permanent account deletion. POST /api/account/delete { confirm: 'DELETE' } with the creator's
// Supabase access token as `Authorization: Bearer ...` removes their data (posts, connections, media,
// streaks, drafts, check-ins, preferences, referrals) and their sign-in.

export const DELETE_ACCOUNT_PATH = '/api/account/delete';
export const DELETE_CONFIRM_PHRASE = 'DELETE';

export const DELETE_FAILED_MESSAGE = 'We could not delete your account. Nothing was lost; please try again.';
export const DELETE_OFFLINE_MESSAGE = 'We could not reach PostStreak. Check your connection and try again.';

/** True when what the creator typed is the confirm word (case and spaces around it do not matter) */
export function isDeleteConfirmed(typed: string): boolean {
  return typed.trim().toUpperCase() === DELETE_CONFIRM_PHRASE;
}

export interface DeleteAccountDeps {
  /**
   * POSTs `body` as JSON to `path` on the backend with the session's Bearer token
   * (src/api/authFetch.ts). Rejects only when the request could not be sent.
   */
  send: (path: string, body: unknown) => Promise<{ status: number; json: () => Promise<unknown> }>;
}

export type DeleteAccountOutcome =
  /** The account is gone: sign out on this device */
  | { kind: 'deleted' }
  /** The backend no longer accepts this session (401): sign out on this device */
  | { kind: 'signedOut' }
  /** Nothing was deleted; show `message` */
  | { kind: 'failed'; message: string };

function serverError(body: unknown): string | null {
  if (body && typeof body === 'object') {
    const error = (body as { error?: unknown }).error;
    if (typeof error === 'string' && error.trim()) return error.trim();
  }
  return null;
}

/** Asks the backend to delete the signed-in account. Never throws. */
export async function deleteMyAccount(typed: string, deps: DeleteAccountDeps): Promise<DeleteAccountOutcome> {
  if (!isDeleteConfirmed(typed)) return { kind: 'failed', message: `Type ${DELETE_CONFIRM_PHRASE} to confirm` };
  let res: { status: number; json: () => Promise<unknown> };
  try {
    res = await deps.send(DELETE_ACCOUNT_PATH, { confirm: DELETE_CONFIRM_PHRASE });
  } catch {
    return { kind: 'failed', message: DELETE_OFFLINE_MESSAGE };
  }
  if (res.status >= 200 && res.status < 300) return { kind: 'deleted' };
  if (res.status === 401) return { kind: 'signedOut' };
  const body = await res.json().catch(() => null);
  return { kind: 'failed', message: serverError(body) ?? DELETE_FAILED_MESSAGE };
}

/**
 * deleteMyAccount, at most one at a time: a second tap while a delete is on its way
 * gets the same answer instead of sending another request.
 */
export function createAccountDeleter(deps: DeleteAccountDeps): (typed: string) => Promise<DeleteAccountOutcome> {
  let inFlight: Promise<DeleteAccountOutcome> | null = null;
  return (typed) => {
    if (!inFlight) {
      inFlight = deleteMyAccount(typed, deps).finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}

export const SESSION_ENDED_MESSAGE = 'Your session ended. Sign in again to delete your account.';

/**
 * The whole delete tap: on success or a 401 this device signs out (`logout` ends the Supabase
 * session, clears the creator's data in memory and goes back to Welcome); a 401 also tells the
 * creator why. Resolves to the message to show, or null when the sheet can close.
 */
export async function runAccountDeletion(
  typed: string,
  deps: {
    deleteAccount: (typed: string) => Promise<DeleteAccountOutcome>;
    logout: () => void;
    notify: (message: string) => void;
  },
): Promise<string | null> {
  const result = await deps.deleteAccount(typed);
  if (result.kind === 'failed') return result.message;
  deps.logout();
  if (result.kind === 'signedOut') deps.notify(SESSION_ENDED_MESSAGE);
  return null;
}
