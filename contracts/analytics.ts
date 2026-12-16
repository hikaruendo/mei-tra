export type AnalyticsEvent =
  | { name: 'sign_up'; params: { method: 'email' | 'upgrade' } }
  | { name: 'login'; params: { method: 'email' | 'guest' | 'google' | 'apple' } }
  | { name: 'room_create'; params: { game_mode: string; com_strength: string } }
  | { name: 'room_join'; params?: Record<string, never> }
  | { name: 'game_start'; params: { spectator: boolean } }
  | { name: 'game_finish'; params: { result: string } };

export type AnalyticsEventName = AnalyticsEvent['name'];
export type AnalyticsAppPlatform = 'ios' | 'android' | 'web';

/** The body the mobile app POSTs to `/api/analytics/events`. */
export interface AnalyticsEventRequest {
  /** A random id the app keeps per install; GA4 counts users by it. */
  clientId: string;
  platform: AnalyticsAppPlatform;
  appVersion: string;
  event: AnalyticsEvent;
}

/** Allowed parameter names, and for each the values the backend accepts. */
export const ANALYTICS_EVENT_PARAMS: Record<
  AnalyticsEventName,
  Record<string, readonly (string | boolean)[] | 'text'>
> = {
  sign_up: { method: ['email', 'upgrade'] },
  login: { method: ['email', 'guest', 'google', 'apple'] },
  room_create: { game_mode: 'text', com_strength: 'text' },
  room_join: {},
  game_start: { spectator: [true, false] },
  game_finish: { result: 'text' },
};
