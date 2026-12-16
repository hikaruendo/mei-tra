import {
  INTERNAL_TRAFFIC_KEY,
  markInternalTraffic,
  trackEvent,
  trackPendingOAuthLogin,
} from '@/lib/analytics';

describe('analytics', () => {
  const originalGaId = process.env.NEXT_PUBLIC_GA_ID;
  beforeEach(() => {
    process.env.NEXT_PUBLIC_GA_ID = 'G-TEST';
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_GA_ID = originalGaId;
    delete window.gtag;
    window.localStorage.clear();
  });

  it('does nothing when GA4 is not loaded', () => {
    expect(() =>
      trackEvent({ name: 'game_start', params: { spectator: false } }),
    ).not.toThrow();
  });

  it('sends the event and its params to gtag', () => {
    const gtag = jest.fn();
    window.gtag = gtag;
    trackEvent({ name: 'login', params: { method: 'guest' } });
    trackEvent({ name: 'room_join' });
    expect(gtag).toHaveBeenNthCalledWith(1, 'event', 'login', { method: 'guest' });
    expect(gtag).toHaveBeenNthCalledWith(2, 'event', 'room_join', {});
  });

  it('remembers the operator browser and tags the current page as internal', () => {
    const gtag = jest.fn();
    window.gtag = gtag;
    markInternalTraffic();
    expect(window.localStorage.getItem(INTERNAL_TRAFFIC_KEY)).toBe('1');
    expect(gtag).toHaveBeenCalledWith('set', { traffic_type: 'internal' });
  });
});

describe('trackPendingOAuthLogin', () => {
  const originalGaId = process.env.NEXT_PUBLIC_GA_ID;
  beforeEach(() => {
    process.env.NEXT_PUBLIC_GA_ID = 'G-TEST';
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_GA_ID = originalGaId;
    delete window.gtag;
    document.cookie = 'meitra_oauth_login=; Max-Age=0; Path=/';
    jest.useRealTimers();
  });

  it('sends login once for the cookie the OAuth callback set, then clears it', () => {
    const gtag = jest.fn();
    window.gtag = gtag;
    document.cookie = 'meitra_oauth_login=google; Path=/';
    trackPendingOAuthLogin();
    trackPendingOAuthLogin();
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith('event', 'login', { method: 'google' });
    expect(document.cookie).not.toContain('meitra_oauth_login=google');
  });

  it('waits for gtag when GA4 is still loading', () => {
    jest.useFakeTimers();
    document.cookie = 'meitra_oauth_login=google; Path=/';
    trackPendingOAuthLogin();
    const gtag = jest.fn();
    window.gtag = gtag;
    jest.advanceTimersByTime(500);
    expect(gtag).toHaveBeenCalledWith('event', 'login', { method: 'google' });
  });
});
