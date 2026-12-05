/** Load an authenticated resource without delivering results after cancellation. */
export function loadAuthenticatedResource<T>({
  getAccessToken,
  fetchResource,
  onLoaded,
  onFailed,
}: {
  getAccessToken: () => Promise<string | null>;
  fetchResource: (token: string, signal: AbortSignal) => Promise<T>;
  onLoaded: (resource: T) => void;
  onFailed: (error: unknown) => void;
}): () => void {
  const controller = new AbortController();
  void (async () => {
    try {
      const token = await getAccessToken();
      if (controller.signal.aborted) return;
      if (!token) throw new Error('Authentication required');
      const resource = await fetchResource(token, controller.signal);
      if (!controller.signal.aborted) onLoaded(resource);
    } catch (error) {
      if (!controller.signal.aborted) onFailed(error);
    }
  })();
  return () => controller.abort();
}
