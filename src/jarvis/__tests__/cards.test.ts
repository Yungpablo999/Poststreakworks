jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../mascot/mascot', () => ({ express: jest.fn(), react: jest.fn() }));
const mockCheckInSaved = jest.fn();
jest.mock('../../api/streak', () => ({ checkInAndSync: jest.fn(), refreshStreak: jest.fn(), checkInSaved: () => mockCheckInSaved() }));
const mockQueue: { posts: unknown[] } = { posts: [] };
jest.mock('../../api/queue', () => ({ ...jest.requireActual('../../api/queueMapping'), getQueueState: () => mockQueue, refreshQueue: async () => {} }));
const mockSave = jest.fn();
const mockRefresh = jest.fn();
jest.mock('../../hooks/useDrafts', () => ({ draftsStore: { save: (...a: unknown[]) => mockSave(...a), refresh: () => mockRefresh() } }));
const mockSchedule = jest.fn();
jest.mock('../../api/posts', () => ({ ...jest.requireActual('../../api/posts'), schedulePost: (...a: unknown[]) => mockSchedule(...a) }));
const mockChats = { list: jest.fn(), open: jest.fn(), remove: jest.fn() };
jest.mock('../../api/jarvis', () => ({ ...jest.requireActual('../../api/jarvis'), jarvisChatsApi: { list: () => mockChats.list(), open: (id: string) => mockChats.open(id), remove: (id: string) => mockChats.remove(id) } }));
jest.mock('../../config/consent', () => ({ withAIConsent: (f: () => void) => f() }));
jest.mock('../../api/ai', () => ({ ...jest.requireActual('../../api/ai'), askJarvis: jest.fn() }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }));

import { askJarvis, JarvisStoppedError } from '../../api/ai';
import { createEventReader, type JarvisCard, type JarvisEvent } from '../../api/jarvis';
import * as chat from '../chat';

const { askJarvis: realAsk } = jest.requireActual('../../api/ai') as typeof import('../../api/ai');
const askMock = askJarvis as jest.Mock;
const state = () => chat.useJarvisChat();
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const POST: JarvisCard = { kind: 'post', platform: 'linkedin', text: 'My first line\n\nMore', hashtags: ['#gym'] };
const PLAN: JarvisCard = { kind: 'schedule', platform: 'linkedin', text: 'Hello', scheduledAt: '2099-01-02T18:00:00.000Z' };
const row = (id: string) => ({ id, title: id, created_at: '2026-12-29T10:00:00Z', updated_at: '2026-12-29T10:00:00Z' });

beforeEach(() => {
  jest.clearAllMocks();
  askMock.mockReset();
  chat.forgetJarvis();
  mockChats.list.mockResolvedValue([]);
});

describe('reading the event stream', () => {
  it('puts lines back together however they are cut, and skips what it does not know', () => {
    const got: JarvisEvent[] = [];
    const r = createEventReader((e) => got.push(e));
    const all = `${JSON.stringify({ type: 'text', text: 'Hé\nllo' })}\nnot json\n${JSON.stringify({ type: 'card', card: { kind: 'hologram' } })}\n${JSON.stringify({ type: 'new-thing' })}\n${JSON.stringify({ type: 'done', saved: true })}`;
    for (const ch of all) r.push(ch);
    r.end();
    expect(got).toEqual([{ type: 'text', text: 'Hé\nllo' }, { type: 'done', saved: true }]);
  });

  const respond = (body: string, type: string) => ({ authFetch: jest.fn(async () => ({ ok: true, status: 200, headers: { get: () => type }, text: async () => body })) as never });
  it('asks for cards, and reads them', async () => {
    const deps = respond([{ type: 'chat', id: 'c1', title: 'T' }, { type: 'text', text: 'Here.' }, { type: 'card', card: POST }, { type: 'done', saved: true }].map((e) => JSON.stringify(e)).join('\n'), 'application/x-ndjson; charset=utf-8');
    const onCard = jest.fn();
    const onChat = jest.fn();
    expect(await realAsk('hi', [], { onCard, onChat, chatId: 'c0' }, deps)).toBe('Here.');
    expect(onCard).toHaveBeenCalledWith(POST);
    expect(onChat).toHaveBeenCalledWith({ id: 'c1', title: 'T' });
    expect((deps as unknown as { authFetch: jest.Mock }).authFetch.mock.calls[0][1].body).toMatchObject({ format: 'cards', chatId: 'c0' });
  });
  it('still understands a backend that answers in plain text', async () => {
    expect(await realAsk('hi', [], {}, respond('Just words', 'text/plain'))).toBe('Just words');
  });
  it('a reply that stopped half way is an error, after what came', async () => {
    const onText = jest.fn();
    await expect(realAsk('hi', [], { onText }, respond('{"type":"text","text":"Half"}\n{"type":"error","message":"Stopped."}', 'application/x-ndjson'))).rejects.toThrow('Stopped.');
    expect(onText).toHaveBeenCalledWith('Half');
  });
});

