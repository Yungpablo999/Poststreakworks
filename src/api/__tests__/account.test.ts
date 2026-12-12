import { createAuthFetch } from '../createAuthFetch';
import {
  createAccountDeleter,
  deleteMyAccount,
  DELETE_FAILED_MESSAGE,
  DELETE_OFFLINE_MESSAGE,
  isDeleteConfirmed,
  runAccountDeletion,
  SESSION_ENDED_MESSAGE,
} from '../account';

const reply = (status: number, body: unknown = {}) => ({ status, json: async () => body });

describe('isDeleteConfirmed', () => {
  it('accepts the word in any case with spaces, and nothing else', () => {
    expect(isDeleteConfirmed('DELETE')).toBe(true);
    expect(isDeleteConfirmed(' delete ')).toBe(true);
    for (const v of ['', 'del', 'delete my account', 'DELET']) expect(isDeleteConfirmed(v)).toBe(false);
  });
});

describe('deleteMyAccount', () => {
  it('does not call the backend until the word is typed', async () => {
    const send = jest.fn();
    const res = await deleteMyAccount('nope', { send });
    expect(res.kind).toBe('failed');
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the confirm word to the delete route and reports success', async () => {
    const send = jest.fn(async () => reply(200, { deleted: true }));
    expect(await deleteMyAccount('delete', { send })).toEqual({ kind: 'deleted' });
    expect(send).toHaveBeenCalledWith('/api/account/delete', { confirm: 'DELETE' });
  });

  it('POSTs JSON {"confirm":"DELETE"} with the session token as a Bearer header', async () => {
    const fetchImpl = jest.fn(async (_url: string, _init: RequestInit) => new Response('{}', { status: 200 }));
    const authFetch = createAuthFetch({
      baseUrl: () => 'https://api.example.test',
      getAccessToken: async () => 'access-token-123',
      refreshSession: async () => null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const res = await deleteMyAccount('DELETE', { send: (path, body) => authFetch(path, { method: 'POST', body }) });
    expect(res).toEqual({ kind: 'deleted' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.example.test/api/account/delete');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ confirm: 'DELETE' });
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-token-123');
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('a 401 means the session is gone', async () => {
    expect(await deleteMyAccount('DELETE', { send: async () => reply(401, { error: 'Unauthorized' }) })).toEqual({ kind: 'signedOut' });
  });

  it('shows the server’s error message when there is one, else a plain one', async () => {
    expect(await deleteMyAccount('DELETE', { send: async () => reply(429, { error: 'Too many requests. Try again soon.' }) })).toEqual({
      kind: 'failed',
      message: 'Too many requests. Try again soon.',
    });
    expect(await deleteMyAccount('DELETE', { send: async () => reply(500, { message: 'boom' }) })).toEqual({ kind: 'failed', message: DELETE_FAILED_MESSAGE });
    expect(await deleteMyAccount('DELETE', { send: async () => ({ status: 502, json: async () => { throw new Error('not json'); } }) })).toEqual({
      kind: 'failed',
      message: DELETE_FAILED_MESSAGE,
    });
  });

  it('a network failure gives a plain message and never throws', async () => {
    expect(await deleteMyAccount('DELETE', { send: async () => { throw new Error('Network request failed'); } })).toEqual({
      kind: 'failed',
      message: DELETE_OFFLINE_MESSAGE,
    });
  });
});

describe('createAccountDeleter', () => {
  it('a second tap while the first is on its way sends nothing new', async () => {
    let finish: (v: ReturnType<typeof reply>) => void = () => {};
    const send = jest.fn(() => new Promise<ReturnType<typeof reply>>((done) => { finish = done; }));
    const del = createAccountDeleter({ send });
    const first = del('DELETE');
    const second = del('DELETE');
    finish(reply(200));
    expect(await first).toEqual({ kind: 'deleted' });
    expect(await second).toEqual({ kind: 'deleted' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('can try again once the first answer is back', async () => {
    const send = jest.fn(async () => reply(500));
    const del = createAccountDeleter({ send });
    await del('DELETE');
    await del('DELETE');
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('runAccountDeletion', () => {
  const deps = (outcome: Awaited<ReturnType<typeof deleteMyAccount>>) => ({
    deleteAccount: jest.fn(async () => outcome),
    logout: jest.fn(),
    notify: jest.fn(),
  });

  it('signs out after the account is deleted', async () => {
    const d = deps({ kind: 'deleted' });
    expect(await runAccountDeletion('DELETE', d)).toBeNull();
    expect(d.logout).toHaveBeenCalledTimes(1);
    expect(d.notify).not.toHaveBeenCalled();
  });

  it('signs out and says why on a 401', async () => {
    const d = deps({ kind: 'signedOut' });
    expect(await runAccountDeletion('DELETE', d)).toBeNull();
    expect(d.logout).toHaveBeenCalledTimes(1);
    expect(d.notify).toHaveBeenCalledWith(SESSION_ENDED_MESSAGE);
  });

  it('stays signed in and returns the message when it failed', async () => {
    const d = deps({ kind: 'failed', message: 'Server says no' });
    expect(await runAccountDeletion('DELETE', d)).toBe('Server says no');
    expect(d.logout).not.toHaveBeenCalled();
  });
});
