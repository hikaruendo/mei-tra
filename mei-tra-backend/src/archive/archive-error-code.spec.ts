import { archiveErrorCode } from './archive-error-code';

describe('archiveErrorCode', () => {
  it('passes through our own archive codes', () => {
    expect(archiveErrorCode(new Error('archive_claim_failed'))).toBe(
      'archive_claim_failed',
    );
    expect(
      archiveErrorCode(new Error('archive_configuration_missing:AWS_REGION')),
    ).toBe('archive_configuration_missing:AWS_REGION');
  });

  it('reports only the class name of a provider error', () => {
    const error = new Error('Access Denied for key matches/secret-payload');
    error.name = 'AccessDenied';
    expect(archiveErrorCode(error)).toBe('AccessDenied');
  });

  it('hides plain messages and non-errors', () => {
    expect(archiveErrorCode(new Error('row {"hand":["A♠"]}'))).toBe('unknown');
    expect(archiveErrorCode('archive_claim_failed')).toBe('unknown');
  });
});
