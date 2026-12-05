import type {
  SupportAdministration,
  SupportCapabilities,
  SupportConversationCursor,
  SupportConversationPage,
  SupportConversation,
  SupportEvaluation,
  SupportEvaluationPreview,
  SupportEvaluationFixture,
  SupportSettings,
  SupportStatus,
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
    previewEvaluation: (id: string, token: string) =>
      request<SupportEvaluationPreview>(
        `/admin/conversations/${encodeURIComponent(id)}/evaluation-preview`,
        token,
      ),
    fixtures: (token: string) =>
      request<SupportEvaluationFixture[]>('/admin/fixtures', token),
    fixture: (key: string, token: string) =>
      request<SupportEvaluation>(
        `/admin/fixtures/${encodeURIComponent(key)}`,
        token,
        'POST',
        {},
      ),
    review: (id: string, useful: boolean, majorError: boolean, token: string) =>
      request<SupportEvaluation>(
        `/admin/evaluations/${encodeURIComponent(id)}/review`,
        token,
        'POST',
        { useful, majorError },
      ),
    compareApi: (id: string, token: string) =>
      request<SupportEvaluation>(
        `/admin/evaluations/${encodeURIComponent(id)}/api`,
        token,
        'POST',
        {},
      ),
    capabilities: (token: string) =>
      request<SupportCapabilities>('/capabilities', token),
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
    consent: (id: string, allowed: boolean, token: string) =>
      request<SupportConversation>(
        `/conversations/${encodeURIComponent(id)}/consent`,
        token,
        'PUT',
        { allowed },
      ),
    adminConversations: (
      token: string,
      cursor?: SupportConversationCursor | null,
      signal?: AbortSignal,
    ) =>
      request<SupportConversationPage>(
        pagePath('/admin/conversations', cursor),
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
    evaluations: (token: string) =>
      request<SupportEvaluation[]>('/admin/evaluations', token),
    createEvaluation: (
      conversationId: string,
      approvedHash: string,
      token: string,
    ) =>
      request<SupportEvaluation>('/admin/evaluations', token, 'POST', {
        conversationId,
        approvedHash,
      }),
    artifact: (id: string, token: string) =>
      request<unknown>(`/admin/evaluations/${encodeURIComponent(id)}`, token),
    saveResult: (id: string, result: unknown, token: string) =>
      request<SupportEvaluation>(
        `/admin/evaluations/${encodeURIComponent(id)}/results`,
        token,
        'POST',
        result,
      ),
  };
}
