const mockPost = jest.fn();
jest.mock('../authFetch', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}));

import { ApiError } from '../createAuthFetch';
import { APPROVAL_MESSAGES, approvePost, describeApprovalError, isStaleApprovalError, rejectPost } from '../autopilotApproval';

beforeEach(() => mockPost.mockReset());

describe('approvePost', () => {
  it('POSTs /api/autopilot/approve with the post id and returns the scheduled post', async () => {
    mockPost.mockResolvedValue({ post: { id: 'p1', status: 'scheduled', scheduled_for: '2026-12-12T09:00:00.000Z' } });
    await expect(approvePost('p1')).resolves.toEqual({ id: 'p1', status: 'scheduled', scheduled_for: '2026-12-12T09:00:00.000Z' });
    expect(mockPost).toHaveBeenCalledWith('/api/autopilot/approve', { postId: 'p1' });
  });

  it('treats a body without a post as a failure', async () => {
    mockPost.mockResolvedValue({});
    await expect(approvePost('p1')).rejects.toBeInstanceOf(ApiError);
  });

  it('passes server errors through (401 / 404 / 409)', async () => {
    mockPost.mockRejectedValue(new ApiError(409, { error: 'Not awaiting approval' }));
    await expect(approvePost('p1')).rejects.toMatchObject({ status: 409 });
  });
});

describe('rejectPost', () => {
  it('POSTs /api/autopilot/reject with the post id', async () => {
    mockPost.mockResolvedValue({ ok: true });
    await expect(rejectPost('p2')).resolves.toBeUndefined();
    expect(mockPost).toHaveBeenCalledWith('/api/autopilot/reject', { postId: 'p2' });
  });

  it('fails unless the server says ok: true', async () => {
    mockPost.mockResolvedValue({ ok: false });
    await expect(rejectPost('p2')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('describeApprovalError', () => {
  it('words each status of the contract', () => {
    expect(describeApprovalError(new ApiError(401, {}))).toBe(APPROVAL_MESSAGES.signedOut);
    expect(describeApprovalError(new ApiError(404, {}))).toBe(APPROVAL_MESSAGES.notFound);
    expect(describeApprovalError(new ApiError(409, {}))).toBe(APPROVAL_MESSAGES.notWaiting);
    expect(describeApprovalError(new ApiError(500, {}))).toBe(APPROVAL_MESSAGES.generic);
    expect(describeApprovalError(new TypeError('Failed to fetch'))).toBe(APPROVAL_MESSAGES.network);
  });

  it('marks 404 and 409 as stale (the queue should reload)', () => {
    expect(isStaleApprovalError(new ApiError(404, {}))).toBe(true);
    expect(isStaleApprovalError(new ApiError(409, {}))).toBe(true);
    expect(isStaleApprovalError(new ApiError(401, {}))).toBe(false);
    expect(isStaleApprovalError(new Error('x'))).toBe(false);
  });
});
