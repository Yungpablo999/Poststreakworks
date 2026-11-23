// Video Lab + Viral Coach: plans, monthly allowances, add-on packs and the
// sample data the design screens show. Sample data only, no real APIs yet.
//
// Plans decided 17 Nov 2026: Free / Creator $9.99 / Autopilot $19.99 /
// Studio $79.99. In design mode the Pro switch previews Autopilot.

export type PlanId = 'free' | 'creator' | 'autopilot' | 'studio';
export type Persona = 'new' | 'returning';

export interface PlanInfo {
  id: PlanId;
  name: string;
  price: string;
  clipMin: number; // auto-clipping, minutes of long video in
  editMin: number; // AI editing + styled captions, minutes out
  dubMin: number | 'packs';
  avatarMin: number | 'packs';
  coachScans: number; // full post checks a month
  hookTests: number; // Instagram Trial Reels hook tests a month (0 = not included)
  coachLearns: boolean; // learns your hook style from your own results
}

export const PLANS: PlanInfo[] = [
  { id: 'free', name: 'Free', price: '$0', clipMin: 0, editMin: 0, dubMin: 'packs', avatarMin: 'packs', coachScans: 0, hookTests: 0, coachLearns: false },
  { id: 'creator', name: 'Creator', price: '$9.99', clipMin: 30, editMin: 30, dubMin: 'packs', avatarMin: 'packs', coachScans: 60, hookTests: 0, coachLearns: false },
  { id: 'autopilot', name: 'Autopilot', price: '$19.99', clipMin: 90, editMin: 60, dubMin: 5, avatarMin: 'packs', coachScans: 120, hookTests: 20, coachLearns: true },
  { id: 'studio', name: 'Studio', price: '$79.99', clipMin: 300, editMin: 200, dubMin: 20, avatarMin: 5, coachScans: 300, hookTests: 100, coachLearns: true },
];

export const planFor = (tier: 'free' | 'pro'): PlanInfo => PLANS[tier === 'pro' ? 2 : 0];

/** Minutes used this month in the sample data */
export function usage(tier: 'free' | 'pro', persona: Persona) {
  const plan = planFor(tier);
  if (tier === 'free') return { clipUsed: 0, editUsed: 0, dubUsed: 0, scansUsed: 0, testsUsed: 0, plan };
  return persona === 'new'
    ? { clipUsed: 0, editUsed: 0, dubUsed: 0, scansUsed: 0, testsUsed: 0, plan }
    : { clipUsed: 52, editUsed: 23, dubUsed: 2, scansUsed: 41, testsUsed: 6, plan };
}

// ─── Add-on packs (every plan) ──────────────────────────────────────────────
export type PackId = 'deep-clips' | 'dubbing' | 'avatar';
export interface Pack {
  id: PackId;
  name: string;
  /** One quiet line for the list */
  line: string;
  blurb: string;
  sizes: { label: string; price: string }[];
}

// Prices are placeholders for the design, to be set before launch.
export const PACKS: Record<PackId, Pack> = {
  'deep-clips': {
    id: 'deep-clips',
    name: 'Deep Clips',
    line: 'Extra clipping minutes with deeper picks',
    blurb: 'A second clip engine for long podcasts and streams. Extra-sharp picks, auto-framing on faces.',
    sizes: [
      { label: '60 min', price: '$6' },
      { label: '180 min', price: '$15' },
    ],
  },
  dubbing: {
    id: 'dubbing',
    name: 'Dubbing',
    line: 'More dubbing minutes',
    blurb: 'Your video in another language, in your own voice. Lip-sync makes your mouth match.',
    sizes: [
      { label: '10 min', price: '$8' },
      { label: '30 min', price: '$20' },
    ],
  },
  avatar: {
    id: 'avatar',
    name: 'AI Avatar',
    line: 'Avatar video minutes',
    blurb: 'A video of your AI avatar reading your script, for days you can’t film.',
    sizes: [
      { label: '5 min', price: '$12' },
      { label: '15 min', price: '$30' },
    ],
  },
};

// ─── Clip Maker samples ─────────────────────────────────────────────────────
export interface SampleClip {
  id: string;
  title: string;
  start: string;
  length: number; // seconds
  why: string;
  tag: 'Hook' | 'Funny' | 'Story' | 'Tip' | 'Hot take';
  strength: 'Strong' | 'Good' | 'Worth a try';
}

export const SAMPLE_UPLOAD = { name: 'Podcast ep. 14 · Burnout & posting daily', minutes: 38 };

export const SAMPLE_CLIPS: SampleClip[] = [
  { id: 'c1', title: '“I posted every day for a year. Here’s what broke.”', start: '02:14', length: 41, why: 'Bold first line and a clear promise in the first 3 seconds.', tag: 'Hook', strength: 'Strong' },
  { id: 'c2', title: 'The 3am editing story', start: '12:40', length: 33, why: 'Big laugh from both of you, and the story lands in under 35 seconds.', tag: 'Funny', strength: 'Strong' },
  { id: 'c3', title: 'Batch filming on Sundays', start: '19:05', length: 52, why: 'A step-by-step tip people save and share. Fits your tips posts, which do well.', tag: 'Tip', strength: 'Good' },
  { id: 'c4', title: '“Rest is part of the work”', start: '27:31', length: 24, why: 'A quotable line. Short, punchy, easy to put captions on.', tag: 'Hot take', strength: 'Good' },
  { id: 'c5', title: 'When the algorithm “forgot” me', start: '33:10', length: 47, why: 'Personal story with a twist at the end. Slower start, so we trimmed the intro.', tag: 'Story', strength: 'Worth a try' },
];

