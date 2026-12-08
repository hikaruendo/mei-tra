import {
  S3Client,
  PutObjectCommand,
  DeleteObjectsCommand,
  GetPublicAccessBlockCommand,
  GetBucketVersioningCommand,
} from '@aws-sdk/client-s3';
import { S3GameArchiveStorage } from './s3-game-archive.storage';

describe('S3 archive boundary', () => {
  const setup = () => {
    const send = jest.fn<
      Promise<Record<string, unknown>>,
      [unknown, unknown?]
    >();
    return {
      send,
      storage: new S3GameArchiveStorage(
        { send } as unknown as S3Client,
        'private-test-bucket',
      ),
    };
  };
  it('requires all public access blocks and rejects even suspended bucket versioning', async () => {
    const { send, storage } = setup();
    const PublicAccessBlockConfiguration = {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    };
    send
      .mockResolvedValueOnce({ PublicAccessBlockConfiguration })
      .mockResolvedValueOnce({});
    await expect(storage.verifyConfiguration()).resolves.toBeUndefined();
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetPublicAccessBlockCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetBucketVersioningCommand);
    send
      .mockResolvedValueOnce({ PublicAccessBlockConfiguration })
      .mockResolvedValueOnce({ Status: 'Suspended' });
    await expect(storage.verifyConfiguration()).rejects.toThrow('unversioned');
    send.mockResolvedValueOnce({
      PublicAccessBlockConfiguration: {
        ...PublicAccessBlockConfiguration,
        RestrictPublicBuckets: false,
      },
    });
    await expect(storage.verifyConfiguration()).rejects.toThrow('private');
  });
  it('scopes writes to a match prefix with encryption and conditional publication', async () => {
    const { send, storage } = setup();
    send.mockResolvedValue({});
    await storage.put(
      'matches/50000001-0000-4000-8000-000000000001/manifest.json',
      Buffer.from('{}'),
      { etag: 'etag-1' },
    );
    const command = send.mock.calls[0][0] as PutObjectCommand;
    expect(command.input).toMatchObject({
      ServerSideEncryption: 'AES256',
      IfMatch: 'etag-1',
    });
    await expect(
      storage.put('public/secret', Buffer.from('x')),
    ).rejects.toThrow('invalid_archive_key');
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('does not report a partially failed purge as complete', async () => {
    const { send, storage } = setup();
    send.mockResolvedValueOnce({
      Contents: [
        { Key: 'matches/50000001-0000-4000-8000-000000000001/chunks/1' },
      ],
    });
    send.mockResolvedValueOnce({ Errors: [{ Code: 'AccessDenied' }] });
    await expect(
      storage.purge('matches/50000001-0000-4000-8000-000000000001/'),
    ).rejects.toThrow('partial_delete');
    expect(send.mock.calls[1][0]).toBeInstanceOf(DeleteObjectsCommand);
  });
});
