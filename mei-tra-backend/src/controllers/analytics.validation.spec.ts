import { BadRequestException } from '@nestjs/common';
import { parseAnalyticsEventRequest } from './analytics.validation';

const base = {
  clientId: '0b5f2c4e-1d2a-4b7c-9e11-1f2a3b4c5d6e',
  platform: 'ios',
  appVersion: '0.1.3',
};

describe('parseAnalyticsEventRequest', () => {
  it('accepts each event the app sends', () => {
    for (const event of [
      { name: 'login', params: { method: 'apple' } },
      { name: 'sign_up', params: { method: 'upgrade' } },
      {
        name: 'room_create',
        params: { game_mode: 'pro', com_strength: 'strong' },
      },
      { name: 'room_join' },
      { name: 'game_start', params: { spectator: false } },
      { name: 'game_finish', params: { result: 'winner' } },
    ]) {
      expect(parseAnalyticsEventRequest({ ...base, event }).event).toEqual({
        name: event.name,
        params: event.params ?? {},
      });
    }
  });

  it.each([
    ['an unknown event name', { name: 'purchase', params: {} }],
    [
      'a value outside the list',
      { name: 'login', params: { method: 'facebook' } },
    ],
    [
      'an extra parameter',
      { name: 'login', params: { method: 'email', email: 'a@b.c' } },
    ],
    [
      'a missing parameter',
      { name: 'room_create', params: { game_mode: 'pro' } },
    ],
    [
      'free text with spaces',
      { name: 'game_finish', params: { result: 'my name' } },
    ],
    ['a wrong type', { name: 'game_start', params: { spectator: 'no' } }],
  ])('rejects %s', (_label, event) => {
    expect(() => parseAnalyticsEventRequest({ ...base, event })).toThrow(
      BadRequestException,
    );
  });

  it('rejects a bad client id or platform', () => {
    const event = { name: 'room_join' };
    expect(() =>
      parseAnalyticsEventRequest({ ...base, clientId: 'x', event }),
    ).toThrow(BadRequestException);
    expect(() =>
      parseAnalyticsEventRequest({ ...base, platform: 'windows', event }),
    ).toThrow(BadRequestException);
  });
});
