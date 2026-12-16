// このモックは、テストが GA4 の中継先へ通信しないように trackEvent を空の関数にする。
jest.mock('@/lib/analytics', () => ({
  trackEvent: jest.fn(() => Promise.resolve()),
  resetAnalyticsClientIdForTests: jest.fn(),
}));
