import { StillCheckingError, pastChecks, videoCheckResult } from '../api/aiJobs';
import { CreatorChangedError } from '../api/createAuthFetch';
import { checkedAt } from '../components/checks/PastChecks';
import { readSavedRepurposeVideo } from '../api/aiRepurposeVideo';

const json = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body }) as Response;
const job = (status: string, more = {}) => json({ job: { id: 'j', status, createdAt: '2027-01-20T10:00:00Z', ...more } });
const started = json({ jobId: 'j' }, 202);

function deps(answers: (Response | Error)[]) {
  let clock = 0;
  const onBackground = jest.fn();
  const authFetch = jest.fn(async (_path: string) => {
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next instanceof Error) throw next;
    return next;
  });
  return { authFetch, onBackground, wait: async (ms: number) => { clock += ms; }, now: () => clock };
}

describe('a video check in the background', () => {
  it('an older backend answers with the result itself: nothing is asked for', async () => {
    const d = deps([job('done')]);
    expect(await videoCheckResult(json({ score: 1 }), { score: 1 }, d)).toEqual({ score: 1 });
    expect(d.authFetch).not.toHaveBeenCalled();
    expect(d.onBackground).not.toHaveBeenCalled();
  });

  it('tells the screen it may be left, and waits for the result through a lost signal and a server hiccup', async () => {
    const d = deps([job('queued'), new TypeError('offline'), json(null, 503), job('running'), job('done', { result: { score: 80 } })]);
    expect(await videoCheckResult(started, { jobId: 'j' }, d)).toEqual({ score: 80 });
    expect(d.onBackground).toHaveBeenCalledTimes(1);
    expect(d.authFetch).toHaveBeenCalledTimes(5);
    expect(d.authFetch).toHaveBeenCalledWith('/api/ai/jobs/j');
  });

  it('says what the backend says when it failed', async () => {
    await expect(videoCheckResult(started, { jobId: 'j' }, deps([job('failed', { error: 'Your credits are back.' })]))).rejects.toMatchObject({ status: 503, body: { error: 'Your credits are back.' } });
  });

  it('stops when the owner moved to another creator, or the check is gone', async () => {
    await expect(videoCheckResult(started, { jobId: 'j' }, deps([new CreatorChangedError()]))).rejects.toBeInstanceOf(CreatorChangedError);
    await expect(videoCheckResult(started, { jobId: 'j' }, deps([json({}, 404)]))).rejects.toMatchObject({ status: 404 });
  });

  it('gives up asking in the end, and says where the result will be', async () => {
    const d = deps([job('running')]);
    await expect(videoCheckResult(started, { jobId: 'j' }, d)).rejects.toBeInstanceOf(StillCheckingError);
    expect(d.now()).toBeGreaterThan(15 * 60_000);
  });
});

describe('past checks', () => {
  it('lists what can be shown, and nothing with an older backend or no signal', async () => {
    const good = { id: 'a', status: 'done', createdAt: '2027-01-20T10:00:00Z', result: {} };
    expect(await pastChecks('viral_coach', async () => json({ jobs: [good, { id: 1 }, { ...good, status: 'odd' }, { ...good, createdAt: 'x' }] }))).toEqual([good]);
    expect(await pastChecks('viral_coach', async () => json({}, 404))).toEqual([]);
    expect(await pastChecks('viral_coach', async () => { throw new TypeError('offline'); })).toEqual([]);
  });

  it('names the day', () => {
    const now = new Date(2027, 0, 20, 12, 0);
    expect(checkedAt(new Date(2027, 0, 20, 9, 5).toISOString(), now, 'en-GB')).toBe('Today, 09:05');
    expect(checkedAt(new Date(2027, 0, 19, 23, 59).toISOString(), now, 'en-GB')).toBe('Yesterday, 23:59');
    expect(checkedAt(new Date(2027, 0, 3, 18, 20).toISOString(), now, 'en-GB')).toBe('3 Jan, 18:20');
  });

  it('opens a saved plan for the platforms it was made for', () => {
    const plan = { platform: 'tiktok', format: 'Video', length: '20s', clips: [{ start: 0, end: 5, why: 'x' }], hook: 'h', caption: 'c', hashtags: [] };
    expect(readSavedRepurposeVideo({ plans: [plan] })?.plans.map((p) => p.platform)).toEqual(['tiktok']);
    expect(readSavedRepurposeVideo(null)).toBeNull();
  });
});
