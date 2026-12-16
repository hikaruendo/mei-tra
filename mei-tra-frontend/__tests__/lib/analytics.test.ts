import {
  INTERNAL_TRAFFIC_KEY,
  markInternalTraffic,
  trackEvent,
} from '@/lib/analytics';

describe('analytics', () => {
  afterEach(() => {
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
