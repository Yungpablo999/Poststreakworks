// Which calls carry X-PostStreak-Creator, and what happens to calls caught in a switch.
import { CreatorChangedError, actsForCreator, createAuthFetch } from '../createAuthFetch';

const ADA = '11111111-1111-4111-8111-111111111111';
const BEN = '22222222-2222-4222-8222-222222222222';
const HEADER = 'X-PostStreak-Creator';

function setup(id: string | null = ADA) {
  const who = { id, turn: 0 };
  const calls: { url: string; creator: string | undefined }[] = [];
  let answer: () => Promise<Response> = async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response;
  const refused = jest.fn();
  const authFetch = createAuthFetch({
    baseUrl: () => 'https://api.test',
    getAccessToken: async () => 'token',
    refreshSession: async () => 'token2',
    creator: { current: async () => (who.id ? { id: who.id } : null), turn: () => who.turn, refused },
    fetchImpl: ((url: string, init: RequestInit) => {
      calls.push({ url, creator: (init.headers as Record<string, string>)[HEADER] });
      return answer();
    }) as unknown as typeof fetch,
  });
  const move = (next: string | null) => { who.id = next; who.turn++; };
  return { authFetch, calls, refused, move, reply: (fn: typeof answer) => { answer = fn; } };
}
const res = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: async () => body }) as Response;

describe('the creator header', () => {
  it('goes with everything a creator owns, and not at all for the owner', async () => {
    const s = setup();
    for (const p of ['/api/posts', '/api/streak', '/api/me', '/api/agent', '/api/platforms', '/api/post/now', '/api/auth/tiktok?return_to=x', 'api/drafts/1']) await s.authFetch(p);
    expect(s.calls.map((c) => c.creator)).toEqual(Array(8).fill(ADA));
    s.move(null);
    await s.authFetch('/api/posts');
    expect(s.calls[8].creator).toBeUndefined();
  });

  it('never goes with calls about the account itself', async () => {
    const s = setup();
    const account = ['/api/creators', `/api/creators/${ADA}`, '/api/creators?x=1', '/api/account/delete', '/api/payments/revenuecat/sync', '/api/onboarding/welcome', '/api/referral/claim', '/api/auth/apple/authorization'];
    for (const p of account) await s.authFetch(p);
    expect(s.calls.map((c) => c.creator)).toEqual(account.map(() => undefined));
    expect(actsForCreator('/api/creatorsx')).toBe(true);
    expect(actsForCreator('/api/account/timezone')).toBe(true);
    expect(actsForCreator('/elsewhere')).toBe(false);
  });

  it('cannot be sent to another host: every path is put after our own address', async () => {
    const s = setup();
    for (const p of ['https://evil.test/api/posts', '//evil.test/api/posts', '@evil.test/api/posts']) await s.authFetch(p);
    expect(s.calls.map((c) => new URL(c.url).host)).toEqual(['api.test', 'api.test', 'api.test']);
    expect(s.calls.map((c) => c.creator)).toEqual([undefined, undefined, undefined]);
  });

  it('is the same on the retry after a 401', async () => {
    const s = setup();
    let n = 0;
    s.reply(async () => res(n++ === 0 ? 401 : 200));
    await s.authFetch('/api/posts');
    expect(s.calls.map((c) => c.creator)).toEqual([ADA, ADA]);
  });

  it('can name one creator for a single call (their queue after Studio ended)', async () => {
    const s = setup(null);
    await s.authFetch('/api/posts', { creatorId: BEN });
    expect(s.calls[0].creator).toBe(BEN);
  });
});

describe('a switch while a call is on its way', () => {
  it('drops an answer for the last creator', async () => {
    const s = setup();
    let answer: (r: Response) => void = () => {};
    s.reply(() => new Promise((ok) => { answer = ok; }));
    const late = s.authFetch('/api/drafts');
    await new Promise((r) => setImmediate(r));
    s.move(BEN);
    answer(res(200, { drafts: ['ada'] }));
    await expect(late).rejects.toBeInstanceOf(CreatorChangedError);
  });

  it('sends nothing that was about to leave, so it can never land on the next creator', async () => {
    const s = setup();
    const late = s.authFetch('/api/post/now', { method: 'POST', body: {} });
    s.move(BEN);
    await expect(late).rejects.toBeInstanceOf(CreatorChangedError);
    expect(s.calls).toHaveLength(0);
  });

  it('stops the later steps of work that began before it', async () => {
    const s = setup();
    s.move(BEN);
    await expect(s.authFetch('/api/post/now', { method: 'POST', body: {}, turn: 0 })).rejects.toBeInstanceOf(CreatorChangedError);
    expect(s.calls).toHaveLength(0);
  });

  it('leaves account calls alone', async () => {
    const s = setup();
    const late = s.authFetch('/api/creators');
    s.move(BEN);
    expect((await late).status).toBe(200);
  });
});

describe('when the backend refuses the creator', () => {
  it.each(['creator_not_found', 'studio_plan_required'])('says so once (%s), and the caller still gets the answer', async (code) => {
    const s = setup();
    s.reply(async () => res(403, { error: 'No', code }));
    const r = await s.authFetch('/api/me');
    expect(s.refused).toHaveBeenCalledWith(ADA, code);
    expect([r.ok, r.status, await r.json()]).toEqual([false, 403, { error: 'No', code }]);
  });
  it('does not take another 403, or one on a call that named its own creator, for that', async () => {
    const s = setup();
    s.reply(async () => res(403, { code: 'autopilot_plan_required' }));
    await s.authFetch('/api/autopilot/config');
    s.reply(async () => res(403, { code: 'creator_not_found' }));
    await s.authFetch('/api/posts', { creatorId: BEN });
    s.reply(async () => res(503, { code: 'creators_unavailable' }));
    await s.authFetch('/api/posts');
    expect(s.refused).not.toHaveBeenCalled();
  });
});
