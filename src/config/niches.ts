// The niches a creator can pick, in one place: the Niche step, the profile sheet and the Creator
// Brain all use this list. A creator's own niche has no id: it is kept in their own words.

export const NICHES: { id: string; title: string }[] = [
  { id: 'lifestyle', title: 'Lifestyle' },
  { id: 'comedy', title: 'Comedy' },
  { id: 'education', title: 'Education' },
  { id: 'beauty', title: 'Beauty & Fashion' },
  { id: 'food', title: 'Food' },
  { id: 'fitness', title: 'Fitness' },
  { id: 'tech', title: 'Tech & Business' },
  { id: 'music', title: 'Music & Dance' },
];

/** The most a creator can pick (the backend refuses more) */
export const MAX_NICHES = 3;

/** "tech" -> "Tech & Business"; the creator's own words stay as they are */
export const nicheLabel = (niche: string) => NICHES.find((n) => n.id === niche)?.title ?? niche;

/** "Tech & Business" -> "tech"; anything else stays as it is */
export const nicheId = (label: string) =>
  NICHES.find((n) => n.id === label || n.title.toLowerCase() === label.trim().toLowerCase())?.id ?? label.trim();
