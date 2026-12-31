// The phone tells the backend its time zone, and counts days the way the backend answers.
const mockPost = jest.fn();
const mockGet = jest.fn();
let mockDevice: string | undefined = 'America/New_York';
jest.mock('../authFetch', () => ({
  api: { post: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a) },
  ApiError: jest.requireActual('../createAuthFetch').ApiError,
}));
jest.mock('../../utils/dayZone', () => ({ ...jest.requireActual('../../utils/dayZone'), deviceZone: () => mockDevice }));

import { ApiError } from '../createAuthFetch';
import { forgetDayZone, syncDayZone } from '../accountZone';
import { dayZone } from '../../utils/dayZone';

const answer = (timezone: string, more = {}) => ({ timezone, pendingTimezone: null, effectiveAt: null, ...more });
beforeEach(() => {
  jest.clearAllMocks();
  mockDevice = 'America/New_York';
  forgetDayZone();
});

it('sends the phone\'s zone and uses the one the backend counts in', async () => {
  mockPost.mockResolvedValue(answer('America/New_York', { status: 'set' }));
  await syncDayZone();
  expect(mockPost).toHaveBeenCalledWith('/api/account/timezone', { timezone: 'America/New_York' });
  expect(dayZone()).toBe('America/New_York');
});

it('keeps the old zone until the backend changes over', async () => {
  mockPost.mockResolvedValue(answer('Europe/London', { status: 'scheduled', pendingTimezone: 'America/New_York', effectiveAt: '2026-12-30T05:00:00+00:00' }));
  await syncDayZone();
  expect(dayZone(new Date('2026-12-30T04:00:00Z'))).toBe('Europe/London');
  expect(dayZone(new Date('2026-12-30T06:00:00Z'))).toBe('America/New_York');
});

it('asks once, again after a few hours, and at once when the phone has moved', async () => {
  mockPost.mockResolvedValue(answer('America/New_York'));
  const now = Date.now();
  await Promise.all([syncDayZone(now), syncDayZone(now)]);
  await syncDayZone(now + 60_000);
  expect(mockPost).toHaveBeenCalledTimes(1);
  await syncDayZone(now + 7 * 3600_000);
  expect(mockPost).toHaveBeenCalledTimes(2);
  mockDevice = 'Europe/Paris';
  await syncDayZone(now + 7 * 3600_000 + 1);
  expect(mockPost).toHaveBeenLastCalledWith('/api/account/timezone', { timezone: 'Europe/Paris' });
});

it.each([
  ['a backend from before time zones counts Lagos days', new ApiError(404, null), 'Africa/Lagos'],
  ['a backend waiting for its database change counts London days', new ApiError(503, { code: 'not_ready' }), 'Europe/London'],
])('%s', async (_, error, zone) => {
  mockPost.mockRejectedValue(error);
  await syncDayZone();
  expect(dayZone()).toBe(zone);
});

it('offline: keeps what it knew, and asks again next time', async () => {
  mockPost.mockResolvedValueOnce(answer('Europe/London'));
  const now = Date.now();
  await syncDayZone(now);
  mockPost.mockRejectedValue(new Error('offline'));
  await syncDayZone(now + 7 * 3600_000);
  expect(dayZone()).toBe('Europe/London');
  await syncDayZone(now + 7 * 3600_000 + 1);
  expect(mockPost).toHaveBeenCalledTimes(3);
});

it('only reads the zone when the phone\'s name for it is missing or refused', async () => {
  mockGet.mockResolvedValue(answer('Europe/London'));
  mockDevice = undefined;
  await syncDayZone();
  expect(mockPost).not.toHaveBeenCalled();
  forgetDayZone();
  mockDevice = 'GMT';
  mockPost.mockRejectedValue(new ApiError(400, { code: 'invalid_timezone' }));
  await syncDayZone();
  expect(mockGet).toHaveBeenCalledTimes(2);
  expect(dayZone()).toBe('Europe/London');
});

it('an answer for the last person never lands on the next one', async () => {
  let late: (v: unknown) => void = () => {};
  mockPost.mockReturnValueOnce(new Promise((r) => (late = r)));
  const first = syncDayZone();
  forgetDayZone();
  mockPost.mockResolvedValue(answer('Europe/London'));
  await syncDayZone();
  late(answer('Asia/Tokyo'));
  await first;
  expect(dayZone()).toBe('Europe/London');
});
