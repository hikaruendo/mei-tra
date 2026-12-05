/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/players/[userId]/route';

beforeEach(() => { global.fetch = jest.fn(); process.env.NEXT_PUBLIC_BACKEND_URL = 'http://backend.test'; });

it('requires authentication before proxying', async () => {
  const result = await GET(new NextRequest('http://localhost/api/players/id'), { params: Promise.resolve({ userId: 'id' }) });
  expect(result.status).toBe(401); expect(fetch).not.toHaveBeenCalled();
});

it('forwards the viewer token and target ID, preserving 404 and disabling caching', async () => {
  (fetch as jest.Mock).mockResolvedValue(new Response(JSON.stringify({ message: 'Player not found' }), { status: 404 }));
  const result = await GET(new NextRequest('http://localhost/api/players/player', { headers: { Authorization: 'Bearer token' } }), { params: Promise.resolve({ userId: 'player' }) });
  expect(fetch).toHaveBeenCalledWith('http://backend.test/api/players/player', expect.objectContaining({ headers: { Authorization: 'Bearer token' }, cache: 'no-store' }));
  expect(result.status).toBe(404); expect(result.headers.get('cache-control')).toContain('no-store');
});
