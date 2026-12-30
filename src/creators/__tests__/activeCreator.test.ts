import { createActiveCreator } from '../activeCreator';

const ADA = { id: '11111111-1111-4111-8111-111111111111', name: 'Ada' };
const BEN = { id: '22222222-2222-4222-8222-222222222222', name: 'Ben' };

function setup(disk = new Map<string, string>()) {
  const signedIn: { id: string | null } = { id: 'owner-1' };
  const storage = {
    getItem: jest.fn(async (k: string) => disk.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void disk.set(k, v)),
    removeItem: jest.fn(async (k: string) => void disk.delete(k)),
  };
  const make = () => createActiveCreator({ accountId: async () => signedIn.id, storage });
  return { disk, signedIn, storage, make, active: make() };
}

describe('who the owner is working as', () => {
  it('is the owner until one is picked, and is still there after a restart', async () => {
    const s = setup();
    expect(await s.active.current()).toBeNull();
    s.active.set(ADA);
    expect(await s.active.current()).toEqual(ADA);
    expect(await s.make().current()).toEqual(ADA);
    s.active.set(null);
    expect(await s.make().current()).toBeNull();
  });

  it('belongs to the account that picked it', async () => {
    const s = setup();
    await s.active.current();
    s.active.set(ADA);
    s.signedIn.id = 'owner-2';
    expect(await s.active.current()).toBeNull();
    expect(await s.make().current()).toBeNull();
  });

  it('is cleared at sign-out, even before it was read', async () => {
    const s = setup();
    await s.active.current();
    s.active.set(ADA);
    const restarted = s.make();
    restarted.signedOut();
    await Promise.resolve();
    expect(s.disk.size).toBe(0);
    expect(await restarted.current()).toBeNull();
  });

  it.each([0, 5])('a slow read that ends after sign-out brings nobody back (%i ticks in)', async (ticks) => {
    const s = setup();
    let finish: (v: string) => void = () => {};
    s.storage.getItem.mockReturnValueOnce(new Promise((ok) => { finish = ok; }));
    const asked = s.active.current();
    for (let i = 0; i < ticks; i++) await Promise.resolve();
    s.active.signedOut();
    finish(JSON.stringify({ account: 'owner-1', ...ADA }));
    expect(await asked).toBeNull();
    expect(s.active.peek()).toBeNull();
  });

  it('ignores a saved value that is broken', async () => {
    const s = setup(new Map([['poststreak-active-creator-v1', '{"account":"owner-1","id":5}']]));
    expect(await s.active.current()).toBeNull();
    s.disk.set('poststreak-active-creator-v1', 'not json');
    expect(await s.make().current()).toBeNull();
  });

  it('keeps who it knows when the session cannot be read: never quietly the owner', async () => {
    let fail = false;
    const active = createActiveCreator({
      accountId: async () => { if (fail) throw new Error('busy'); return 'owner-1'; },
      storage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
    });
    await active.current();
    active.set(ADA);
    fail = true;
    expect(await active.current()).toEqual(ADA);
  });

  it('counts a turn for a move to someone else, not for a first look or a new name', async () => {
    const s = setup();
    const start = s.active.turn();
    await s.active.current();
    expect(s.active.turn()).toBe(start);
    s.active.set(ADA);
    s.active.set({ ...ADA, name: 'Ada B' });
    expect(s.active.turn()).toBe(start + 1);
    s.active.set(BEN);
    s.active.signedOut();
    expect(s.active.turn()).toBe(start + 3);
    s.active.signedOut();
    expect(s.active.turn()).toBe(start + 3);
  });
});