describe('cards in the chat', () => {
  it('a reply can be cards alone, and the next message goes to the same saved chat', async () => {
    askMock.mockImplementationOnce(async (_q, _h, o) => { o.onChat({ id: 'c1', title: 'T' }); o.onWorking('show_post'); o.onCard(POST); return ''; });
    chat.ask('write a post');
    await flush();
    expect(state().messages.at(-1)).toMatchObject({ from: 'jarvis', cards: [POST] });
    expect(state().messages.at(-1)!.tasks).toBeUndefined();
    expect(state()).toMatchObject({ thinking: false, working: null, chatId: 'c1' });
    askMock.mockResolvedValueOnce('ok');
    chat.ask('make it funnier');
    await flush();
    expect(askMock.mock.calls[1][2].chatId).toBe('c1');
    expect(askMock.mock.calls[1][1][1].content).toContain('My first line');
  });
  it('keeps cards that arrived before the reply stopped', async () => {
    askMock.mockImplementationOnce(async (_q, _h, o) => { o.onCard(POST); throw new JarvisStoppedError('Stopped.'); });
    chat.ask('x');
    await flush();
    expect(state().messages.slice(-2)).toMatchObject([{ cards: [POST] }, { text: 'Stopped.', chips: ['Try again'] }]);
  });
  it('start a post carries the whole caption and its hashtags', () => {
    const edit = chat.cardTasks(POST, 'k')[0];
    expect(edit.job).toEqual({ kind: 'compose', title: 'My first line', caption: 'My first line\n\nMore', tags: ['#gym'], platform: 'linkedin' });
  });
});

describe('jobs that really happen', () => {
  const go = () => chat.cardTasks(PLAN, 'k')[0];
  const ok = { outcomes: [], succeeded: ['linkedin'], failed: [], allOk: true, anyOk: true, signedOut: false };
  it('nothing is scheduled until the tap, and a double tap schedules once', async () => {
    mockSchedule.mockResolvedValue(ok);
    const task = go();
    expect(mockSchedule).not.toHaveBeenCalled();
    chat.runTask(task);
    chat.runTask(task);
    expect(state().tasks[task.id]).toBe('working');
    await flush();
    chat.runTask(task);
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0]).toEqual({ content: 'Hello', platforms: ['linkedin'], scheduledAt: new Date(PLAN.kind === 'schedule' ? PLAN.scheduledAt : 0) });
    expect(state().tasks[task.id]).toBe('done');
  });
  it('a failed one never says done: it says why and can be tapped again', async () => {
    mockSchedule.mockResolvedValueOnce({ ...ok, allOk: false, anyOk: false, succeeded: [], failed: [{ platform: 'linkedin', message: 'Reconnect LinkedIn.' }] });
    const task = go();
    chat.runTask(task);
    await flush();
    expect(state().tasks[task.id]).toBe('idle');
    expect(state().taskErrors[task.id]).toBe('Reconnect LinkedIn.');
    mockSchedule.mockResolvedValueOnce(ok);
    chat.runTask(task);
    await flush();
    expect(state().tasks[task.id]).toBe('done');
    expect(state().taskErrors[task.id]).toBeUndefined();
  });
  it('a check-in from the chat says done only when it saved', async () => {
    const task = chat.tasksFor('check me in', 'Sure')[0];
    mockCheckInSaved.mockResolvedValueOnce({ ok: false, error: "Didn't save." });
    chat.runTask(task);
    await flush();
    expect(state().tasks[task.id]).toBe('idle');
    expect(state().taskErrors[task.id]).toBe("Didn't save.");
    mockCheckInSaved.mockResolvedValueOnce({ ok: true });
    chat.runTask(task);
    await flush();
    expect(state().tasks[task.id]).toBe('done');
  });
  it('saving goes to the real drafts', async () => {
    mockSave.mockResolvedValue({ ok: true });
    chat.runTask(chat.cardTasks(POST, 'k')[1]);
    await flush();
    expect(mockSave).toHaveBeenCalledWith({ content: 'My first line\n\nMore\n\n#gym', platforms: ['linkedin'] });
  });
});

