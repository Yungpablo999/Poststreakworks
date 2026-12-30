// Jarvis chat: you ask Jarvis (the brains), and when there's a job to do he
// hands it to Ghost (the mascot), who goes and does it in the app.
//
// Jarvis answers from the real backend (POST /api/agent, streamed; see src/api/ai.ts).
// Ghost's jobs (copy, start a post, open a page) are offered next to the answer.
//
// Plain TypeScript store so the launcher, the panel and App.tsx share it.

import { useSyncExternalStore } from 'react';
import * as Clipboard from 'expo-clipboard';
import { checkInAndSync, checkInSaved, refreshStreak } from '../api/streak';
import { saveDraft, type FeedIdea, type Persona } from '../data';
import { AI_MESSAGES, askJarvis, describeAiError, isSignedOutError, type AgentTurn } from '../api/ai';
import { express, react } from '../mascot/mascot';
import { withAIConsent } from '../config/consent';
import { isHiddenPlace } from '../navigation/appNav';
import { isKnownCard, jarvisChatsApi, postText, scriptText, type JarvisCard, type SavedChat, type SavedMessage } from '../api/jarvis';
import { labelFor } from '../api/posts';

// ─── Ghost's jobs ───────────────────────────────────────────────────────────
/** Pages Ghost can take you to. App.tsx decides how to get there. */
export type GhostPlace =
  | 'create'
  | 'schedule'
  | 'growth'
  | 'repurpose'
  | 'hook-studio'
  | 'voice-studio'
  | 'quests'
  | 'challenge'
  | 'jarvis-pro'
  | 'accounts'
  /** The questions Jarvis learns the creator from */
  | 'teach';

export type GhostJob =
  | { kind: 'compose'; title: string; caption?: string; tags?: string[]; platform?: string }
  /** Saves to the creator's real drafts */
  | { kind: 'saveText'; text: string; platforms?: string[] }
  /** Only ever run by the creator's own tap */
  | { kind: 'schedule'; text: string; platform: string; scheduledAt: string }
  | { kind: 'draft'; title: string; format: string }
  | { kind: 'open'; place: GhostPlace }
  | { kind: 'copy'; text: string }
  | { kind: 'checkIn' };

export interface GhostTask {
  id: string;
  /** What you tap, e.g. "Ghost, save it to drafts" */
  label: string;
  /** What Ghost says when it's done, e.g. "Saved to your drafts" */
  done: string;
  job: GhostJob;
}

export interface ChatMessage {
  id: string;
  from: 'me' | 'jarvis';
  text: string;
  ideas?: FeedIdea[];
  /** A caption Jarvis wrote, shown in its own box */
  caption?: string;
  /** Short lines shown as a list (hooks, tips) */
  list?: string[];
  tasks?: GhostTask[];
  /** Finished work and jobs from Jarvis, shown under the words */
  cards?: JarvisCard[];
  /** Follow-up questions you can tap to ask */
  chips?: string[];
}

export type TaskStatus = 'idle' | 'working' | 'done';

type ChatState = {
  open: boolean;
  thinking: boolean;
  messages: ChatMessage[];
  tasks: Record<string, TaskStatus>;
  /** What a job that didn't work said, by task id (the button can be tapped again) */
  taskErrors: Record<string, string>;
  /** The saved chat these messages belong to; null: not saved (yet) */
  chatId: string | null;
  /** The tool Jarvis is using right now */
  working: string | null;
  history: { open: boolean; loading: boolean; chats: SavedChat[]; error: string | null };
};

const NO_HISTORY: ChatState['history'] = { open: false, loading: false, chats: [], error: null };

const START_CHIPS = ['Give me post ideas', 'Write me a caption', 'When should I post?', 'How do I grow?'];

const INTRO: ChatMessage = {
  id: 'intro',
  from: 'jarvis',
  text: 'Hi, I’m Jarvis. Ask me for ideas, captions, hooks or when to post. When there’s a job to do, I’ll send Ghost to do it for you.',
  chips: START_CHIPS,
};

