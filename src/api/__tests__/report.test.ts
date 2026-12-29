const mockPost = jest.fn();
jest.mock('../authFetch', () => ({ ApiError: jest.requireActual('../createAuthFetch').ApiError, api: { post: (...a: unknown[]) => mockPost(...a) } }));
const mockCapture = jest.fn();
jest.mock('../../monitoring/sentry', () => ({ captureMessage: (...a: unknown[]) => mockCapture(...a) }));

import { ApiError } from '../createAuthFetch';
import { isReport, reportAiContent } from '../report';

beforeEach(() => { mockPost.mockReset(); mockCapture.mockReset(); });

it('sends the backend its own names, and only what it accepts', async () => {
  mockPost.mockResolvedValue({ ok: true });
  await reportAiContent({ surface: 'jarvis', reason: 'wrong', content: ' Reply ', note: '  ' });
  expect(mockPost).toHaveBeenCalledWith('/api/report', { surface: 'agent', reason: 'false', excerpt: 'Reply' });
  await reportAiContent({ surface: 'caption', reason: 'copied', content: 'x'.repeat(3000), note: 'mine' });
  expect(mockPost).toHaveBeenLastCalledWith('/api/report', { surface: 'compose', reason: 'copyright', excerpt: 'x'.repeat(2000), note: 'mine' });
});

it('knows a report from a matter of taste', () => {
  expect(['harmful', 'wrong', 'copied'].every(isReport)).toBe(true);
  expect(['off_brief', 'meh'].some(isReport)).toBe(false);
});

it('still reaches the team before the backend has the route', async () => {
  mockPost.mockRejectedValue(new ApiError(404, null));
  mockCapture.mockResolvedValueOnce(true);
  await reportAiContent({ surface: 'hook', reason: 'harmful', content: 'x', note: '' });
  expect(mockCapture).toHaveBeenCalledTimes(1);
  // Nowhere to go at all: never a "thanks"
  mockCapture.mockResolvedValueOnce(false);
  await expect(reportAiContent({ surface: 'hook', reason: 'harmful', content: 'x', note: '' })).rejects.toThrow();
});

it('fails when it did not go anywhere', async () => {
  mockPost.mockRejectedValue(new Error('offline'));
  await expect(reportAiContent({ surface: 'hook', reason: 'harmful', content: 'x', note: '' })).rejects.toThrow('offline');
});