describe('saved chats', () => {
  const saved = { chat: row('c1'), messages: [{ id: 'm1', role: 'user', content: 'hi', cards: [], created_at: '' }, { id: 'm2', role: 'assistant', content: '', cards: [POST, { kind: 'hologram' }], created_at: '' }] };
  it('opening the chat carries on from the last one', async () => {
    mockChats.list.mockResolvedValue([row('c1')]);
    mockChats.open.mockResolvedValue(saved);
    chat.openJarvis();
    await flush();
    expect(state().chatId).toBe('c1');
    expect(state().messages.map((m) => [m.id, m.cards])).toEqual([['intro', undefined], ['m1', undefined], ['m2', [POST]]]);
  });
  it('a question typed while it loads is never replaced', async () => {
    let list!: (v: unknown) => void;
    mockChats.list.mockReturnValue(new Promise((r) => (list = r)));
    askMock.mockResolvedValue('Answer');
    chat.openJarvis();
    chat.ask('mine');
    list([row('c1')]);
    await flush();
    expect(mockChats.open).not.toHaveBeenCalled();
    expect(state().messages.at(-1)!.text).toBe('Answer');
  });
  it('a question sent while the last chat itself loads stays on screen', async () => {
    let open!: (v: unknown) => void;
    mockChats.list.mockResolvedValue([row('c1')]);
    mockChats.open.mockReturnValue(new Promise((r) => (open = r)));
    askMock.mockResolvedValue('Answer');
    chat.openJarvis();
    await flush();
    chat.ask('mine');
    open(saved);
    await flush();
    expect(state().messages.map((m) => m.text).slice(1)).toEqual(['mine', 'Answer']);
    expect(state().chatId).toBeNull();
    expect(state().history.loading).toBe(false);
  });
  it('a post already scheduled from a reopened chat cannot be scheduled again', async () => {
    mockQueue.posts = [{ status: 'scheduled', platform: 'linkedin', title: 'Hello', at: Date.parse('2099-01-02T18:00:00.000Z') }];
    mockChats.open.mockResolvedValue({ chat: row('c1'), messages: [{ id: 'm2', role: 'assistant', content: '', cards: [PLAN], created_at: '' }] });
    await chat.openSavedChat('c1');
    await flush();
    expect(state().tasks['m2-0-go']).toBe('done');
    chat.runTask(chat.cardTasks(PLAN, 'm2-0')[0]);
    expect(mockSchedule).not.toHaveBeenCalled();
    mockQueue.posts = [];
  });
  it('an older backend without saved chats says so, once, without a retry loop', async () => {
    mockChats.list.mockRejectedValue(Object.assign(new Error('404'), { status: 404 }));
    chat.toggleHistory(true);
    await flush();
    expect(state().history.error).toMatch(/aren't available yet/);
  });
  it('trying again after a failed answer carries on in the same saved chat', async () => {
    askMock.mockRejectedValueOnce(Object.assign(new Error('502'), { status: 502, body: { chatId: 'c9' } }));
    chat.ask('hello');
    await flush();
    expect(state().chatId).toBe('c9');
  });
  it('signing out forgets everything', async () => {
    mockChats.list.mockResolvedValue([row('c1')]);
    mockChats.open.mockResolvedValue(saved);
    chat.openJarvis();
    await flush();
    chat.forgetJarvis();
    expect(state()).toMatchObject({ open: false, chatId: null, history: { chats: [] } });
    expect(state().messages).toHaveLength(1);
  });
  it('a chat stays in the list when deleting it fails', async () => {
    mockChats.list.mockResolvedValue([row('c1'), row('c2')]);
    chat.toggleHistory(true);
    await flush();
    mockChats.remove.mockRejectedValueOnce(new Error('offline'));
    await chat.deleteSavedChat('c1');
    expect(state().history.chats).toHaveLength(2);
    expect(state().history.error).toMatch(/Couldn't delete/);
    mockChats.remove.mockResolvedValueOnce(undefined);
    await chat.deleteSavedChat('c1');
    expect(state().history.chats.map((c) => c.id)).toEqual(['c2']);
  });
});
