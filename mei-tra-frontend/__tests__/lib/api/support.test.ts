import {
  createSupportApiClient,
  SupportApiError,
} from '@meitra/api-client/support';
describe('support transport', () => {
  it('preserves request identity on retry and disables response caching', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ id: 'case' }) });
    const client = createSupportApiClient({
      baseUrl: '/api/support/',
      fetchImpl: fetcher,
    });
    const input = {
      requestId: 'same',
      body: 'my feedback',
      locale: 'en' as const,
      context: { screen: 'help' },
    };
    await client.submit('case', input, 'session');
    await client.submit('case', input, 'session');
    expect(fetcher.mock.calls[0][1]).toEqual(fetcher.mock.calls[1][1]);
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      cache: 'no-store',
      headers: { Authorization: 'Bearer session' },
    });
  });
  it('surfaces access denial without parsing or exposing error bodies', async () => {
    const json = jest.fn();
    const client = createSupportApiClient({
      baseUrl: '/api/support',
      fetchImpl: jest.fn().mockResolvedValue({ ok: false, status: 403, json }),
    });
    await expect(client.admin('session')).rejects.toEqual(
      new SupportApiError(403),
    );
    expect(json).not.toHaveBeenCalled();
  });
});

it('forwards the untouched cursor through the owned and operator paging routes', async () => {
  const fetcher = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ conversations: [], nextCursor: null }),
  });
  const client = createSupportApiClient({
    baseUrl: '/api/support',
    fetchImpl: fetcher,
  });
  const cursor = {
    id: '10000001-0000-4000-8000-000000000001',
    updatedAt: '2026-12-06T00:00:00.123456+00:00',
  };
  await client.list('session', cursor);
  await client.adminConversations('session', cursor);
  const urls = fetcher.mock.calls.map((call) => call[0] as string);
  expect(urls[0]).toContain('/conversations?cursor=');
  expect(urls[1]).toContain('/admin/conversations?cursor=');
  expect(
    JSON.parse(
      new URL(urls[0], 'https://example.invalid').searchParams.get('cursor')!,
    ),
  ).toEqual(cursor);
});

it('forwards the inbox view alongside its cursor without affecting player history', async () => {
  const fetcher = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ conversations: [], nextCursor: null }),
  });
  const client = createSupportApiClient({
    baseUrl: '/api/support',
    fetchImpl: fetcher,
  });
  await client.adminConversations('session', null, undefined, 'open');
  await client.adminConversations('session');
  expect(fetcher.mock.calls[0][0]).toBe(
    '/api/support/admin/conversations?view=open',
  );
  expect(fetcher.mock.calls[1][0]).toBe(
    '/api/support/admin/conversations?view=all',
  );
});
