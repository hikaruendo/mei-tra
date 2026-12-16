import { resetAnalyticsClientIdForTests, trackEvent } from '@/lib/analytics';

jest.unmock('@/lib/analytics');

const mockStorage = new Map<string, string>();
let mockToken: string | null = 'token-1';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStorage.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStorage.delete(key);
    }),
  },
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => '0b5f2c4e-1d2a-4b7c-9e11-1f2a3b4c5d6e'),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '0.1.3' } },
}));

jest.mock('@/lib/config', () => ({
  config: { backendUrl: 'https://api.example.test' },
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({
        data: { session: mockToken ? { access_token: mockToken } : null },
      })),
    },
  },
}));

describe('trackEvent', () => {
  let fetchMock: jest.Mock;
  beforeEach(() => {
    mockStorage.clear();
    mockToken = 'token-1';
    resetAnalyticsClientIdForTests();
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    global.fetch = fetchMock;
  });

  it('posts the event with a client id kept across calls', async () => {
    await trackEvent({ name: 'login', params: { method: 'guest' } });
    await trackEvent({ name: 'room_join' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.test/api/analytics/events');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-1');
    expect(JSON.parse(init.body as string)).toEqual({
      clientId: '0b5f2c4e-1d2a-4b7c-9e11-1f2a3b4c5d6e',
      platform: 'ios',
      appVersion: '0.1.3',
      event: { name: 'login', params: { method: 'guest' } },
    });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string).event).toEqual({
      name: 'room_join',
      params: {},
    });
    expect(mockStorage.get('meitra.analytics.clientId')).toBe(
      '0b5f2c4e-1d2a-4b7c-9e11-1f2a3b4c5d6e',
    );
  });

  it('sends a held event once when two events go out together', async () => {
    mockToken = null;
    await trackEvent({ name: 'sign_up', params: { method: 'email' } });

    mockToken = 'token-1';
    await Promise.all([
      trackEvent({ name: 'login', params: { method: 'email' } }),
      trackEvent({ name: 'room_join' }),
    ]);
    const sent = fetchMock.mock.calls.map(
      ([, init]) => (JSON.parse((init as RequestInit).body as string) as { event: { name: string } }).event.name,
    );
    expect(sent).toEqual(['sign_up', 'login', 'room_join']);
  });

  it('holds an event without a session and sends it before the next one', async () => {
    mockToken = null;
    await trackEvent({ name: 'sign_up', params: { method: 'email' } });
    expect(fetchMock).not.toHaveBeenCalled();

    mockToken = 'token-1';
    await trackEvent({ name: 'login', params: { method: 'email' } });
    const sent = fetchMock.mock.calls.map(
      ([, init]) => (JSON.parse((init as RequestInit).body as string) as { event: { name: string } }).event.name,
    );
    expect(sent).toEqual(['sign_up', 'login']);
    expect(mockStorage.has('meitra.analytics.pending')).toBe(false);
  });

  it('swallows network failures', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(trackEvent({ name: 'room_join' })).resolves.toBeUndefined();
  });
});
