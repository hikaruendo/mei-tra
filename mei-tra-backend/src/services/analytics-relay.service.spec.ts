import type { ConfigService } from '@nestjs/config';
import { AnalyticsRelayService } from './analytics-relay.service';
import type { AuthenticatedUser } from '../types/user.types';
import type { AnalyticsEventRequest } from '@contracts/analytics';

const OPERATOR = '11111111-1111-4111-8111-111111111111';

function service(env: Record<string, string>) {
  const config = {
    get: (key: string) => env[key],
  } as unknown as ConfigService;
  return new AnalyticsRelayService(config);
}

const enabled = {
  ANALYTICS_RELAY_ENABLED: 'true',
  GA_MEASUREMENT_ID: 'G-TEST',
  GA_API_SECRET: 'secret',
  SUPPORT_OPERATOR_USER_ID: OPERATOR,
};

const request: AnalyticsEventRequest = {
  clientId: '0b5f2c4e-1d2a-4b7c-9e11-1f2a3b4c5d6e',
  platform: 'android',
  appVersion: '0.1.3',
  event: { name: 'game_finish', params: { result: 'winner' } },
};

const player = {
  id: '22222222-2222-4222-8222-222222222222',
  isAnonymous: true,
} as AuthenticatedUser;

describe('AnalyticsRelayService', () => {
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    global.fetch = fetchMock;
  });

  it('sends nothing while the switch is off', async () => {
    await service({ ...enabled, ANALYTICS_RELAY_ENABLED: 'false' }).send(
      request,
      player,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards the event with the platform, version and engagement time', async () => {
    await service(enabled).send(request, player);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('measurement_id=G-TEST');
    expect(url).toContain('api_secret=secret');
    expect(JSON.parse(init.body as string)).toEqual({
      client_id: request.clientId,
      events: [
        {
          name: 'game_finish',
          params: {
            result: 'winner',
            app_platform: 'android',
            app_version: '0.1.3',
            engagement_time_msec: 1,
          },
        },
      ],
    });
  });

  it('marks the operator as internal traffic', async () => {
    await service(enabled).send(request, {
      id: OPERATOR,
      isAnonymous: false,
    } as AuthenticatedUser);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string) as {
      events: { params: Record<string, unknown> }[];
    };
    expect(body.events[0].params.traffic_type).toBe('internal');
  });

  it('drops events past 60 per user per minute', async () => {
    const relay = service(enabled);
    for (let i = 0; i < 61; i += 1) await relay.send(request, player, 1_000);
    expect(fetchMock).toHaveBeenCalledTimes(60);
    await relay.send(request, player, 61_000);
    expect(fetchMock).toHaveBeenCalledTimes(61);
  });

  it('does not throw when GA4 cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(
      service(enabled).send(request, player),
    ).resolves.toBeUndefined();
  });
});
