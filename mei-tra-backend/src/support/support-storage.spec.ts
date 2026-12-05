import { ConfigService } from '@nestjs/config';
import { SupportStorage } from './support-storage';
import { supportHash } from './support-knowledge';

const mockSend = jest.fn<
  Promise<Record<string, unknown>>,
  [{ input: Record<string, unknown> }]
>();
jest.mock('@aws-sdk/client-s3', () => {
  const actual =
    jest.requireActual<typeof import('@aws-sdk/client-s3')>(
      '@aws-sdk/client-s3',
    );
  return {
    ...actual,
    S3Client: jest.fn().mockImplementation(() => ({ send: mockSend })),
  };
});
const key = 'support/10000001-0000-4000-8000-000000000001.json';
const privateBucket = {
  PublicAccessBlockConfiguration: {
    BlockPublicAcls: true,
    IgnorePublicAcls: true,
    BlockPublicPolicy: true,
    RestrictPublicBuckets: true,
  },
};
describe('private support artifacts', () => {
  beforeEach(() => mockSend.mockReset());
  const storage = () =>
    new SupportStorage(new ConfigService({ SUPPORT_S3_BUCKET: 'test' }));
  it('refuses to put data in a bucket without all public-access blocks', async () => {
    const send = mockSend.mockResolvedValue({});
    await expect(storage().put(key, { input: 'redacted' })).rejects.toThrow(
      'storage_not_private',
    );
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('uses immutable encrypted writes and verifies an existing object on conflict', async () => {
    const value = { input: 'redacted' };
    const send = mockSend
      .mockResolvedValueOnce(privateBucket)
      .mockRejectedValueOnce(
        Object.assign(new Error('conflict'), { name: 'PreconditionFailed' }),
      )
      .mockResolvedValueOnce({
        Body: { transformToString: async () => JSON.stringify(value) },
      });
    expect(await storage().put(key, value)).toBe(supportHash(value));
    expect(send.mock.calls[1][0].input).toMatchObject({
      IfNoneMatch: '*',
      ServerSideEncryption: 'AES256',
    });
  });
  it('rejects a conflicting body instead of treating every 412 as success', async () => {
    mockSend
      .mockResolvedValueOnce(privateBucket)
      .mockRejectedValueOnce(
        Object.assign(new Error('conflict'), { name: 'PreconditionFailed' }),
      )
      .mockResolvedValueOnce({
        Body: { transformToString: async () => '{"old":true}' },
      });
    await expect(storage().put(key, { fresh: true })).rejects.toThrow(
      'artifact_conflict',
    );
  });
  it('deletes all versions and delete markers, and keeps failures retryable', async () => {
    const send = mockSend
      .mockResolvedValueOnce(privateBucket)
      .mockResolvedValueOnce({ Status: 'Enabled' })
      .mockResolvedValueOnce({
        Versions: [{ Key: key, VersionId: 'old' }],
        DeleteMarkers: [{ Key: key, VersionId: 'marker' }],
      })
      .mockResolvedValueOnce({ Errors: [{ Key: key, Code: 'AccessDenied' }] });
    await expect(storage().remove(key)).rejects.toThrow(
      'storage_delete_failed',
    );
    expect(send.mock.calls[3][0].input).toMatchObject({
      Delete: {
        Objects: [
          { Key: key, VersionId: 'old' },
          { Key: key, VersionId: 'marker' },
        ],
      },
    });
  });
});
