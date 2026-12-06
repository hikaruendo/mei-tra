/** @jest-environment node */
import SupportAdminPage from '@/app/[locale]/support/admin/page';
const mockGetSession = jest.fn();
const mockFetch = jest.fn();
const originalFetch = global.fetch;
jest.mock('@/lib/supabase-server', () => ({
  createClient: async () => ({ auth: { getSession: mockGetSession } }),
}));
jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
jest.mock('@/components/layout/Navigation', () => ({ Navigation: () => null }));
jest.mock('@/components/layout/Footer', () => ({ Footer: () => null }));
jest.mock('@/components/support/SupportAdminPanel', () => ({
  SupportAdminPanel: () => null,
}));
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch;
  mockGetSession.mockResolvedValue({
    data: { session: { access_token: 'test-token' } },
  });
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ available: true, operator: true }),
  });
});
afterEach(() => {
  global.fetch = originalFetch;
});
it('renders only after the backend verifies the operator token', async () => {
  expect(await SupportAdminPage()).toBeDefined();
  expect(mockFetch).toHaveBeenCalledWith(
    expect.stringContaining('/api/support/capabilities'),
    expect.objectContaining({
      cache: 'no-store',
      headers: { Authorization: 'Bearer test-token' },
    }),
  );
});
it('returns not-found for a visitor without a session without querying private data', async () => {
  mockGetSession.mockResolvedValue({ data: { session: null } });
  await expect(SupportAdminPage()).rejects.toThrow('NOT_FOUND');
  expect(mockFetch).not.toHaveBeenCalled();
});
it('ignores embedded cookie metadata and rejects a non-operator', async () => {
  mockGetSession.mockResolvedValue({
    data: {
      session: {
        access_token: 'test-token',
        user: { user_metadata: { operator: true } },
      },
    },
  });
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ available: true, operator: false }),
  });
  await expect(SupportAdminPage()).rejects.toThrow('NOT_FOUND');
});
it.each([401, 403])(
  'returns not-found when the backend denies access with %s',
  async (status) => {
    mockFetch.mockResolvedValue({ ok: false, status });
    await expect(SupportAdminPage()).rejects.toThrow('NOT_FOUND');
  },
);
it('fails closed when the permission service is unavailable', async () => {
  mockFetch.mockRejectedValue(new Error('offline'));
  await expect(SupportAdminPage()).rejects.toThrow('NOT_FOUND');
});
