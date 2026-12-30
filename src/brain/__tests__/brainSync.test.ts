import { createBrainSync, type BrainApi, type BrainView, type ServerAnswers } from '../brainSync';
import { ApiError } from '../../api/createAuthFetch';

const view = (answers: ServerAnswers | null = null, learnFromPosts = true): BrainView => ({ answers, learnFromPosts });

function setup(opts: { saved?: unknown; server?: BrainView; ai?: boolean } = {}) {
  const disk: { value: string | null } = { value: opts.saved ? JSON.stringify(opts.saved) : null };
  const server = { view: opts.server ?? view() };
  const allowed = { ai: opts.ai ?? true };
  const onForget = jest.fn();
  const api = {
    get: jest.fn<Promise<BrainView>, []>(async () => server.view),
    put: jest.fn<Promise<unknown>, [Parameters<BrainApi['put']>[0]]>(async (body) => {
      server.view = view(body.answers, body.learnFromPosts ?? server.view.learnFromPosts);
      return {};
    }),
    patch: jest.fn<Promise<unknown>, [Parameters<BrainApi['patch']>[0]]>(async (body) => {
      server.view = { ...server.view, ...body };
      return {};
    }),
  };
  const make = () =>
    createBrainSync({
      api,
      storage: { read: async () => disk.value, write: async (v) => void (disk.value = v) },
      aiAllowed: () => allowed.ai,
      english: () => 'uk',
      onForget,
    });
  return { disk, server, allowed, api, make, onForget, brain: make() };
}
const onboarding = { niches: ['tech', 'Plant care'], topics: ['Side hustles'], goal: 'grow' as const, voices: ['bold' as const, 'funny' as const] };
const saved: ServerAnswers = { niches: ['Food'], pillars: ['Baking'], goal: 'Post more often', tone: 'Calm', english: 'us', audience: 'New parents', samples: ['My post'] };

describe('a Studio owner moving between creators', () => {
  it('starts each one from their own answers and keeps the yes to AI', async () => {
    const s = setup({ server: view(saved) });
    s.brain.signedIn('ada');
    await s.brain.settled();
    expect(s.brain.get().niches).toEqual(['food']);
    s.server.view = view();
    s.brain.switchTo('ben');
    expect(s.brain.get()).toMatchObject({ owner: 'ben', niches: [], topics: [], goal: null, voices: [] });
    await s.brain.settled();
    expect(JSON.parse(s.disk.value!)).toMatchObject({ owner: 'ben', niches: [] });
    expect(s.onForget).not.toHaveBeenCalled();
    expect(s.api.put).not.toHaveBeenCalled();
  });
  it('drops a late answer for the last one, and never sends their edits as the next one', async () => {
    const s = setup();
    let finish: (v: BrainView) => void = () => {};
    s.api.get.mockReturnValueOnce(new Promise((ok) => { finish = ok; }));
    s.brain.signedIn('ada');
    s.brain.save({ niches: ['food'] });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    s.brain.switchTo('ben');
    finish(view(saved));
    await s.brain.settled();
    expect(s.brain.get()).toMatchObject({ owner: 'ben', niches: [] });
    expect(s.api.put).not.toHaveBeenCalled();
  });
});

describe('answers given before sign-up', () => {
  it('are sent, in words, once the account exists', async () => {
    const { brain, api } = setup();
    brain.save(onboarding);
    await brain.settled();
    expect(api.get).not.toHaveBeenCalled();

    brain.signedIn('u1');
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith({
      answers: { niches: ['Tech & Business', 'Plant care'], pillars: ['Side hustles'], goal: 'Grow my followers', tone: 'Bold, Funny', english: 'uk' },
    });
  });

  it('are sent once: not again on the next session event or the next app start', async () => {
    const s = setup();
    s.brain.save(onboarding);
    s.brain.signedIn('u1');
    await s.brain.settled();
    s.brain.signedIn('u1');
    await s.brain.settled();
    const restarted = s.make();
    restarted.signedIn('u1');
    await restarted.settled();
    expect(s.api.put).toHaveBeenCalledTimes(1);
    expect(restarted.get().niches).toEqual(['tech', 'Plant care']);
  });

  it('survive the app closing before sign-up is finished', async () => {
    const s = setup();
    s.brain.save(onboarding);
    await s.brain.settled();
    const restarted = s.make();
    restarted.signedOut(); // the app starts with nobody signed in
    restarted.signedIn('u1');
    await restarted.settled();
    expect(s.api.put).toHaveBeenCalledTimes(1);
  });

  it('never replace what the account already has', async () => {
    const { brain, api } = setup({ server: view(saved) });
    brain.save(onboarding);
    brain.signedIn('u1');
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    expect(brain.get()).toMatchObject({ niches: ['food'], topics: ['Baking'], goal: 'consistent', voices: ['calm'] });
  });

  it('wait for the creator to agree to AI', async () => {
    const { brain, api, allowed } = setup({ ai: false });
    brain.save(onboarding);
    brain.signedIn('u1');
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    allowed.ai = true;
    brain.sync();
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1);
  });
});

