// What the composer sends for a YouTube upload. YouTube's Required Minimum Functionality says the
// creator sets the title and chooses public, unlisted or private, so there is no default for either.
// The backend (poststreak-web) checks the same shape: publishOptions.youtube = { privacyStatus, title }.

export const YOUTUBE_PRIVACY_STATUSES = ['public', 'unlisted', 'private'] as const;
export type YouTubePrivacyStatus = (typeof YOUTUBE_PRIVACY_STATUSES)[number];

export const YOUTUBE_PRIVACY_LABELS: Record<YouTubePrivacyStatus, string> = {
  public: 'Public',
  unlisted: 'Unlisted',
  private: 'Private',
};

export interface YouTubePostOptions {
  privacyStatus: YouTubePrivacyStatus;
  title: string;
}

export const YOUTUBE_TITLE_MAX = 100;

export const YOUTUBE_MESSAGES = {
  noTitle: 'Add a YouTube title.',
  titleTooLong: `YouTube titles can be ${YOUTUBE_TITLE_MAX} characters at most.`,
  titleBadChars: 'YouTube titles can’t contain < or >.',
  noPrivacy: 'Choose who can see it on YouTube: Public, Unlisted or Private.',
} as const;

export function isYouTubePrivacyStatus(value: unknown): value is YouTubePrivacyStatus {
  return typeof value === 'string' && (YOUTUBE_PRIVACY_STATUSES as readonly string[]).includes(value);
}

/** Why this title can't be sent, or null. Checked on the trimmed title. */
export function youtubeTitleProblem(title: string): string | null {
  const t = title.trim();
  if (!t) return YOUTUBE_MESSAGES.noTitle;
  if (t.length > YOUTUBE_TITLE_MAX) return YOUTUBE_MESSAGES.titleTooLong;
  if (/[<>]/.test(t)) return YOUTUBE_MESSAGES.titleBadChars;
  return null;
}

/** Why the YouTube settings are incomplete (first problem, in the order the card shows them), or null */
export function youtubeFormProblem(form: { title: string; privacyStatus: YouTubePrivacyStatus | null }): string | null {
  return youtubeTitleProblem(form.title) ?? (form.privacyStatus ? null : YOUTUBE_MESSAGES.noPrivacy);
}

/** The options to send, or null while incomplete */
export function toYouTubePostOptions(form: {
  title: string;
  privacyStatus: YouTubePrivacyStatus | null;
}): YouTubePostOptions | null {
  if (youtubeFormProblem(form) || !form.privacyStatus) return null;
  return { privacyStatus: form.privacyStatus, title: form.title.trim() };
}

/** Same check as the backend: exactly { privacyStatus, title } with valid values */
export function isValidYouTubePostOptions(value: unknown): value is YouTubePostOptions {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return isYouTubePrivacyStatus(v.privacyStatus) && typeof v.title === 'string' && youtubeTitleProblem(v.title) === null;
}
