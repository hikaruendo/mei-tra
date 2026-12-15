export const OPERATOR_ADDRESS = 'contact@kando1.com';

/** Sends a plain-text email to the operator through Resend. */
export class ResendOperatorEmail {
  constructor(
    private readonly key: string,
    private readonly from: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  async send(subject: string, text: string): Promise<void> {
    const result = await this.request('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [OPERATOR_ADDRESS],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error('operator_email_failed');
  }
}
