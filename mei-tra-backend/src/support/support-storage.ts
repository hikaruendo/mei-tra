import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectVersionsCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  GetBucketVersioningCommand,
  GetPublicAccessBlockCommand,
} from '@aws-sdk/client-s3';
import { supportHash } from './support-knowledge';
@Injectable()
export class SupportStorage {
  private readonly client: S3Client;
  private checked = false;
  private readonly bucket: string;
  constructor(config: ConfigService) {
    this.bucket = config.get<string>('SUPPORT_S3_BUCKET') || '';
    this.client = new S3Client({
      region: config.get<string>('SUPPORT_S3_REGION') || 'ap-northeast-1',
      maxAttempts: 1,
      requestHandler: { requestTimeout: 10000, connectionTimeout: 3000 },
    });
  }
  get configured(): boolean {
    return Boolean(this.bucket);
  }
  private key(key: string) {
    if (!/^support\/[a-f0-9-]{36}\.json$/.test(key))
      throw new Error('invalid_object_key');
  }
  private async check() {
    if (!this.bucket) throw new Error('storage_unconfigured');
    if (this.checked) return;
    const block = await this.client.send(
      new GetPublicAccessBlockCommand({ Bucket: this.bucket }),
    );
    const b = block.PublicAccessBlockConfiguration;
    if (
      !b?.BlockPublicAcls ||
      !b.IgnorePublicAcls ||
      !b.BlockPublicPolicy ||
      !b.RestrictPublicBuckets
    )
      throw new Error('storage_not_private');
    this.checked = true;
  }
  async put(key: string, value: unknown): Promise<string> {
    this.key(key);
    await this.check();
    if (Buffer.byteLength(JSON.stringify(value), 'utf8') > 250000)
      throw new Error('artifact_too_large');
    const hash = supportHash(value);
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: JSON.stringify(value),
          ContentType: 'application/json',
          ServerSideEncryption: 'AES256',
          IfNoneMatch: '*',
        }),
      );
    } catch (error: unknown) {
      if (!(error instanceof Error) || error.name !== 'PreconditionFailed')
        throw new Error('storage_write_failed');
      const old = await this.get(key);
      if (supportHash(old) !== hash) throw new Error('artifact_conflict');
    }
    return hash;
  }
  async get(key: string): Promise<unknown> {
    this.key(key);
    await this.check();
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!result.Body || (result.ContentLength ?? 0) > 250000)
      throw new Error('artifact_invalid');
    try {
      return JSON.parse(await result.Body.transformToString()) as unknown;
    } catch {
      throw new Error('artifact_invalid');
    }
  }
  async remove(key: string): Promise<void> {
    this.key(key);
    await this.check();
    const versioning = await this.client.send(
      new GetBucketVersioningCommand({ Bucket: this.bucket }),
    );
    if (versioning.Status) {
      let KeyMarker: string | undefined;
      let VersionIdMarker: string | undefined;
      do {
        const list = await this.client.send(
          new ListObjectVersionsCommand({
            Bucket: this.bucket,
            Prefix: key,
            KeyMarker,
            VersionIdMarker,
          }),
        );
        const versions = [
          ...(list.Versions ?? []),
          ...(list.DeleteMarkers ?? []),
        ]
          .filter((x) => x.Key === key && x.VersionId)
          .map((x) => ({ Key: key, VersionId: x.VersionId }));
        if (versions.length) {
          const deleted = await this.client.send(
            new DeleteObjectsCommand({
              Bucket: this.bucket,
              Delete: { Objects: versions, Quiet: true },
            }),
          );
          if (deleted.Errors?.length) throw new Error('storage_delete_failed');
        }
        KeyMarker = list.IsTruncated ? list.NextKeyMarker : undefined;
        VersionIdMarker = list.NextVersionIdMarker;
      } while (KeyMarker);
    } else
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
  }
  async inventory(): Promise<{ key: string; modified: Date }[]> {
    await this.check();
    const entries: { key: string; modified: Date }[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: 'support/',
          ContinuationToken: token,
        }),
      );
      for (const row of page.Contents ?? [])
        if (
          row.Key &&
          row.LastModified &&
          /^support\/[a-f0-9-]{36}\.json$/.test(row.Key)
        )
          entries.push({ key: row.Key, modified: row.LastModified });
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return entries;
  }
}
