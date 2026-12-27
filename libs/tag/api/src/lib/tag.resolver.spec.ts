import { INestApplication } from '@nestjs/common';
import { TagType } from '@prisma/client';
import { createMock, PartialMocked } from '@wepublish/testing';
import { Test, TestingModule } from '@nestjs/testing';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriverConfig } from '@nestjs/apollo';
import { NodeAdapter } from '@nestjs/platform-node';
import { NodeApolloDriver } from '@wepublish/utils/api';
import { URLAdapter } from '@wepublish/nest-modules';
import { TagResolver } from './tag.resolver';
import { TagService } from './tag.service';
import request from 'supertest';
import { TagDataloader } from './tag.dataloader';

const TagList = `
  query TagList(
    $filter: TagFilter
    $cursorId: String
    $take: Int
    $skip: Int
    $order: SortOrder
    $sort: TagSort
  ) {
    tags(
      filter: $filter
      cursorId: $cursorId
      take: $take
      skip: $skip
      order: $order
      sort: $sort
    ) {
      nodes {
        id
        tag
        url
      }

      pageInfo {
        startCursor
        endCursor
        hasNextPage
        hasPreviousPage
      }

      totalCount
    }
  }
`;

describe('TagResolver', () => {
  let app: INestApplication;
  let tagService: PartialMocked<TagService>;
  let tagDataloader: PartialMocked<TagDataloader>;
  let urlAdapter: PartialMocked<URLAdapter>;

  beforeEach(async () => {
    tagService = createMock(TagService);
    tagDataloader = createMock(TagDataloader);
    urlAdapter = createMock(URLAdapter);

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
        TagResolver,
        {
          provide: TagService,
          useValue: tagService,
        },
        {
          provide: TagDataloader,
          useValue: tagDataloader,
        },
        {
          provide: URLAdapter,
          useValue: urlAdapter,
        },
      ],
    }).compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  test('can query a list of tags and return one tag with its URL', async () => {
    urlAdapter.getTagURL?.mockResolvedValue('url-id1');
    tagService.getTags?.mockResolvedValue({
      nodes: [
        {
          id: 'id1',
          tag: 'tag1',
          createdAt: new Date('2023-01-01'),
          description: [],
          main: false,
          modifiedAt: new Date('2023-01-01'),
          peerId: null,
          type: TagType.Article,
          color: '#ffffff',
          slateDescription: [],
        },
      ],
      pageInfo: {
        startCursor: 'id1',
        endCursor: 'id1',
        hasNextPage: false,
        hasPreviousPage: false,
      },
      totalCount: 1,
    });

    await request(app.getHttpServer())
      .post('')
      .send({
        query: TagList,
        variables: {
          filter: {
            tag: 'tag1',
          },
        },
      })
      .expect(response => {
        expect(tagService.getTags?.mock.calls).toMatchSnapshot();
        expect(urlAdapter.getTagURL?.mock.calls).toMatchSnapshot();
        expect(response.body.errors).toBeUndefined();
        expect(response.body.data).toMatchSnapshot();
      });
  });

  test('can query a list of tags and return a list of tags each with its URL', async () => {
    urlAdapter.getTagURL?.mockResolvedValueOnce('url-id2');
    urlAdapter.getTagURL?.mockResolvedValueOnce('url-id3');
    tagService.getTags?.mockResolvedValue({
      nodes: [
        {
          id: 'id2',
          tag: 'tag2',
          createdAt: new Date('2023-01-01'),
          description: [],
          main: false,
          modifiedAt: new Date('2023-01-01'),
          peerId: null,
          type: TagType.Article,
          color: '#ffffff',
          slateDescription: [],
        },
        {
          id: 'id3',
          tag: 'tag3',
          createdAt: new Date('2023-01-01'),
          description: [],
          main: false,
          modifiedAt: new Date('2023-01-01'),
          peerId: null,
          type: TagType.Article,
          color: '#ffffff',
          slateDescription: [],
        },
      ],
      pageInfo: {
        startCursor: 'id2',
        endCursor: 'id3',
        hasNextPage: false,
        hasPreviousPage: false,
      },
      totalCount: 2,
    });

    await request(app.getHttpServer())
      .post('')
      .send({
        query: TagList,
        variables: {
          filter: {
            type: TagType.Article,
            tags: ['tag2', 'tag3'],
          },
        },
      })
      .expect(response => {
        expect(tagService.getTags?.mock.calls).toMatchSnapshot();
        expect(urlAdapter.getTagURL?.mock.calls).toMatchSnapshot();
        expect(response.body.errors).toBeUndefined();
        expect(response.body.data).toMatchSnapshot();
      });
  });

  test.each([
    ['color', { color: '#006400' }],
    ['name', { tag: 'Klima' }],
  ])('keeps a main tag main when only its %s changes', async (_, changes) => {
    urlAdapter.getTagURL?.mockResolvedValue('url-id1');
    tagService.updateTag?.mockResolvedValue({
      id: 'id1',
      tag: 'Klima',
      createdAt: new Date('2023-01-01'),
      description: [],
      main: true,
      modifiedAt: new Date('2023-01-01'),
      peerId: null,
      type: TagType.Article,
      color: '#006400',
      slateDescription: [],
    });

    await request(app.getHttpServer())
      .post('')
      .send({
        query: `
            mutation UpdateTag($id: String!, $color: Color, $tag: String) {
              updateTag(id: $id, color: $color, tag: $tag) {
                id
              }
            }
          `,
        variables: { id: 'id1', ...changes },
      })
      .expect(response => {
        expect(response.body.errors).toBeUndefined();
        expect(tagService.updateTag?.mock.calls[0][0]).toEqual({
          id: 'id1',
          ...changes,
        });
      });
  });
});
