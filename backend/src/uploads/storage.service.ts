import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  chmod,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { resolve, sep } from 'node:path';

import { isValidUploadFilename } from './uploads.config.js';

type S3Config = {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
  prefix: string;
};

type S3Module = typeof import('@aws-sdk/client-s3');

@Injectable()
export class StorageService {
  private readonly localDir: string;
  private readonly s3: S3Config | null;
  private s3Module: Promise<S3Module> | null = null;

  constructor(config: ConfigService) {
    this.localDir = resolve(config.get<string>('UPLOAD_DIR') ?? './uploads');

    const bucket = config.get<string>('S3_BUCKET');
    const region = config.get<string>('S3_REGION');
    const endpoint = config.get<string>('S3_ENDPOINT');
    const accessKeyId = config.get<string>('S3_ACCESS_KEY_ID');
    const secretAccessKey = config.get<string>('S3_SECRET_ACCESS_KEY');
    const publicBaseUrl = config.get<string>('S3_PUBLIC_URL');

    if (bucket) {
      // Fail closed: partial S3 config would silently fall back to local disk.
      if (
        !region ||
        !accessKeyId ||
        !secretAccessKey ||
        !publicBaseUrl
      ) {
        throw new Error(
          'S3_BUCKET requires S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_PUBLIC_URL.',
        );
      }

      this.s3 = {
        bucket,
        region,
        endpoint: endpoint || undefined,
        accessKeyId,
        secretAccessKey,
        publicBaseUrl: publicBaseUrl.replace(/\/+$/, ''),
        prefix: (config.get<string>('S3_PREFIX') ?? 'uploads').replace(
          /^\/+|\/+$/g,
          '',
        ),
      };
    } else {
      this.s3 = null;
    }
  }

  async save(filename: string, data: Buffer): Promise<string> {
    if (!isValidUploadFilename(filename)) {
      throw new Error('Invalid upload filename.');
    }

    if (this.s3) {
      const { PutObjectCommand } = await this.getS3();
      const client = await this.getClient();

      await client.send(
        new PutObjectCommand({
          Bucket: this.s3.bucket,
          Key: this.objectKey(filename),
          Body: data,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );

      return `${this.s3.publicBaseUrl}/${this.objectKey(filename)}`;
    }

    const dir = this.localDir;

    await mkdir(dir, { recursive: true, mode: 0o750 });
    await chmod(dir, 0o750);

    const target = this.resolveLocalPath(filename);

    // Flag "wx" refuses to overwrite an existing file with the same UUID.
    await writeFile(target, data, { mode: 0o640, flag: 'wx' });
    await chmod(target, 0o640);

    return `/uploads/${filename}`;
  }

  async read(filename: string): Promise<Buffer | null> {
    if (!isValidUploadFilename(filename)) return null;

    if (this.s3) {
      const { GetObjectCommand } = await this.getS3();
      const client = await this.getClient();

      try {
        const result = await client.send(
          new GetObjectCommand({
            Bucket: this.s3.bucket,
            Key: this.objectKey(filename),
          }),
        );

        if (!result.Body) return null;

        return Buffer.from(await result.Body.transformToByteArray());
      } catch {
        return null;
      }
    }

    try {
      return await readFile(this.resolveLocalPath(filename));
    } catch {
      return null;
    }
  }

  async delete(filename: string): Promise<void> {
    if (!isValidUploadFilename(filename)) return;

    if (this.s3) {
      const { DeleteObjectCommand } = await this.getS3();
      const client = await this.getClient();

      await client.send(
        new DeleteObjectCommand({
          Bucket: this.s3.bucket,
          Key: this.objectKey(filename),
        }),
      );

      return;
    }

    await rm(this.resolveLocalPath(filename), { force: true });
  }

  private resolveLocalPath(filename: string): string {
    const target = resolve(this.localDir, filename);

    // Defense in depth: the resolved path must stay inside the upload directory.
    if (!target.startsWith(`${this.localDir}${sep}`)) {
      throw new Error('Invalid upload path.');
    }

    return target;
  }

  private objectKey(filename: string): string {
    const prefix = this.s3?.prefix;
    return prefix ? `${prefix}/${filename}` : filename;
  }

  private async getS3(): Promise<S3Module> {
    this.s3Module ??= import('@aws-sdk/client-s3');
    return this.s3Module;
  }

  private async getClient() {
    const s3 = this.s3;
    if (!s3) throw new Error('S3 is not configured.');

    const { S3Client } = await this.getS3();

    return new S3Client({
      region: s3.region,
      endpoint: s3.endpoint,
      forcePathStyle: Boolean(s3.endpoint),
      credentials: {
        accessKeyId: s3.accessKeyId,
        secretAccessKey: s3.secretAccessKey,
      },
    });
  }
}
