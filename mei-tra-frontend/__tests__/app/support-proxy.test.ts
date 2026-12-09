/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/support/[...path]/route';
const original = global.fetch;
afterEach(() => {
  global.fetch = original;
});
it('forwards the inbox view and cursor to the backend', async () => {
  const fetcher = jest
    .fn()
    .mockResolvedValue({ status: 200, text: async () => '{}' });
  global.fetch = fetcher;
  const response = await GET(
    new NextRequest(
      'http://localhost/api/support/admin/conversations?view=open&cursor=boundary&ignored=yes',
      { headers: { authorization: 'Bearer session' } },
    ),
    { params: Promise.resolve({ path: ['admin', 'conversations'] }) },
  );
  expect(response.status).toBe(200);
  const url = new URL(fetcher.mock.calls[0][0]);
  expect(url.searchParams.get('view')).toBe('open');
  expect(url.searchParams.get('cursor')).toBe('boundary');
  expect(url.searchParams.has('ignored')).toBe(false);
});
