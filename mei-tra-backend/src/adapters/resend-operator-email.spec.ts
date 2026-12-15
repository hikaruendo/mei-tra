import { ResendOperatorEmail } from './resend-operator-email';

describe('operator email', () => {
  it('sends to the operator address only', async () => {
    const request = jest.fn().mockResolvedValue(new Response('{}'));
    await new ResendOperatorEmail('key', 'from@example.invalid', request).send(
      'subject',
      'text',
    );
    const [url, options] = request.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as Record<string, unknown>;
    expect(url).toBe('https://api.resend.com/emails');
    expect(body).toEqual({
      from: 'from@example.invalid',
      to: ['contact@kando1.com'],
      subject: 'subject',
      text: 'text',
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('fails when Resend rejects the email', async () => {
    const request = jest
      .fn()
      .mockResolvedValue(new Response('{}', { status: 422 }));
    await expect(
      new ResendOperatorEmail('key', 'from', request).send('s', 't'),
    ).rejects.toThrow('operator_email_failed');
  });
});
