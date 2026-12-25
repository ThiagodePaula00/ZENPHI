import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { constants } from 'node:fs';
import { chmod, mkdir, open, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve, sep } from 'node:path';

import { uploadMaxBytes } from './uploads.config.js';

const TEMP_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.upload$/;

export function isValidTempUploadFile(name: string): boolean {
  return TEMP_FILE_PATTERN.test(name);
}

/**
 * Stores the uploaded image in a shared volume between the API and the worker.
 * Queue jobs carry only the random temp filename, never the image bytes.
 */
@Injectable()
export class UploadTempService {
  private readonly tempDir: string;
  private readonly maxBytes: number;

  constructor(config: ConfigService) {
    const uploadDir = resolve(
      config.get<string>('UPLOAD_DIR')?.trim() || './uploads',
    );
    const configured = config.get<string>('UPLOAD_TMP_DIR')?.trim();
    this.tempDir = resolve(configured || join(uploadDir, '.upload-tmp'));
    this.maxBytes = uploadMaxBytes();
  }

  async write(buffer: Buffer): Promise<string> {
    const name = `${randomUUID()}.upload`;
    const target = this.resolvePath(name);

    await mkdir(this.tempDir, { recursive: true, mode: 0o700 });
    await chmod(this.tempDir, 0o700);

    // Flag "wx" refuses to overwrite an existing file with the same UUID.
    const handle = await open(target, 'wx', 0o600);
    let written = false;

    try {
      await handle.writeFile(buffer);
      written = true;
    } finally {
      await handle.close();

      // Remove a partial file when writing fails, so it cannot linger.
      if (!written) await rm(target, { force: true }).catch(() => undefined);
    }

    return name;
  }

  async read(name: string): Promise<Buffer | null> {
    if (!isValidTempUploadFile(name)) return null;

    const target = this.resolvePath(name);
    let handle: Awaited<ReturnType<typeof open>> | undefined;

    try {
      // O_NOFOLLOW blocks symlink tricks inside the shared volume.
      handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
      const info = await handle.stat();

      if (!info.isFile() || info.size <= 0 || info.size > this.maxBytes) {
        return null;
      }

      const buffer = await handle.readFile();
      return buffer.length > 0 && buffer.length <= this.maxBytes ? buffer : null;
    } catch {
      return null;
    } finally {
      await handle?.close().catch(() => undefined);
    }
  }

  async remove(name: string): Promise<void> {
    if (!isValidTempUploadFile(name)) return;

    await rm(this.resolvePath(name), { force: true });
  }

  private resolvePath(name: string): string {
    const target = resolve(this.tempDir, name);

    // Defense in depth: the resolved path must stay inside the temp directory.
    if (!target.startsWith(`${this.tempDir}${sep}`)) {
      throw new Error('Invalid upload temp path.');
    }

    return target;
  }
}
