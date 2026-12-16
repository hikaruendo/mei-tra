import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AnalyticsEventRequest } from '@contracts/analytics';
import type { AuthenticatedUser } from '../types/user.types';

const MP_ENDPOINT = 'https://www.google-analytics.com/mp/collect';
const EVENTS_PER_MINUTE = 60;
const MAX_TRACKED_USERS = 10_000;

/**
 * Forwards the mobile app's events to GA4 through the Measurement Protocol.
 * The API secret stays on the server; ANALYTICS_RELAY_ENABLED switches it off.
 */
@Injectable()
export class AnalyticsRelayService {
  private readonly logger = new Logger(AnalyticsRelayService.name);
  private readonly windows = new Map<
    string,
    { start: number; count: number }
  >();

  constructor(private readonly config: ConfigService) {}

  private get settings() {
    const measurementId = this.config.get<string>('GA_MEASUREMENT_ID') || '';
    const apiSecret = this.config.get<string>('GA_API_SECRET') || '';
    if (
      this.config.get<string>('ANALYTICS_RELAY_ENABLED') !== 'true' ||
      !measurementId ||
      !apiSecret
    )
      return null;
    return { measurementId, apiSecret };
  }

  private withinRate(userId: string, now: number): boolean {
    const current = this.windows.get(userId);
    if (!current || now - current.start >= 60_000) {
      if (this.windows.size >= MAX_TRACKED_USERS) this.windows.clear();
      this.windows.set(userId, { start: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= EVENTS_PER_MINUTE;
  }

  async send(
    request: AnalyticsEventRequest,
    user: AuthenticatedUser,
    now = Date.now(),
  ): Promise<void> {
    const settings = this.settings;
    if (!settings || !this.withinRate(user.id, now)) return;
    const operator = this.config.get<string>('SUPPORT_OPERATOR_USER_ID');
    const url = `${MP_ENDPOINT}?${new URLSearchParams({
      measurement_id: settings.measurementId,
      api_secret: settings.apiSecret,
    })}`;
    const body = {
      client_id: request.clientId,
      events: [
        {
          name: request.event.name,
          params: {
            ...(request.event.params ?? {}),
            app_platform: request.platform,
            app_version: request.appVersion,
            // GA4 counts a user as active only when an event carries engagement time.
            engagement_time_msec: 1,
            ...(operator && user.id === operator && !user.isAnonymous
              ? { traffic_type: 'internal' }
              : {}),
          },
        },
      ],
    };
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok)
        this.logger.warn(`GA4 relay answered ${response.status}`);
    } catch (error) {
      this.logger.warn(`GA4 relay failed: ${String(error)}`);
    }
  }
}
