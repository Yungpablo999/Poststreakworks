// Calls to the PostStreak backend with the creator's Supabase access token.
//
// - Every request carries `Authorization: Bearer <access token>` and never cookies
//   (the backend's CORS allows no credentials).
// - Only GET, POST, PUT, PATCH and DELETE: those are the methods the backend's CORS allows.
// - On a 401 the session is refreshed ONCE and the request retried ONCE.
//   The refresh is single-flight: when several requests get a 401 at the same
//   time they all wait for the same refresh instead of each starting their own.
//   A request whose 401 arrives after another request's refresh has finished
//   simply retries with the new token.
// - A Studio owner can be working on one of their creators: calls about that creator's things carry
//   X-PostStreak-Creator, calls about the account itself never do. Every path is put after our own
//   address, so the header cannot reach another host. After a switch, an answer for the last creator
//   is dropped and a call that had not left yet is not sent.
//
// This file has no app imports so it can be unit-tested with fakes
// (see __tests__/createAuthFetch.test.ts); src/api/authFetch.ts wires it to Supabase.

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const CREATOR_HEADER = 'X-PostStreak-Creator';

/** Calls that always mean the signed-in account, whoever it is working on (ACCOUNT_ROUTES in the backend's src/lib/creators.ts) */
const ACCOUNT_ROUTES = ['/api/account/delete', '/api/admin', '/api/auth/apple', '/api/creators', '/api/onboarding', '/api/payments', '/api/referral'];

export function actsForCreator(path: string): boolean {
  const at = path.split(/[?#]/)[0];
  return at.startsWith('/api/') && !ACCOUNT_ROUTES.some((r) => at === r || at.startsWith(`${r}/`));
}

/** The owner moved to another creator while this was on its way: it belongs to nobody on screen now */
export class CreatorChangedError extends Error {
  constructor() {
    super('That was for the creator you were on before.');
    this.name = 'CreatorChangedError';
  }
}

/** The backend's two answers that mean "you can't work on this creator any more" */
export type CreatorRefusal = 'creator_not_found' | 'studio_plan_required';

export interface AuthFetchDeps {
  /** Backend base URL with no trailing slash. Called per request; may throw if unconfigured. */
  baseUrl: () => string;
  /** The current access token, or null when signed out. */
  getAccessToken: () => Promise<string | null>;
  /** Refreshes the session; resolves to the new access token, or null if it could not refresh. */
  refreshSession: () => Promise<string | null>;
  /** Called when the backend still refuses the request after a refresh (or the refresh failed). */
  onUnauthorized?: () => void;
  /** Which creator the owner is working on (src/creators/activeCreator.ts) */
  creator?: {
    current: () => Promise<{ id: string } | null>;
    /** Goes up each time the owner moves to someone else */
    turn: () => number;
    refused?: (creatorId: string, code: CreatorRefusal) => void;
  };
  fetchImpl?: typeof fetch;
}

export interface AuthFetchOptions {
  method?: ApiMethod;
  /** Sent as JSON. */
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Work in several steps passes the turn it began in, so a switch halfway stops the steps that are left */
  turn?: number;
  /** For this one call, whoever is active: a creator's queue after Studio ended */
  creatorId?: string;
}

export type AuthFetch = (path: string, options?: AuthFetchOptions) => Promise<Response>;

export function createAuthFetch(deps: AuthFetchDeps): AuthFetch {
  const doFetch: typeof fetch = deps.fetchImpl ?? ((...args) => fetch(...args));
  let inFlightRefresh: Promise<string | null> | null = null;
  // Bumped each time a refresh finishes, so a request can tell whether the session
  // was refreshed after it was sent (and then retry without refreshing again).
  let refreshCount = 0;

  function refreshOnce(): Promise<string | null> {
    if (!inFlightRefresh) {
      inFlightRefresh = deps
        .refreshSession()
        .catch(() => null)
        .finally(() => {
          refreshCount++;
          inFlightRefresh = null;
        });
    }
    return inFlightRefresh;
  }

  return async function authFetch(path, options = {}) {
    const method = options.method ?? 'GET';
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      throw new Error(`authFetch: ${method} is not allowed by the backend (GET, POST, PUT, PATCH and DELETE only)`);
    }
    const at = path.startsWith('/') ? path : `/${path}`;
    const url = `${deps.baseUrl()}${at}`;
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);

    // Taken before anything is waited for: this call belongs to whoever is on screen now
    const active = deps.creator && !options.creatorId && actsForCreator(at) ? deps.creator : undefined;
    const turn = options.turn ?? active?.turn();
    const stillTheirs = () => {
      if (active && active.turn() !== turn) throw new CreatorChangedError();
    };
    stillTheirs();
    const creatorId = options.creatorId ?? (active ? (await active.current())?.id : undefined);

    const send = async (token: string | null) => {
      stillTheirs();
      const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
      if (creatorId) headers[CREATOR_HEADER] = creatorId;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await doFetch(url, { method, headers, body, credentials: 'omit', signal: options.signal });
      stillTheirs();
      return active?.refused && creatorId && res.status === 403 ? checkRefusal(res, creatorId, active.refused) : res;
    };

    const refreshCountAtSend = refreshCount;
    const sentToken = await deps.getAccessToken();
    const first = await send(sentToken);
    if (first.status !== 401) return first;
    if (!sentToken) return first; // signed out: there is no session to refresh

    // No await between these checks and refreshOnce(), so parallel 401s share one refresh.
    let token: string | null;
    if (inFlightRefresh) {
      token = await inFlightRefresh; // join the refresh already running
    } else if (refreshCount !== refreshCountAtSend) {
      token = await deps.getAccessToken(); // refreshed after this was sent: just retry
    } else {
      token = await refreshOnce();
    }
    if (!token) {
      deps.onUnauthorized?.();
      return first;
    }

    const retry = await send(token);
    if (retry.status === 401) deps.onUnauthorized?.();
    return retry;
  };
}

/** Reads why it was refused, and hands back an answer the caller can still read */
async function checkRefusal(res: Response, creatorId: string, refused: (id: string, code: CreatorRefusal) => void): Promise<Response> {
  const body: unknown = await res.json().catch(() => null);
  const code = (body as { code?: unknown } | null)?.code;
  if (code === 'creator_not_found' || code === 'studio_plan_required') refused(creatorId, code);
  return { ok: false, status: res.status, statusText: res.statusText, headers: res.headers, json: async () => body, text: async () => JSON.stringify(body) } as Response;
}

/** A non-2xx reply from the backend. `body` is the parsed JSON, if any (e.g. {"error":"Unauthorized"}). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    const msg =
      body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `Request failed with status ${status}`;
    super(msg);
    this.name = 'ApiError';
  }
}

/** authFetch + JSON parsing: resolves to the parsed body, rejects with ApiError on a non-2xx status. */
export async function fetchJson<T>(authFetch: AuthFetch, path: string, options?: AuthFetchOptions): Promise<T> {
  const res = await authFetch(path, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}