describe('one creator never gets another one’s answers', () => {
  it('signing out clears them from the device', async () => {
    const { brain, api, disk } = setup();
    brain.save(onboarding);
    brain.signedIn('u1');
    await brain.settled();
    brain.signedOut();
    expect(brain.get()).toMatchObject({ niches: [], topics: [], goal: null, voices: [], learn: null });
    await brain.settled();
    expect(disk.value).not.toContain('Plant care');
    api.get.mockResolvedValue(view());
    brain.signedIn('u2');
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1); // u1's only
  });

  it('a different account on the same device starts empty even without a sign-out', async () => {
    const { brain, api } = setup({ saved: { ...onboarding, owner: 'u1', edited: ['niches'] } });
    brain.signedIn('u2');
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    expect(brain.get().niches).toEqual([]);
  });

  it('an answer that arrives after sign-out is dropped', async () => {
    const { brain, api } = setup();
    let reply: (v: BrainView) => void = () => {};
    api.get.mockImplementationOnce(() => new Promise((r) => (reply = r)));
    brain.signedIn('u1');
    await new Promise((r) => setTimeout(r, 0));
    brain.signedOut();
    reply(view(saved));
    await brain.settled();
    expect(brain.get().niches).toEqual([]);
  });

  it('the next person’s answers are still loaded when the last person’s request was in flight', async () => {
    const { brain, api } = setup({ server: view(saved) });
    let reply: (v: BrainView) => void = () => {};
    api.get.mockImplementationOnce(() => new Promise((r) => (reply = r)));
    brain.signedIn('u1');
    await new Promise((r) => setTimeout(r, 0));
    brain.signedOut();
    brain.signedIn('u2');
    reply(view({ niches: ['Comedy'], english: 'uk' }));
    await brain.settled();
    expect(brain.get().niches).toEqual(['food']);
  });
});

describe('changes made while signed in', () => {
  it('keep the answers the app does not ask for', async () => {
    const { brain, api } = setup({ server: view(saved) });
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ niches: ['fitness'] });
    await brain.settled();
    expect(api.put).toHaveBeenCalledWith({ answers: { ...saved, niches: ['Fitness'] } });
  });

  it('keep a goal and tone the app has no button for', async () => {
    const own = { ...saved, goal: 'Sell my cookbook', tone: 'Dry wit' };
    const { brain, api } = setup({ server: view(own) });
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ niches: ['food', 'fitness'] });
    await brain.settled();
    expect(api.put).toHaveBeenCalledWith({ answers: { ...own, niches: ['Food', 'Fitness'] } });
  });

  it('are kept and sent later when the network fails', async () => {
    const s = setup();
    s.brain.signedIn('u1');
    await s.brain.settled();
    s.api.put.mockRejectedValueOnce(new Error('offline'));
    s.brain.save(onboarding);
    await s.brain.settled();
    expect(s.brain.get().edited).not.toEqual([]);
    const restarted = s.make();
    restarted.signedIn('u1');
    await restarted.settled();
    expect(s.api.put).toHaveBeenCalledTimes(2);
    expect(restarted.get().edited).toEqual([]);
  });

  it('are not sent for ever when the backend refuses them', async () => {
    const { brain, api } = setup();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    brain.signedIn('u1');
    api.put.mockRejectedValue(new ApiError(400, { error: 'niches: 1 to 3 required' }));
    brain.save(onboarding);
    await brain.settled();
    brain.sync();
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('answers given over two steps are sent once', async () => {
    const { brain, api } = setup();
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ niches: ['food'] }, { later: true });
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    brain.save({ topics: ['Baking'], goal: 'grow', voices: ['calm'] });
    brain.sync(); // leaving the questions
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it('a change made while another is being sent is sent too', async () => {
    const { brain, api } = setup();
    brain.signedIn('u1');
    await brain.settled();
    let done: () => void = () => {};
    api.put.mockImplementationOnce(() => new Promise((r) => (done = () => r({}))));
    brain.save({ niches: ['food'] });
    await new Promise((r) => setTimeout(r, 0));
    brain.save({ niches: ['music'] });
    done();
    await brain.settled();
    expect(api.put.mock.calls.map(([b]) => b.answers.niches)).toEqual([['Food'], ['Music & Dance']]);
    expect(brain.get().edited).toEqual([]);
  });
});

