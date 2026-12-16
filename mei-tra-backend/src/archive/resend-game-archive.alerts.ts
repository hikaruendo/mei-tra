import type { IGameArchiveAlerts } from './interfaces/game-archive-alerts.interface';
import { ResendOperatorEmail } from '../adapters/resend-operator-email';
export class ResendGameArchiveAlerts implements IGameArchiveAlerts {
  private readonly email: ResendOperatorEmail;
  constructor(key: string, from: string, request: typeof fetch = fetch) {
    this.email = new ResendOperatorEmail(key, from, request);
  }
  async notify(kind: 'delayed' | 'recovered', matchId: string): Promise<void> {
    await this.email.send(
      `Meitra game archive: ${kind}`,
      `Archive ${kind}. Match: ${matchId}. No player data is included. Check the private operator logs.`,
    );
  }
}