export const PAST_CLIP_JOBS = [
  { id: 'j1', name: 'Live Q&A · Nov 12', minutes: 24, clips: 6, posted: 3 },
  { id: 'j2', name: 'Vlog: Lagos trip', minutes: 18, clips: 4, posted: 2 },
  { id: 'j3', name: 'Podcast ep. 13', minutes: 10, clips: 3, posted: 1 },
];

// ─── Editor ─────────────────────────────────────────────────────────────────
export const CAPTION_STYLES = [
  { id: 'pop', name: 'Pop', hint: 'Big, bouncy words' },
  { id: 'karaoke', name: 'Karaoke', hint: 'Lights up as you talk' },
  { id: 'clean', name: 'Clean', hint: 'Simple, calm' },
  { id: 'bold', name: 'Bold box', hint: 'Words on a colour box' },
  { id: 'type', name: 'Typewriter', hint: 'Types itself out' },
  { id: 'minimal', name: 'Lowercase', hint: 'soft and quiet' },
] as const;

export const MUSIC = [
  { id: 'm1', name: 'Sunny lo-fi', mood: 'Chill' },
  { id: 'm2', name: 'Drill-lite', mood: 'Hype' },
  { id: 'm3', name: 'Soft piano', mood: 'Story' },
];

export const BROLL = [
  { id: 'b1', moment: '00:06', idea: 'Phone with notifications' },
  { id: 'b2', moment: '00:15', idea: 'Calendar with posting days' },
  { id: 'b3', moment: '00:27', idea: 'Coffee + laptop at night' },
];

export const DUB_LANGUAGES = [
  { id: 'es', name: 'Spanish', reach: 'Big on TikTok in Spain and Latin America' },
  { id: 'fr', name: 'French', reach: 'France, Belgium, West Africa' },
  { id: 'de', name: 'German', reach: 'Germany, Austria, Switzerland' },
  { id: 'pt', name: 'Portuguese', reach: 'Brazil and Portugal' },
  { id: 'it', name: 'Italian', reach: 'Italy' },
  { id: 'hi', name: 'Hindi', reach: 'India and beyond' },
];

// ─── Viral Coach samples ────────────────────────────────────────────────────
export interface CheckItem {
  id: 'hook' | 'pace' | 'captions' | 'length' | 'trend';
  label: string;
  score: number; // 0–100 before fix
  fixed: number; // after applying the fix
  verdict: string; // the fun one-liner
  fix: string; // the concrete fix
}

export const CHECK_POST = { title: 'Batch filming on Sundays', length: 52, platform: 'TikTok' };

export const CHECK_ITEMS: CheckItem[] = [
  { id: 'hook', label: 'Hook', score: 58, fixed: 86, verdict: 'Slow start: “so, um” comes before the point.', fix: 'Open on “I film a week of posts in 2 hours.” We cut the first 1.8s.' },
  { id: 'pace', label: 'Pacing', score: 72, fixed: 84, verdict: 'Energy dips at 0:21, with two long pauses.', fix: 'Remove 2 pauses (1.4s) and add a jump cut at 0:21.' },
  { id: 'captions', label: 'Captions', score: 41, fixed: 90, verdict: 'No captions, and most people watch with sound off.', fix: 'Add large, bold captions, your best style lately.' },
  { id: 'length', label: 'Length', score: 64, fixed: 80, verdict: '52 seconds. Your tips do best at 30 to 40.', fix: 'Trim to 38s: cut the second example.' },
  { id: 'trend', label: 'Trend fit', score: 77, fixed: 82, verdict: '“Sunday reset” is trending this week.', fix: 'Add #sundayreset and say “Sunday reset” in the first line.' },
];

export const RECEIPTS = [
  { id: 'r1', title: '3 creator mistakes I stopped making', platform: 'TikTok', times: 2.1, views: '18.4K', usual: '8.7K', why: 'Your hook asked a question and the first cut came at 0.9s. That’s your fastest start yet.', tag: 'Main character energy' },
  { id: 'r2', title: 'My Sunday batch-filming setup', platform: 'Instagram', times: 1.4, views: '6.2K', usual: '4.4K', why: 'Saves were 3× your usual. People wanted to keep the steps.', tag: 'Saved to the group chat' },
  { id: 'r3', title: 'Day in my life (no talking)', platform: 'TikTok', times: 0.6, views: '5.1K', usual: '8.7K', why: 'No words on screen for the first 4s, so people didn’t know what it was about.', tag: 'Quiet one. Happens.' },
];

export const HOOK_BATTLES = [
  {
    id: 'h1',
    topic: 'Batch filming on Sundays',
    a: 'I film a week of posts in 2 hours.',
    b: 'Stop filming every day. Do this instead.',
    winner: 'b' as const,
    aWatch: '61%',
    bWatch: '74%',
    status: 'done' as const,
  },
  {
    id: 'h2',
    topic: 'Burnout & posting daily',
    a: 'Posting daily almost made me quit.',
    b: 'Nobody talks about creator burnout like this.',
    winner: null,
    aWatch: '—',
    bWatch: '—',
    status: 'live' as const,
  },
];