describe('only what was changed here is changed there', () => {
  it('a change made before the account’s answers load does not bring the sign-up answers with it', async () => {
    const { brain, api } = setup({ server: view(saved) });
    api.get.mockRejectedValueOnce(new Error('offline'));
    brain.save(onboarding);
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ learn: false });
    await brain.settled();
    expect(api.put).toHaveBeenCalledWith({ answers: saved, learnFromPosts: false });
    expect(brain.get()).toMatchObject({ niches: ['food'], goal: 'consistent' });
  });

  it('answers changed on the web are not put back by an older phone', async () => {
    const { brain, api, server } = setup({ server: view(saved) });
    brain.signedIn('u1');
    await brain.settled();
    server.view = view({ ...saved, niches: ['Comedy'], goal: 'Grow my followers' });
    brain.save({ learn: false });
    await brain.settled();
    expect(api.put).toHaveBeenCalledWith({ answers: { ...saved, niches: ['Comedy'], goal: 'Grow my followers' }, learnFromPosts: false });
    expect(brain.get()).toMatchObject({ niches: ['comedy'], goal: 'grow' });
  });

  it('agreeing to AI later does not send a switch that was already sent', async () => {
    const { brain, api, allowed } = setup({ server: view(saved), ai: false });
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ learn: false });
    await brain.settled();
    allowed.ai = true;
    brain.sync();
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1);
  });

  it('forgetting a creator also forgets their yes to AI; starting signed out does not', async () => {
    const { brain, onForget } = setup();
    brain.save(onboarding);
    brain.signedOut();
    await brain.settled();
    expect(onForget).not.toHaveBeenCalled();
    brain.signedIn('u1');
    await brain.settled();
    brain.signedOut();
    expect(onForget).toHaveBeenCalledTimes(1);
  });
});

describe('learning from posts', () => {
  it('switching it off is sent', async () => {
    const { brain, api } = setup({ server: view(saved) });
    brain.signedIn('u1');
    await brain.settled();
    expect(brain.get().learn).toBe(true);
    brain.save({ learn: false });
    await brain.settled();
    expect(api.put).toHaveBeenCalledWith({ answers: saved, learnFromPosts: false });
  });

  it('switching it off still works after AI is switched off, and sends nothing new', async () => {
    const { brain, api } = setup({ server: view(saved), ai: false });
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ niches: ['music'], learn: false });
    await brain.settled();
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith({ answers: saved, learnFromPosts: false });
    expect(brain.get().edited).toEqual(['niches']); // the new niche waits for a yes; the switch is done
  });

  it('switched off before there are any answers, it is kept for the first save', async () => {
    const { brain, api } = setup();
    brain.signedIn('u1');
    brain.save({ learn: false });
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    brain.save(onboarding);
    await brain.settled();
    expect(api.put.mock.calls[0][0]).toMatchObject({ learnFromPosts: false });
  });
});

