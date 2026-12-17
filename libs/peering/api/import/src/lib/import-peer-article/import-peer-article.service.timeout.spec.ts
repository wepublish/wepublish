import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { ImportPeerArticleService } from './import-peer-article.service';

vi.mock('@wepublish/article/api', () => ({
  ArticleDataloaderService: class {},
  mapArticleRevisionAuthors: (authors: unknown) => authors,
}));
vi.mock('@wepublish/block-content/api', () => ({
  BlockType: { Listicle: 'listicle', ImageGallery: 'imageGallery' },
}));
vi.mock('@wepublish/image/api', () => ({
  ImageFetcherService: class {},
  MediaAdapter: class {},
}));
vi.mock('@wepublish/peering/api', () => ({
  createSafeHostUrl: (host: string, path: string) => `${host}/${path}`,
  remote: {
    ArticleList: 'query ArticleList { articles { totalCount } }',
    ArticleDocument: 'query Article { article { id } }',
  },
}));
vi.mock('./peer-article.model', () => ({
  ImportArticleOptions: class {},
  PaginatedPeerArticles: class {},
  PeerArticleFilter: class {},
  PeerArticleListArgs: class {},
}));

const SHORT_MS = 500;

const article = {
  id: 'remote-1',
  createdAt: '2026-12-01T00:00:00Z',
  modifiedAt: '2026-12-01T00:00:00Z',
  publishedAt: '2026-12-01T00:00:00Z',
};

describe('ImportPeerArticleService peers that do not answer', () => {
  let server: Server;
  let host: string;
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url?.startsWith('/hangs')) {
        return;
      }

      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({
          data: {
            articles: {
              nodes: [article],
              totalCount: 1,
              pageInfo: { hasNextPage: false, hasPreviousPage: false },
            },
            article: { ...article, published: { authors: [], blocks: [] } },
          },
        })
      );
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const serviceWith = (
    peers: { id: string; name?: string; hostURL: string }[]
  ) =>
    new ImportPeerArticleService(
      {
        peer: {
          findMany: vi.fn().mockResolvedValue(peers),
          findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
            peers.find(({ id }) => id === where.id)
          ),
        },
      } as any,
      {} as any,
      {} as any,
      {} as any
    );

  it('gives every peer 10 seconds and lists the articles of the peers that answered', async () => {
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => realTimeout(SHORT_MS));
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const service = serviceWith([
      { id: 'silent', hostURL: `${host}/hangs` },
      { id: 'answering', hostURL: `${host}/answers` },
    ]);

    const found = await service.getArticles({ take: 10 } as any);

    expect(timeout).toHaveBeenCalledTimes(2);
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0][0])).toMatch(/abort/i);
    expect(found.totalCount).toBe(1);
    expect(found.nodes).toEqual([
      expect.objectContaining({ id: 'remote-1', peerId: 'answering' }),
    ]);
  });

  it('gives up on importing from a peer that does not answer within 10 seconds', async () => {
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation(() => realTimeout(SHORT_MS));
    const service = serviceWith([
      { id: 'silent', name: 'Partner', hostURL: `${host}/hangs` },
    ]);

    await expect(
      service.importArticle('silent', 'remote-1', {
        importAuthors: false,
        importContentImages: false,
      } as any)
    ).rejects.toThrow(
      'Partner did not answer within 10 seconds, so nothing was imported. Try again later.'
    );
    expect(timeout).toHaveBeenCalledWith(10_000);
  });
});
