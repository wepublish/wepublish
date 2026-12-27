import { ApolloDriverConfig } from '@nestjs/apollo';
import { NodeAdapter } from '@nestjs/platform-node';
import { NodeApolloDriver } from '@wepublish/utils/api';
import { INestApplication } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { ImageResolver } from './image.resolver';
import { ImageDataloaderService } from './image-dataloader.service';
import { MediaAdapter } from './media-adapter';
import { ImageService } from './image.service';
import type { Mock } from 'vitest';

const imageQuery = `
  query Image($id: String!) {
    image(id: $id) {
      id
      filename
    }
  }
`;

describe('ImageService', () => {
  let app: INestApplication;
  let imageDataloaderServiceMock: {
    [method in keyof ImageDataloaderService]?: Mock;
  };
  let mediaAdapterMock: { getImageURL: Mock };
  let imageServiceMock: { updateImage: Mock };

  beforeEach(async () => {
    imageServiceMock = { updateImage: vi.fn() };

    imageDataloaderServiceMock = {
      load: vi.fn(),
    };

    mediaAdapterMock = {
      getImageURL: vi.fn().mockReturnValue('https://example.com/image.jpg'),
    };

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        GraphQLModule.forRoot<ApolloDriverConfig>({
          driver: NodeApolloDriver,
          autoSchemaFile: true,
          path: '/',
          cache: 'bounded',
        }),
      ],
      providers: [
        ImageResolver,
        {
          provide: ImageDataloaderService,
          useValue: imageDataloaderServiceMock,
        },
        {
          provide: MediaAdapter,
          useValue: mediaAdapterMock,
        },
        {
          provide: PrismaClient,
          useValue: vi.fn(), // not used due to mocks but needs to be provided
        },
        {
          provide: ImageService,
          useValue: imageServiceMock,
        },
      ],
    }).compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  test('image', async () => {
    imageDataloaderServiceMock.load?.mockResolvedValue({
      id: '123',
      filename: '123.webp',
    });

    await request(app.getHttpServer())
      .post('')
      .send({
        query: imageQuery,
        variables: {
          id: '1234',
        },
      })
      .expect(200)
      .expect(res => {
        expect(
          imageDataloaderServiceMock.load?.mock.calls[0]
        ).toMatchSnapshot();
        expect(res.body.data.image).toMatchSnapshot();
      });
  });

  test('updateImage keeps the focal point when it is left out', async () => {
    imageServiceMock.updateImage.mockResolvedValue({ id: '123' });

    await request(app.getHttpServer())
      .post('')
      .send({
        query: `mutation { updateImage(id: "123", title: "New title") { id } }`,
      })
      .expect(200)
      .expect(res => {
        expect(res.body.errors).toBeUndefined();
      });

    expect(imageServiceMock.updateImage.mock.calls[0][0]).toEqual({
      id: '123',
      title: 'New title',
    });
  });
});
