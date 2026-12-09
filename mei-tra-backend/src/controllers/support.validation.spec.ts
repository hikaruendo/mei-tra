import {
  parseSupportCursor,
  parseSupportInboxView,
  parseSupportSubmission,
  parseSupportSettings,
  parseSupportStatus,
} from './support.validation';
import { safeSupportContent } from '../domain/support-content';

describe('support.validation', () => {
  afterEach(() => jest.restoreAllMocks());
  it('validates paging cursors without truncating PostgreSQL microseconds', () => {
    const cursor = {
      id: '10000001-0000-4000-8000-000000000001',
      updatedAt: '2026-12-06T12:00:00.123456+00:00',
    };
    expect(parseSupportCursor(JSON.stringify(cursor))).toEqual(cursor);
    expect(parseSupportCursor(undefined)).toBeUndefined();
    for (const value of [
      '',
      'null',
      '[]',
      '{}',
      JSON.stringify({ ...cursor, id: 'not-a-uuid' }),
      JSON.stringify({ ...cursor, updatedAt: 'today' }),
    ])
      expect(() => parseSupportCursor(value)).toThrow('Invalid cursor');
  });
  it('validates metadata and never trusts arbitrary route text', () => {
    const value = {
      requestId: '10000001-0000-4000-8000-000000000001',
      body: 'feedback',
      locale: 'ja',
      context: { screen: 'room', token: 'secret' },
    };
    expect(parseSupportSubmission(value).context).toEqual({ screen: 'room' });
    expect(
      parseSupportSubmission({ ...value, aiConsentVersion: 1 })
        .aiConsentVersion,
    ).toBe(1);
    expect(() =>
      parseSupportSubmission({ ...value, aiConsentVersion: 2 }),
    ).toThrow();
    expect(() =>
      parseSupportSubmission({
        ...value,
        context: { screen: 'https://evil.invalid/?token=secret' },
      }),
    ).toThrow();
    expect(safeSupportContent('How to make an explosive step-by-step')).toBe(
      false,
    );
    expect(safeSupportContent('The COM is too strong')).toBe(true);
  });
  it('validates operator settings and status without forwarding extra fields', () => {
    const settings = {
      paused: false,
      provider: 'api',
      rollout: 'operators',
      pilotIds: [],
    };
    expect(
      parseSupportSettings({ ...settings, unexpected: 'ignored' }),
    ).toEqual(settings);
    expect(parseSupportStatus({ status: 'done' })).toBe('done');
    expect(() =>
      parseSupportSettings({ ...settings, paused: 'false' }),
    ).toThrow('Invalid settings');
    expect(() =>
      parseSupportSettings({ ...settings, pilotIds: ['not-a-uuid'] }),
    ).toThrow('Invalid settings');
    expect(() => parseSupportStatus({ status: 'unknown' })).toThrow(
      'Invalid status',
    );
  });
});

it('validates operator inbox views while keeping old clients compatible', () => {
  expect(parseSupportInboxView(undefined)).toBe('all');
  expect(parseSupportInboxView('open')).toBe('open');
  expect(parseSupportInboxView('all')).toBe('all');
  for (const value of ['', 'done', ['open'], null])
    expect(() => parseSupportInboxView(value)).toThrow();
});
