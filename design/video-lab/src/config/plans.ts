// PostStreak plans and prices (decided 17 Nov 2026, see the "Launch decisions"
// doc). One place for the app to read them. Prices in US dollars; euro and
// pound prices use the same numbers with VAT included.

export type PlanId = 'creator' | 'autopilot' | 'studio';
export type Billing = 'monthly' | 'yearly';

export type Plan = {
  id: PlanId;
  name: string;
  monthly: number;
  yearly: number;
  forWho: string;
  popular?: boolean;
  highlights: string[];
};

export const PLANS: Plan[] = [
  {
    id: 'creator',
    name: 'Creator',
    monthly: 9.99,
    yearly: 89.99,
    forWho: 'For solo creators posting a few times a week',
    highlights: [
      'All 6 apps, unlimited posts',
      '800 AI credits a month',
      '30 ready drafts and a weekly plan',
      '20 voice-overs, in your own voice',
      '30 min of auto-clipping and editing',
      'Weekly growth report',
    ],
  },
  {
    id: 'autopilot',
    name: 'Autopilot',
    monthly: 19.99,
    yearly: 179.99,
    forWho: 'For daily posters who want it done for them',
    popular: true,
    highlights: [
      'Everything in Creator, plus',
      'Ghost posts for you at your best times',
      '2,000 AI credits a month',
      '60 drafts a month and a weekly plan',
      '40 voice-overs and 40 images',
      '90 min of auto-clipping, 60 min of editing',
      'Use PostStreak from ChatGPT or Claude',
    ],
  },
  {
    id: 'studio',
    name: 'Studio',
    monthly: 79.99,
    yearly: 799,
    forWho: 'For managers and agencies, up to 5 creators',
    highlights: [
      'Everything in Autopilot, plus',
      '5 creators and 3 team seats',
      '6,000 shared AI credits',
      '150 voice-overs and 150 images',
      '50 faceless videos a month',
      '300 min of auto-clipping, 200 min of editing',
      'Client approval links and an onboarding call',
    ],
  },
];

export const FREE_SUMMARY = '3 apps of your choice, 1 post a day and 5 AI credits a day. Free forever.';

/** First 1,000 people on the waitlist keep Creator at this price */
export const FOUNDING_PRICE = 6.99;

export const PACKS_NOTE = 'On any paid plan, add packs when you need more: dubbing, AI avatars, Deep Clips and AI video clips.';

/** 9.99 → "$9.99", 799 → "$799" */
export const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** How much the yearly price saves against 12 monthly payments, rounded */
export const yearlySaving = (p: Plan) => Math.round((1 - p.yearly / (p.monthly * 12)) * 100);
