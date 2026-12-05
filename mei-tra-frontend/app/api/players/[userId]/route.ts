import { NextRequest, NextResponse } from 'next/server';
import { getBackendApiUrl } from '@/lib/backend-api';
import { proxyBackendResponse } from '@/lib/api/proxy-backend-response';

export async function GET(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const authorization = request.headers.get('authorization');
  if (!authorization) return NextResponse.json({ error: 'Authorization required' }, { status: 401 });
  const { userId } = await params;
  const response = await fetch(getBackendApiUrl(`/players/${encodeURIComponent(userId)}`), {
    headers: { Authorization: authorization },
    cache: 'no-store',
    signal: request.signal,
  });
  const result = await proxyBackendResponse(response);
  result.headers.set('Cache-Control', 'private, no-store');
  return result;
}
