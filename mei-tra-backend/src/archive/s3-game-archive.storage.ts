import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
  DeleteObjectCommand,
  GetPublicAccessBlockCommand,
  GetBucketVersioningCommand,
} from '@aws-sdk/client-s3';
import type { IGameArchiveStorage } from './interfaces/game-archive-storage.interface';
import type { StoredArchiveObject } from '../types/game-archive.types';
export class S3GameArchiveStorage implements IGameArchiveStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}
  /** A versioned bucket would retain deleted object versions, violating account erasure. */
  async verifyConfiguration(): Promise<void> {
    const options = { abortSignal: AbortSignal.timeout(10_000) };
    const access = await this.client.send(
      new GetPublicAccessBlockCommand({ Bucket: this.bucket }),
      options,
    );
    const block = access.PublicAccessBlockConfiguration;
    if (
      !block?.BlockPublicAcls ||
      !block.BlockPublicPolicy ||
      !block.IgnorePublicAcls ||
      !block.RestrictPublicBuckets
    )
      throw new Error('archive_bucket_must_be_private');
    const versioning = await this.client.send(
      new GetBucketVersioningCommand({ Bucket: this.bucket }),
      options,
    );
    if (versioning.Status)
      throw new Error('archive_bucket_must_be_unversioned');
  }
  private check(key: string): void {
    if (!/^matches\/[0-9a-f-]{36}\//i.test(key) || key.includes('..'))
      throw new Error('invalid_archive_key');
  }
  async get(key: string): Promise<StoredArchiveObject | null> {
    this.check(key);
    try {
      const r = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
        { abortSignal: AbortSignal.timeout(10_000) },
      );
      if (!r.Body || !r.ETag) throw new Error('missing_archive_object');
      return {
        body: Buffer.from(await r.Body.transformToByteArray()),
        etag: r.ETag,
      };
    } catch (e) {
      if ((e as { name?: string }).name === 'NoSuchKey') return null;
      throw new Error('archive_object_read_failed');
    }
  }
  async put(
    key: string,
    body: Buffer,
    condition?: { etag?: string; absent?: boolean },
  ): Promise<void> {
    this.check(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: key.endsWith('.gz')
          ? 'application/gzip'
          : 'application/json',
        ServerSideEncryption: 'AES256',
        IfMatch: condition?.etag,
        IfNoneMatch: condition?.absent ? '*' : undefined,
      }),
      { abortSignal: AbortSignal.timeout(10_000) },
    );
  }
  async remove(key: string): Promise<void> {
    this.check(key);
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(10_000) },
    );
  }
  async purge(prefix: string, keep?: string): Promise<void> {
    this.check(prefix);
    let continuation: string | undefined;
    do {
      const r = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuation,
        }),
        { abortSignal: AbortSignal.timeout(10_000) },
      );
      const keys = (r.Contents ?? []).flatMap((x) =>
        x.Key && x.Key !== keep ? [{ Key: x.Key }] : [],
      );
      if (keys.length) {
        const deleted = await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: keys, Quiet: true },
          }),
          { abortSignal: AbortSignal.timeout(10_000) },
        );
        if (deleted.Errors?.length) throw new Error('archive_partial_delete');
      }
      continuation = r.NextContinuationToken;
    } while (continuation);
  }
}
