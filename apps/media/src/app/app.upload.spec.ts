import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NodeAdapter } from '@nestjs/platform-node';
import { type AddressInfo } from 'node:net';
import { DragonflyConnection } from '@wepublish/dragonfly/api';
import { FakeDragonfly } from '@wepublish/dragonfly/api/testing';
import { JwtAuthGuard, MediaTenants } from '@wepublish/media/api';
import { AppModule } from './app.module';

const storage = {
  accessKey: 'access',
  secretKey: 'secret',
  uploadBucket: 'uploaded',
  transformationBucket: 'transformed',
  publicHost: 'https://media.example',
};

const ENV = {
  S3_ENDPOINT: 's3.example',
  S3_PORT: '443',
  MEDIA_TENANTS: JSON.stringify({ bajour: storage, tsri: storage }),
  API_URL: 'http://{tenant}-api',
  APP_RELEASE_ID: '2026.10.1',
};

describe('AppController uploads over HTTP', () => {
  let app: INestApplication | undefined;
  let saveImage: MockInstance;

  beforeEach(() => {
    Object.entries(ENV).forEach(([name, value]) => vi.stubEnv(name, value));
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  const start = async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DragonflyConnection)
      .useValue(new FakeDragonfly())
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.init();
    saveImage = vi
      .spyOn(app.get(MediaTenants).get('bajour').media, 'saveImage')
      .mockResolvedValue({
        size: 1234,
        format: 'png',
        width: 10,
        height: 20,
      } as never);
    await app.listen(0);

    const { port } = app.getHttpServer().address() as AddressInfo;

    return `http://127.0.0.1:${port}`;
  };

  it('runs on the node:http adapter', async () => {
    await start();

    expect(app?.getHttpAdapter().getType()).toBe('node');
  });

  it('parses a multipart upload and hands the buffer to the media service', async () => {
    const base = await start();
    const body = new FormData();
    body.append(
      'file',
      new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }),
      'logo.png'
    );

    const res = await fetch(`${base}/bajour?imageId=image-1`, {
      method: 'POST',
      body,
    });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      id: 'image-1',
      fileSize: 1234,
      mimeType: 'image/png',
      width: 10,
      height: 20,
    });
    expect(saveImage).toHaveBeenCalledWith(
      'image-1',
      Buffer.from([1, 2, 3, 4])
    );
  });

  it('knows no tenant that is not configured', async () => {
    const base = await start();
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array([1])], { type: 'image/png' }));

    const res = await fetch(`${base}/unknown?imageId=image-1`, {
      method: 'POST',
      body,
    });

    expect(res.status).toBe(404);
    expect(saveImage).not.toHaveBeenCalled();
  });

  it('keeps the uploads of each tenant apart', async () => {
    const base = await start();
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array([1])], { type: 'image/png' }));
    const tsri = vi
      .spyOn(
        (app as INestApplication).get(MediaTenants).get('tsri').media,
        'saveImage'
      )
      .mockResolvedValue({ size: 1, format: 'png' } as never);

    await fetch(`${base}/tsri?imageId=image-1`, { method: 'POST', body });

    expect(tsri).toHaveBeenCalled();
    expect(saveImage).not.toHaveBeenCalled();
  });

  it('answers the pod probes without a tenant', async () => {
    const base = await start();

    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it("answers a tenant API's health check only for a configured tenant", async () => {
    const base = await start();

    expect((await fetch(`${base}/bajour/health`)).status).toBe(200);
    expect((await fetch(`${base}/unknown/health`)).status).toBe(404);
  });

  it('rejects a file whose type the image validator does not support', async () => {
    const base = await start();
    const body = new FormData();
    body.append(
      'file',
      new Blob([new Uint8Array([1])], { type: 'application/zip' }),
      'bundle.zip'
    );

    const res = await fetch(`${base}/bajour?imageId=image-1`, {
      method: 'POST',
      body,
    });

    expect(res.status).toBe(400);
    expect(saveImage).not.toHaveBeenCalled();
  });
});
