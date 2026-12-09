import { NextRequest, NextResponse } from 'next/server';
import { getBackendApiUrl } from '@/lib/backend-api';
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return forward(request, await params);
}
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return forward(request, await params);
}
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  return forward(request, await params);
}
async function forward(request: NextRequest, { path }: { path: string[] }) {
  const authorization = request.headers.get('authorization');
  if (!authorization)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (path.some((x) => !/^[-a-zA-Z0-9]+$/.test(x)))
    return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
  const body = request.method === 'GET' ? undefined : await request.text();
  if (body && Buffer.byteLength(body) > 100000)
    return NextResponse.json({ error: 'Request too large' }, { status: 413 });
  const query = new URLSearchParams();
  for (const key of ['cursor', 'view']) {
    if (request.nextUrl.searchParams.has(key))
      query.set(key, request.nextUrl.searchParams.get(key) || '');
  }
  try {
    const response = await fetch(
      getBackendApiUrl('/support/' + path.join('/')) +
        (query.size ? `?${query}` : ''),
      {
        method: request.method,
        headers: {
          Authorization: authorization,
          'Content-Type': 'application/json',
        },
        ...(body ? { body } : {}),
        cache: 'no-store',
        signal: request.signal,
      },
    );
    return new NextResponse(await response.text(), {
      status: response.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Support unavailable' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
