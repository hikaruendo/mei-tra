import type {
  SupportAdministration,
  SupportInboxView,
  SupportCapabilities,
  SupportConversationCursor,
  SupportConversationPage,
  SupportConversation,
  SupportSettings,
  SupportStatus,
  SupportStatusUpdates,
  SupportSubmission,
} from '@meitra/contracts/support';
export class SupportApiError extends Error {
  constructor(readonly status: number) {
    super(`Support request failed: ${status}`);
  }
}
export function createSupportApiClient({
  baseUrl,
  fetchImpl = (...args: Parameters<typeof fetch>) => fetch(...args),
}: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}) {
  async function request<T>(
    path: string,
    token: string,
    method = 'GET',
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<T> {
    const response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}${path}`, {
      method,
      cache: 'no-store',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new SupportApiError(response.status);
    return response.json() as Promise<T>;
  }
  const pagePath = (path: string, cursor?: SupportConversationCursor | null) =>
    cursor
      ? `${path}?cursor=${encodeURIComponent(JSON.stringify(cursor))}`
      : path;
  return {
    capabilities: (token: string) =>
      request<SupportCapabilities>('/capabilities', token),
    updates: (token: string, signal?: AbortSignal) =>
      request<SupportStatusUpdates>('/updates', token, 'GET', undefined, signal),
    list: (
      token: string,
      cursor?: SupportConversationCursor | null,
      signal?: AbortSignal,
    ) =>
      request<SupportConversationPage>(
        pagePath('/conversations', cursor),
        token,
        'GET',
        undefined,
        signal,
      ),
    get: (id: string, token: string, signal?: AbortSignal) =>
      request<SupportConversation>(
        `/conversations/${encodeURIComponent(id)}`,
        token,
        'GET',
        undefined,
        signal,
      ),
    submit: (id: string, body: SupportSubmission, token: string) =>
      request<SupportConversation>(
        `/conversations/${encodeURIComponent(id)}/messages`,
        token,
        'POST',
        body,
      ),
    adminConversations: (
      token: string,
      cursor?: SupportConversationCursor | null,
      signal?: AbortSignal,
      view: SupportInboxView = 'all',
    ) =>
      request<SupportConversationPage>(
        `${pagePath('/admin/conversations', cursor)}${cursor ? '&' : '?'}view=${view}`,
        token,
        'GET',
        undefined,
        signal,
      ),
    admin: (token: string) => request<SupportAdministration>('/admin', token),
    settings: (body: SupportSettings, token: string) =>
      request<SupportAdministration>('/admin/settings', token, 'PUT', body),
    status: (id: string, status: SupportStatus, token: string) =>
      request<SupportConversation>(
        `/admin/conversations/${encodeURIComponent(id)}/status`,
        token,
        'PUT',
        { status },
      ),
  };
}
