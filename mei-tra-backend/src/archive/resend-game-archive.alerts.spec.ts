import { ResendGameArchiveAlerts } from './resend-game-archive.alerts';
describe('archive alerts', () => {
  it('sends only an operational identifier to the agreed operator address', async () => {
    const request = jest
      .fn<
        typeof fetch extends (...args: infer A) => infer R ? R : never,
        Parameters<typeof fetch>
      >()
      .mockResolvedValue(new Response('{}'));
    const alerts = new ResendGameArchiveAlerts(
      'test-key',
      'alerts@example.invalid',
      request,
    );
    await alerts.notify('delayed', 'test-match');
    const options = request.mock.calls[0][1];
    const body = JSON.parse(options?.body as string) as {
      to: string[];
      text: string;
    };
    expect(body.to).toEqual(['contact@kando1.com']);
    expect(body.text).toContain('test-match');
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });
});
