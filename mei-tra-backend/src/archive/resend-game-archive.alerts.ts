import type { IGameArchiveAlerts } from './interfaces/game-archive-alerts.interface';
export class ResendGameArchiveAlerts implements IGameArchiveAlerts {
  constructor(
    private readonly key: string,
    private readonly from: string,
    private readonly request: typeof fetch = fetch,
  ) {}
  async notify(kind: 'delayed' | 'recovered', matchId: string): Promise<void> {
    const result = await this.request('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: ['contact@kando1.com'],
        subject: `Meitra game archive: ${kind}`,
        text: `Archive ${kind}. Match: ${matchId}. No player data is included. Check the private operator logs.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!result.ok) throw new Error('archive_alert_failed');
  }
}
