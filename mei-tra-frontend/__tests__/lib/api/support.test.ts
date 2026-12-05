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
  it('uses the operator-reviewed hash when exporting real conversations', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ id: 'artifact' }) });
    const client = createSupportApiClient({
      baseUrl: '/api/support',
      fetchImpl: fetcher,
    });
    await client.createEvaluation('conversation', 'approved', 'session');
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      conversationId: 'conversation',
      approvedHash: 'approved',
    });
  });
});
