import { ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { memoryStorage } from 'multer';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AllExceptionsFilter } from '../common/all-exceptions.filter.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard, OriginGuard } from '../auth/guards.js';
import { AdminUploadsController } from './admin-uploads.controller.js';
import { ImageProcessingService } from './image-processing.service.js';
import { ParseImagePipe } from './image-validation.pipe.js';
import { StorageService } from './storage.service.js';
import { UploadsQueue } from './uploads.queue.js';
import {
  UploadRateLimitGuard,
  UploadRateLimiter,
} from './upload-rate-limiter.service.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

async function makePng(width = 200, height = 200): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 30, b: 30 },
    },
  })
    .png()
    .toBuffer();
}

async function makeJpegWithExif(): Promise<Buffer> {
  return sharp({
    create: {
      width: 200,
      height: 200,
      channels: 3,
      background: { r: 30, g: 120, b: 200 },
    },
  })
    .jpeg()
    .withExif({ IFD0: { ImageDescription: 'secret-location' } })
    .toBuffer();
}

async function makeTransparentPng(): Promise<Buffer> {
  const data = Buffer.alloc(100 * 100 * 4, 0);

  for (let i = 0; i < 100 * 100; i += 1) {
    data[i * 4] = 20;
    data[i * 4 + 1] = 20;
    data[i * 4 + 2] = 20;
    data[i * 4 + 3] = i % 100 < 50 ? 255 : 0;
  }

  return sharp(data, {
    raw: { width: 100, height: 100, channels: 4 },
  })
    .png()
    .toBuffer();
}

describe('Uploads API', () => {
  let uploadDir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;

  // Guards are stubbed so tests do not need a database connection.
  async function buildApp() {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MulterModule.register({
          storage: memoryStorage(),
          limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2 },
        }),
      ],
      controllers: [AdminUploadsController, UploadsController],
      providers: [
        UploadsService,
        ImageProcessingService,
        StorageService,
        ParseImagePipe,
        UploadRateLimiter,
        {
          // Replaces Redis with an in-process queue that runs the worker logic.
          provide: UploadsQueue,
          inject: [ImageProcessingService],
          useFactory: (images: ImageProcessingService) => ({
            processAndStore: (input: {
              buffer: Buffer;
              detectedMime: 'image/jpeg' | 'image/png' | 'image/webp';
              mode: 'default' | 'cutout';
            }) => images.processAndStore(input, input.mode),
          }),
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: {
          switchToHttp: () => { getRequest: () => { user?: unknown } };
        }) => {
          context.switchToHttp().getRequest().user = {
            id: 'admin-1',
            email: 'admin@zenphi.test',
            name: 'Admin',
            role: 'admin',
          };
          return true;
        },
      })
      .overrideGuard(AdminGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(OriginGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(UploadRateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    const appRef = moduleRef.createNestApplication();

    appRef.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    appRef.useGlobalFilters(new AllExceptionsFilter());
    await appRef.init();

    return appRef;
  }

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'zenphi-uploads-'));
    process.env.UPLOAD_DIR = uploadDir;
    app = await buildApp();
  });

  afterAll(async () => {
    await app?.close();
    delete process.env.UPLOAD_DIR;
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  it('aceita JPEG/PNG válido, converte para WebP com UUID e sem EXIF', async () => {
    const jpeg = await makeJpegWithExif();
    const response = await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', jpeg, 'photo.jpg')
      .expect(201);

    expect(response.body).toMatchObject({
      format: 'webp',
      mode: 'default',
      url: expect.stringMatching(
        /^\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/,
      ),
    });

    const saved = await readFile(join(uploadDir, response.body.filename));
    const meta = await sharp(saved).metadata();

    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(200);

    const text = saved.toString('latin1');
    expect(text).not.toContain('secret-location');

    // Public read route serves the same bytes with safe headers.
    const read = await request(app.getHttpServer())
      .get(response.body.url)
      .expect(200);

    expect(read.headers['content-type']).toBe('image/webp');
    expect(read.headers['x-content-type-options']).toBe('nosniff');
    expect(read.headers['cache-control']).toContain('immutable');
    expect(read.headers['content-security-policy']).toBe("default-src 'none'");
  });

  it('rejeita arquivo disfarçado (texto com extensão .jpg) com 415', async () => {
    const fake = Buffer.from('MZ fake executable content');

    const response = await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', fake, { filename: 'malware.jpg', contentType: 'image/jpeg' })
      .expect(415);

    expect(response.body.message).toBe(
      'Formato inválido. Envie uma imagem JPEG, PNG ou WebP.',
    );
  });

  it('rejeita arquivo acima de 5 MB com 413 e mensagem clara', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 10, 1);

    const response = await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', big, { filename: 'big.png', contentType: 'image/png' })
      .expect(413);

    expect(response.body.message).toContain('Arquivo muito grande');
  });

  it('FileInterceptor recusa mais de um arquivo no campo file', async () => {
    const png = await makePng();
    const response = await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', png, 'a.png')
      .attach('file', png, 'b.png');

    expect(response.status).toBe(400);
  });

  it('rejeita imagem corrompida e dimensões fora do limite com 400', async () => {
    const validPng = await makePng();
    const corrupted = validPng.subarray(0, 60);

    await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', corrupted, 'broken.png')
      .expect(400);

    const tiny = await makePng(10, 10);

    const tinyResponse = await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', tiny, 'tiny.png')
      .expect(400);

    expect(tinyResponse.body.message).toContain('pelo menos 50x50');

    const huge = await makePng(4097, 50);

    const hugeResponse = await request(app.getHttpServer())
      .post('/admin/uploads')
      .attach('file', huge, 'huge.png')
      .expect(400);

    expect(hugeResponse.body.message).toContain('no máximo 4096x4096');
  });

  it('modo cutout exige transparência e preserva alfa', async () => {
    const opaque = await makePng(100, 100);

    const rejected = await request(app.getHttpServer())
      .post('/admin/uploads?mode=cutout')
      .attach('file', opaque, 'opaque.png')
      .expect(400);

    expect(rejected.body.message).toContain('fundo transparente');

    const transparent = await makeTransparentPng();

    const response = await request(app.getHttpServer())
      .post('/admin/uploads?mode=cutout')
      .attach('file', transparent, 'cutout.png')
      .expect(201);

    const saved = await readFile(join(uploadDir, response.body.filename));
    const meta = await sharp(saved).metadata();

    expect(meta.format).toBe('webp');
    expect(meta.hasAlpha).toBe(true);
  });

  it('rejeita modo inválido na query com 400', async () => {
    const png = await makePng();

    const response = await request(app.getHttpServer())
      .post('/admin/uploads?mode=weird')
      .attach('file', png, 'a.png')
      .expect(400);

    expect(JSON.stringify(response.body.message)).toContain('Modo de imagem inválido');
  });

  it('rota pública recusa nome fora do padrão UUID', async () => {
    await request(app.getHttpServer())
      .get('/uploads/..%2F..%2Fetc%2Fpasswd')
      .expect(404);
    await request(app.getHttpServer())
      .get('/uploads/whatever.webp')
      .expect(404);
  });
});