describe('who still needs to teach Jarvis', () => {
  it('only a signed-in creator we know has no niches', async () => {
    const { brain } = setup();
    expect(brain.needsSetup()).toBe(false);
    brain.signedIn('u1');
    expect(brain.needsSetup()).toBe(false); // not known yet
    await brain.settled();
    expect(brain.needsSetup()).toBe(true);
    brain.save(onboarding);
    expect(brain.needsSetup()).toBe(false);
  });

  it('nobody, when the backend could not be asked', async () => {
    const { brain, api } = setup();
    api.get.mockRejectedValue(new Error('offline'));
    brain.signedIn('u1');
    await brain.settled();
    expect(brain.needsSetup()).toBe(false);
  });

  it('answers saved by the released app (no niches) are kept as a head start', async () => {
    const { brain, api } = setup({ saved: { topics: ['Skits'], goal: 'earn', voices: ['hype'] } });
    brain.signedIn('u1');
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    expect(brain.needsSetup()).toBe(true);
    expect(brain.get()).toMatchObject({ topics: ['Skits'], goal: 'earn', voices: ['hype'] });
  });
});

it('stays inside the backend’s limits', async () => {
  const { brain, api } = setup();
  brain.signedIn('u1');
  brain.save({ niches: ['x'.repeat(90), 'food', 'food', 'music', 'tech'], topics: Array.from({ length: 9 }, (_, i) => `${i}`.repeat(80)), goal: null, voices: [] });
  await brain.settled();
  const { answers } = api.put.mock.calls[0][0];
  expect(answers.niches).toEqual(['x'.repeat(40), 'Food', 'Music & Dance']);
  expect(answers.pillars).toHaveLength(5);
  answers.pillars!.forEach((p) => expect(p.length).toBeLessThanOrEqual(60));
});

describe('with a backend that takes the switches on their own', () => {
  const known = (over: Partial<BrainView> = {}): BrainView => ({ answers: saved, learnFromPosts: true, aiPaused: false, ...over });

  it('the learning switch goes alone, so nothing is rebuilt', async () => {
    const { brain, api } = setup({ server: known(), ai: false });
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ learn: false });
    await brain.settled();
    expect(api.patch).toHaveBeenCalledWith({ learnFromPosts: false });
    expect(api.put).not.toHaveBeenCalled();
    expect(brain.get().edited).toEqual([]);
  });

  it('switching AI off, and on again, reaches the account', async () => {
    const { brain, api, allowed } = setup({ server: known() });
    brain.signedIn('u1');
    await brain.settled();
    expect(api.patch).not.toHaveBeenCalled();
    allowed.ai = false;
    brain.aiChosen(false);
    await brain.settled();
    expect(api.patch).toHaveBeenLastCalledWith({ aiPaused: true });
    allowed.ai = true;
    brain.aiChosen(true);
    await brain.settled();
    expect(api.patch).toHaveBeenLastCalledWith({ aiPaused: false });
  });

  it('not asked yet is not a no', async () => {
    const { brain, api } = setup({ server: known(), ai: false });
    brain.signedIn('u1');
    await brain.settled();
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('a failure there does not hold back anything else, and is tried at the next start', async () => {
    const s = setup({ server: known() });
    s.api.patch.mockRejectedValueOnce(new Error('503'));
    s.brain.signedIn('u1');
    s.brain.aiChosen(false);
    await s.brain.settled();
    expect(s.brain.get().niches).toEqual(['food']);
    const restarted = s.make();
    restarted.signedIn('u1');
    await restarted.settled();
    expect(s.api.patch).toHaveBeenCalledTimes(2);
    expect(restarted.get().aiPaused).toBeNull();
  });

  it('what this device remembers never undoes a choice made on another one', async () => {
    for (const ai of [true, false]) {
      const { brain, api } = setup({ server: known({ aiPaused: ai }), ai });
      brain.signedIn('u1');
      await brain.settled();
      expect(api.patch).not.toHaveBeenCalled();
    }
  });

  it('after a no, switching learning off never makes the backend build anything', async () => {
    const { brain, api } = setup({ server: known({ aiPaused: true }), ai: false });
    brain.signedIn('u1');
    await brain.settled();
    brain.save({ niches: ['music'] });
    brain.save({ learn: false });
    await brain.settled();
    expect(api.put).not.toHaveBeenCalled();
    expect(api.patch).toHaveBeenCalledWith({ learnFromPosts: false });
    expect(brain.get().edited).toEqual(['niches']);
  });

  it('a no given just before signing out still arrives', async () => {
    const { brain, api } = setup({ server: known() });
    brain.signedIn('u1');
    await brain.settled();
    brain.aiChosen(false);
    await brain.finishAiChoice();
    brain.signedOut();
    expect(api.patch).toHaveBeenCalledWith({ aiPaused: true });
  });
});