let state: ChatState = { open: false, thinking: false, messages: [INTRO], tasks: {}, taskErrors: {}, chatId: null, working: null, history: NO_HISTORY };
const listeners = new Set<() => void>();
function set(next: Partial<ChatState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => state;
export function useJarvisChat() {
  return useSyncExternalStore(subscribe, get, get);
}

export function openJarvis(question?: string) {
  // Jarvis is AI: ask for consent the first time (see config/consent)
  withAIConsent(() => {
    set({ open: true });
    if (question) ask(question);
    else void resumeLastChat();
  });
}
export function closeJarvis() {
  set({ open: false });
}

// What Jarvis knows about you (App.tsx keeps it up to date)
let ctx: { persona: Persona; niches: string[]; platforms: string[] } = { persona: 'new', niches: [], platforms: [] };
export function setJarvisContext(next: typeof ctx) {
  ctx = next;
}

// How Ghost gets around the app (App.tsx sets this up)
let hands: { open: (place: GhostPlace) => void; compose: (title: string, ready?: { caption?: string; tags?: string[]; platform?: string }) => void } | null = null;
export function setGhostHands(h: typeof hands) {
  hands = h;
}

/** "Teach me about you": closes the chat and opens the questions */
export function openTeachJarvis() {
  closeJarvis();
  hands?.open('teach');
}

// ─── Asking ─────────────────────────────────────────────────────────────────
let seq = 0;
const nid = (p: string) => `${p}-${Date.now()}-${++seq}`;
let lastTopic: string | null = null;

/** Bumps on reset so an answer that arrives after "start over" is dropped */
let run = 0;
let lastQuestion: string | null = null;
const RETRY = 'Try again';

/** The conversation so far as the agent route wants it (the intro isn't part of it) */
function historyForAgent(): AgentTurn[] {
  return state.messages
    .filter((m) => m.id !== INTRO.id)
    .map((m) => ({ role: m.from === 'me' ? ('user' as const) : ('assistant' as const), content: [m.text, ...(m.cards ?? []).map(cardAsText)].filter((t) => t.trim()).join('\n\n') }))
    .filter((t) => t.content);
}

/** What a card says, for "make it funnier" in a chat that isn't saved, and for copy and report */
export function cardAsText(c: JarvisCard): string {
  switch (c.kind) {
    case 'ideas': return c.ideas.map((i) => `${i.title}\n${i.hook}`).join('\n\n');
    case 'hooks': return c.hooks.join('\n');
    case 'post': return postText(c);
    case 'script': return scriptText(c);
    case 'draft':
    case 'schedule': return c.text;
    default: return '';
  }
}

export function ask(raw: string) {
  let q = raw.trim();
  if (q === RETRY && lastQuestion) q = lastQuestion;
  if (!q || state.thinking) return;
  lastQuestion = q;
  const history = historyForAgent();
  const mine = run;
  const replyId = nid('j');
  let started = false;
  let text = '';
  let cards: JarvisCard[] = [];
  set({ messages: [...state.messages, { id: nid('me'), from: 'me', text: q }], thinking: true, working: null, history: { ...state.history, open: false } });

  const show = (extra: Partial<ChatMessage> = {}, last = false) => {
    if (mine !== run) return;
    const reply: ChatMessage = { id: replyId, from: 'jarvis', text, ...(cards.length > 0 ? { cards } : {}), ...extra };
    const messages = started ? state.messages.map((m) => (m.id === replyId ? reply : m)) : [...state.messages, reply];
    started = true;
    // Words that only introduce a search or a card must not look like the whole answer
    set({ messages, thinking: !last && state.working !== null, ...(last ? { working: null } : {}) });
  };

  askJarvis(q, history, {
    chatId: state.chatId,
    onText: (t) => {
      text = t;
      if (mine === run && state.working) set({ working: null });
      show();
    },
    onCard: (card) => {
      cards = [...cards, card];
      if (mine === run) set({ working: null });
      show();
      if (card.kind === 'draft') refreshDrafts();
      if (card.kind === 'checkin') void refreshStreak();
    },
    onWorking: (tool) => {
      if (mine === run) set({ thinking: true, working: tool });
    },
    onChat: (chat) => {
      if (mine === run) set({ chatId: chat.id });
    },
  })
    .then((reply) => {
      const topic = topicOf(q);
      if (topic && mine === run) lastTopic = topic;
      text = reply;
      // Cards carry their own buttons; the guessed ones are for a plain-text answer
      show({ ...(cards.length > 0 ? {} : { tasks: tasksFor(q, reply) }), chips: chipsFor(q) }, true);
    })
    .catch((e) => {
      if (mine !== run) return;
      const problem = isSignedOutError(e) ? AI_MESSAGES.signedOut : describeAiError(e);
      // The saved chat was deleted (on another phone, say): the next message starts a new one
      if (statusOf(e) === 404) set({ chatId: null });
      // The answer failed but the question is saved: "Try again" belongs in the same chat
      const kept = ((e as { body?: { chatId?: unknown } | null } | null)?.body)?.chatId;
      if (typeof kept === 'string') set({ chatId: kept });
      // Keep what streamed in before the failure; the error goes in its own message
      started = false;
      const keep = state.messages.filter((m) => !(m.id === replyId && !m.text.trim() && !m.cards?.length));
      set({ messages: [...keep, { id: nid('j'), from: 'jarvis', text: problem, chips: [RETRY] }], thinking: false, working: null });
    });
}

/** A Jarvis reply as one piece of text: the answer, its list as bullets, then the caption */
export function replyText(m: Pick<ChatMessage, 'text' | 'list' | 'caption' | 'cards'>): string {
  const list = (m.list ?? []).map((line) => `- ${line}`).join('\n');
  return [m.text, list, m.caption ?? '', ...(m.cards ?? []).map(cardAsText)].filter(Boolean).join('\n\n');
}

/** Start a new chat. The last one stays in the saved list. */
export function resetJarvis() {
  run++;
  lastTopic = null;
  lastQuestion = null;
  set({ messages: [INTRO], tasks: {}, taskErrors: {}, thinking: false, working: null, chatId: null, history: { ...state.history, open: false } });
}

/** Sign-out, or moving to another creator: the next one must not see this one's chats */
export function forgetJarvis() {
  resetJarvis();
  resumed = false;
  set({ open: false, history: NO_HISTORY });
}

// ─── Saved chats ────────────────────────────────────────────────────────────
let resumed = false;
const HISTORY_ERROR = "Couldn't load your chats. Try again.";
const HISTORY_NOT_YET = "Saved chats aren't available yet.";
const statusOf = (e: unknown) => (e as { status?: number } | null)?.status;

const fromSaved = (m: SavedMessage): ChatMessage => ({ id: m.id, from: m.role === 'user' ? 'me' : 'jarvis', text: m.content, ...(m.cards?.length ? { cards: m.cards.filter(isKnownCard) } : {}) });

async function loadChats(): Promise<SavedChat[] | null> {
  const mine = run;
  set({ history: { ...state.history, loading: true, error: null } });
  try {
    const chats = await jarvisChatsApi.list();
    if (mine === run) set({ history: { ...state.history, chats, loading: false } });
    return chats;
  } catch (e) {
    // A backend without saved chats yet: nothing to try again
    const notYet = statusOf(e) === 404 || statusOf(e) === 503;
    if (mine === run) set({ history: { ...state.history, loading: false, error: notYet ? HISTORY_NOT_YET : HISTORY_ERROR } });
    return notYet ? [] : null;
  }
}

/** The first time the chat opens, it carries on from the last one. Anything typed meanwhile wins. */
async function resumeLastChat() {
  if (resumed || state.messages.length > 1) return;
  resumed = true;
  const mine = run;
  const chats = await loadChats();
  if (!chats) resumed = false; // offline: try again next time it opens
  if (mine === run && chats?.[0] && state.messages.length === 1 && !state.thinking) await openSavedChat(chats[0].id);
}

export function toggleHistory(open = !state.history.open) {
  set({ history: { ...state.history, open } });
  if (open) void loadChats();
}

export async function openSavedChat(id: string): Promise<void> {
  const mine = ++run;
  set({ thinking: false, working: null, history: { ...state.history, loading: true, error: null } });
  const before = state.messages;
  try {
    const { messages } = await jarvisChatsApi.open(id);
    if (mine !== run) return;
    if (state.messages !== before) {
      // The creator sent something while this loaded: their question stays on screen
      set({ history: { ...state.history, loading: false } });
      return;
    }
    lastTopic = null;
    lastQuestion = null;
    set({ chatId: id, messages: [INTRO, ...messages.map(fromSaved)], tasks: {}, taskErrors: {}, history: { ...state.history, open: false, loading: false } });
    void markScheduled();
  } catch {
    if (mine === run) set({ history: { ...state.history, loading: false, error: HISTORY_ERROR } });
  }
}

/** A schedule card in a reopened chat whose post is already in the queue shows as done, not as a live button */
async function markScheduled(): Promise<void> {
  const cards = state.messages.flatMap((m) => (m.cards ?? []).flatMap((c, i) => (c.kind === 'schedule' ? [{ id: `${m.id}-${i}-go`, c }] : [])));
  if (cards.length === 0) return;
  const { getQueueState, refreshQueue, titleFromContent } = require('../api/queue') as typeof import('../api/queue');
  await refreshQueue();
  const { posts } = getQueueState();
  const done = cards.filter(({ c }) => posts.some((p) => (p.status === 'scheduled' || p.status === 'posted') && p.platform === c.platform && p.at === Date.parse(c.scheduledAt) && p.title === titleFromContent(c.text)));
  if (done.length > 0) set({ tasks: { ...state.tasks, ...Object.fromEntries(done.map(({ id }) => [id, 'done' as const])) } });
}

export async function deleteSavedChat(id: string): Promise<void> {
  try {
    await jarvisChatsApi.remove(id);
  } catch (e) {
    if (statusOf(e) !== 404) {
      set({ history: { ...state.history, error: "Couldn't delete that chat. Try again." } });
      return;
    }
  }
  set({ history: { ...state.history, chats: state.history.chats.filter((c) => c.id !== id), error: null } });
  if (state.chatId === id) {
    const { open } = state.history;
    resetJarvis();
    set({ history: { ...state.history, open } });
  }
}

// ─── Ghost doing a job ──────────────────────────────────────────────────────
export function runTask(task: GhostTask, opts: { closeAfter?: boolean } = {}) {
  if (state.tasks[task.id] && state.tasks[task.id] !== 'idle') return;
  const { [task.id]: _old, ...taskErrors } = state.taskErrors;
  set({ tasks: { ...state.tasks, [task.id]: 'working' }, taskErrors });
  express('working', 'On it!', 1400);
  if (task.job.kind === 'saveText' || task.job.kind === 'schedule' || task.job.kind === 'checkIn') {
    // These really happen on the backend: "done" only once it says so
    void runSaved(task.job).then((problem) => {
      if (!(task.id in state.tasks)) return; // that chat is no longer on screen
      set({
        tasks: { ...state.tasks, [task.id]: problem ? 'idle' : 'done' },
        ...(problem ? { taskErrors: { ...state.taskErrors, [task.id]: problem } } : {}),
      });
      if (!problem && task.job.kind !== 'checkIn') react('saved');
    });
    return;
  }
  const mine = run;
  setTimeout(() => {
    if (mine !== run) return; // signed out, or on another creator, meanwhile
    const j = task.job;
    switch (j.kind) {
      case 'draft':
        saveDraft({ id: `jarvis-${j.title}`, title: j.title, kind: 'post', format: j.format });
        react('saved');
        break;
      case 'copy':
        Clipboard.setStringAsync(j.text).catch(() => {});
        react('copied');
        break;
      case 'compose':
        express('excited', 'Let’s make it!', 2200, true);
        break;
      case 'open':
        express('happy', 'Here you go!', 2000);
        break;
    }
    set({ tasks: { ...state.tasks, [task.id]: 'done' } });
    // Going somewhere: on phones the chat gets out of the way first
    const goes = j.kind === 'compose' || j.kind === 'open';
    if (goes) {
      if (opts.closeAfter) set({ open: false });
      setTimeout(() => {
        if (j.kind === 'compose') hands?.compose(j.title, j.caption ? { caption: j.caption, tags: j.tags, platform: j.platform } : undefined);
        if (j.kind === 'open') hands?.open(j.place);
      }, opts.closeAfter ? 260 : 0);
    }
  }, 900);
}

/** Resolves to what went wrong, or null when it worked */
async function runSaved(job: Extract<GhostJob, { kind: 'saveText' | 'schedule' | 'checkIn' }>): Promise<string | null> {
  try {
    if (job.kind === 'checkIn') {
      checkInAndSync(ctx.persona); // the mascot cheers from inside; a check-in is not a post day
      const saved = await checkInSaved();
      return saved.ok ? null : saved.error;
    }
    if (job.kind === 'saveText') {
      const { draftsStore } = require('../hooks/useDrafts') as typeof import('../hooks/useDrafts');
      const saved = await draftsStore.save({ content: job.text, platforms: job.platforms ?? [] });
      return saved.ok ? null : saved.message;
    }
    const { describeSummary, schedulePost } = require('../api/posts') as typeof import('../api/posts');
    const summary = await schedulePost({ content: job.text, platforms: [job.platform], scheduledAt: new Date(job.scheduledAt) });
    return summary.allOk ? null : describeSummary(summary, 'Scheduled');
  } catch (e) {
    return e instanceof Error && e.name === 'PostInputError' ? e.message : "That didn't work. Check your connection and try again.";
  }
}

/** Jarvis saved a draft on the backend: show it in the drafts list too */
function refreshDrafts() {
  const { draftsStore } = require('../hooks/useDrafts') as typeof import('../hooks/useDrafts');
  void draftsStore.refresh();
}

/** "Wed 30 Dec, 6:00 pm" on this phone's clock */
export function whenText(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return `${at.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, ${at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

const firstLine = (t: string) => (t.split('\n').map((l) => l.trim()).find(Boolean) ?? 'New post').slice(0, 80);

/** The buttons on a card. Ids come from the message and card, so a button keeps its state while the reply streams. */
export function cardTasks(card: JarvisCard, key: string): GhostTask[] {
  const saved = 'Saved to your drafts';
  switch (card.kind) {
    case 'post': {
      const text = postText(card);
      return [
        { id: `${key}-edit`, label: 'Ghost, open it to edit', done: 'Your post is ready to edit', job: { kind: 'compose', title: firstLine(card.text), caption: card.text, tags: card.hashtags, platform: card.platform } },
        { id: `${key}-save`, label: 'Ghost, save it to drafts', done: saved, job: { kind: 'saveText', text, platforms: [card.platform] } },
      ];
    }
    case 'script':
      return [{ id: `${key}-save`, label: 'Ghost, save the script', done: saved, job: { kind: 'saveText', text: scriptText(card) } }];
    case 'draft':
      return [{ id: `${key}-open`, label: 'Ghost, open it to edit', done: 'Your post is ready to edit', job: { kind: 'compose', title: firstLine(card.text), caption: card.text, platform: card.platforms[0] } }];
    case 'schedule':
      return [
        { id: `${key}-go`, label: `Schedule it for ${whenText(card.scheduledAt)}`, done: `Scheduled on ${labelFor(card.platform)}`, job: { kind: 'schedule', text: card.text, platform: card.platform, scheduledAt: card.scheduledAt } },
        { id: `${key}-edit`, label: 'Change it first', done: 'Your post is ready to edit', job: { kind: 'compose', title: firstLine(card.text), caption: card.text, platform: card.platform } },
      ];
    case 'open':
      return isHiddenPlace(card.place) ? [] : [{ ...openTask(card.place), id: `${key}-open` }];
    default:
      return [];
  }
}

// ─── Jarvis's built-in brain ────────────────────────────────────────────────
const PLACE_NAME: Record<GhostPlace, string> = {
  create: 'Create',
  schedule: 'your Schedule',
  growth: 'Growth',
  repurpose: 'Repurpose',
  'hook-studio': 'Hook Studio',
  'voice-studio': 'Voice Studio',
  quests: 'Quests',
  challenge: 'this week’s challenge',
  'jarvis-pro': 'Pro',
  accounts: 'your accounts',
  teach: 'the questions about you',
};

const openTask = (place: GhostPlace, label?: string): GhostTask => ({
  id: nid('t'),
  label: label ?? `Ghost, open ${PLACE_NAME[place]}`,
  done: place === 'accounts' ? 'Opened your accounts' : `Opened ${PLACE_NAME[place]}`,
  job: { kind: 'open', place },
});

/** "ideas about my morning routine" → "my morning routine" */
function topicOf(q: string): string | null {
  const m = q.match(/\b(?:about|on|for|around|re)\s+(.+)$/i);
  const t = (m ? m[1] : '').replace(/[?.!]+$/, '').trim();
  if (!t || /^(me|it|this|that|today|tiktok|instagram|youtube)$/i.test(t)) return null;
  return t;
}

const has = (q: string, re: RegExp) => re.test(q);

export function ideaTasks(idea: Pick<FeedIdea, 'id' | 'title' | 'hook' | 'format'>): GhostTask[] {
  return [
    { id: `${idea.id}-make`, label: 'Ghost, start this post', done: 'Your post is ready to edit', job: { kind: 'compose', title: idea.title } },
    { id: `${idea.id}-save`, label: 'Ghost, save it to drafts', done: 'Saved to your drafts', job: { kind: 'saveText', text: `${idea.title}\n\n${idea.hook}` } },
  ];
}

const titleCase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Ghost's jobs that fit this question and answer. The answer text comes from Jarvis; these are the
 * buttons next to it: copy it, start a post from it, or open the page it talks about.
 */
export function tasksFor(question: string, reply: string): GhostTask[] {
  const l = question.toLowerCase();
  const tasks: GhostTask[] = [];
  const wroteSomething = has(l, /caption|hook|first line|opening|thread|write|rewrite|funnier|shorter/);
  if (wroteSomething && reply.trim()) {
    tasks.push({ id: nid('t'), label: 'Ghost, copy it', done: 'Copied. Paste it anywhere', job: { kind: 'copy', text: reply.trim() } });
    const topic = topicOf(question) ?? lastTopic;
    if (topic) {
      tasks.push({ id: nid('t'), label: 'Ghost, start a post with it', done: 'Your post is ready to edit', job: { kind: 'compose', title: titleCase(topic) } });
    }
  }
  if (has(l, /check(ed)?( me)?[ -]?in\b|streak/)) {
    tasks.push({ id: nid('t'), label: 'Ghost, check me in for today', done: 'Checked in for today', job: { kind: 'checkIn' } });
  }
  if (has(l, /\bhooks?\b|first line|opening/)) tasks.push(openTask('hook-studio', 'Ghost, open Hook Studio for more'));
  if (has(l, /schedul|calendar|best time|when (should|do|can) i post|plan (my|the|this) week/)) tasks.push(openTask('schedule', 'Ghost, open my schedule'));
  if (has(l, /repurpose|other platforms|cross ?post/)) tasks.push(openTask('repurpose'));
  if (has(l, /grow|followers|views|reach|analytics|algorithm|viral/)) tasks.push(openTask('growth', 'Ghost, show my growth'));
  if (has(l, /voice|narrat|read (it )?(out|aloud)/)) tasks.push(openTask('voice-studio'));
  if (has(l, /challenge|quest|badge/)) tasks.push(openTask('quests', 'Ghost, open Quests'));
  if (has(l, /draft/)) tasks.push(openTask('create', 'Ghost, open my drafts'));
  if (has(l, /connect|accounts?/)) tasks.push(openTask('accounts', 'Ghost, connect my accounts'));
  // Never offer a page that is not in the app (sample-data pages, the Pro page)
  return tasks.filter((t) => t.job.kind !== 'open' || !isHiddenPlace(t.job.place)).slice(0, 3);
}

/** Follow-up questions to tap under an answer */
export function chipsFor(question: string): string[] {
  const l = question.toLowerCase();
  if (has(l, /caption/)) return ['Make it funnier', 'Give me hooks'];
  if (has(l, /hook|first line|opening/)) return ['Write a caption for it'];
  if (has(l, /idea|what (should|do|can) i post|stuck/)) return ['Write a caption for it', 'Give me hooks', 'More ideas'];
  return ['Give me post ideas', 'Give me hooks'];
}
