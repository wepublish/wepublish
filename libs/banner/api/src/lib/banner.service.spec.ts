import { Test, TestingModule } from '@nestjs/testing';
import { Banner, LoginStatus, PrismaClient } from '@prisma/client';
import { BannerService } from './banner.service';
import { BannerDocumentType } from './banner.model';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { BANNER_SHARED_NAMESPACES } from '../index';
import type { Mock } from 'vitest';

describe('BannerService', () => {
  let service: BannerService;
  let prisma: PrismaClient;

  const pages = [
    { id: '1', title: 'Page 1' },
    { id: '2', title: 'Page 2' },
  ];

  const banner = {
    id: '1',
    createdAt: new Date('2023-01-01'),
    modifiedAt: new Date('2023-01-01'),
    title: 'Test Banner',
    text: 'Test Banner Text',
    cta: null,
    imageId: null,
    active: true,
    delay: 0,
    html: null,
    embedUrl: null,
    showOnArticles: true,
    showOnPages: pages,
    showForLoginStatus: LoginStatus.ALL,
    collapsible: true,
    hideForMinutes: 24 * 60,
  } as Banner;

  it('shares the banners through Dragonfly', () => {
    expect(BANNER_SHARED_NAMESPACES).toEqual(['banners']);
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        NamespacedCacheTestingModule.forRoot({
          sharedNamespaces: BANNER_SHARED_NAMESPACES,
        }),
      ],
      providers: [
        BannerService,
        {
          provide: PrismaClient,
          useValue: {
            banner: {
              findUnique: vi.fn(),
              findMany: vi.fn(),
              findFirst: vi.fn(),
              create: vi.fn(),
              update: vi.fn(),
              delete: vi.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<BannerService>(BannerService);
    prisma = module.get<PrismaClient>(PrismaClient);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findOne', () => {
    it('should return a banner', async () => {
      vi.spyOn(prisma.banner, 'findUnique').mockResolvedValue(banner);
      expect(await service.findOne('1')).toEqual(banner);
    });

    it('should return null if banner not found', async () => {
      vi.spyOn(prisma.banner, 'findUnique').mockResolvedValue(null);
      expect(await service.findOne('1')).toBeNull();
    });
  });

  describe('findAll', () => {
    it('should return an array of banners', async () => {
      const banners = [banner];
      vi.spyOn(prisma.banner, 'findMany').mockResolvedValue(banners);
      expect(await service.findAll({ skip: 0, take: 10 })).toEqual(banners);
    });
  });

  describe('findMany', () => {
    it.each([
      {
        documentType: BannerDocumentType.ARTICLE,
        loggedIn: false,
        hasSubscription: false,
        hasPaywallBypass: false,
      },
      {
        documentType: BannerDocumentType.ARTICLE,
        loggedIn: true,
        hasSubscription: false,
        hasPaywallBypass: false,
      },
      {
        documentType: BannerDocumentType.ARTICLE,
        loggedIn: true,
        hasSubscription: true,
        hasPaywallBypass: true,
      },
      // Page
      {
        documentType: BannerDocumentType.PAGE,
        loggedIn: false,
        hasSubscription: false,
        hasPaywallBypass: false,
      },
      {
        documentType: BannerDocumentType.PAGE,
        loggedIn: true,
        hasSubscription: false,
        hasPaywallBypass: false,
      },
      {
        documentType: BannerDocumentType.PAGE,
        loggedIn: true,
        hasSubscription: true,
        hasPaywallBypass: true,
      },
    ])('should return the first active banner for %o', async values => {
      vi.spyOn(prisma.banner, 'findMany').mockResolvedValue([
        banner,
        {
          ...banner,
          showForLoginStatus: LoginStatus.LOGGED_IN,
        },
        {
          ...banner,
          showForLoginStatus: LoginStatus.LOGGED_OUT,
        },
        {
          ...banner,
          showForLoginStatus: LoginStatus.SUBSCRIBED,
        },
        {
          ...banner,
          showForLoginStatus: LoginStatus.UNSUBSCRIBED,
        },
        {
          ...banner,
          showForLoginStatus: LoginStatus.PAYWALL_BYPASSED,
        },
      ]);

      expect(
        await service.findFirst({
          documentId: '1',
          ...values,
        })
      ).toMatchSnapshot();
      expect((prisma.banner.findMany as Mock).mock.calls[0]).toMatchSnapshot();
    });

    it('should return null if no banner found', async () => {
      vi.spyOn(prisma.banner, 'findMany').mockResolvedValue([]);
      expect(
        await service.findFirst({
          documentType: BannerDocumentType.ARTICLE,
          documentId: '1',
          loggedIn: true,
          hasSubscription: false,
          hasPaywallBypass: false,
        })
      ).toBeFalsy();

      expect((prisma.banner.findMany as Mock).mock.calls[0]).toMatchSnapshot();
    });

    it('should return null if document type is neither ARTICLE nor PAGE', async () => {
      expect(
        await service.findFirst({
          documentType: 'INVALID' as unknown as BannerDocumentType,
          documentId: '1',
          loggedIn: true,
          hasSubscription: false,
          hasPaywallBypass: false,
        })
      ).toBeFalsy();

      expect(prisma.banner.findMany).not.toHaveBeenCalled();
    });
  });

  describe('findPages', () => {
    it('should return an array of pages associated with the banner', async () => {
      vi.spyOn(prisma.banner, 'findUnique').mockResolvedValue(banner);
      expect(await service.findPages('1')).toEqual(pages);
    });

    it('should return an empty array if banner not found', async () => {
      vi.spyOn(prisma.banner, 'findUnique').mockResolvedValue(null);
      expect(await service.findPages('1')).toEqual([]);
    });
  });

  describe('create', () => {
    it('should create a new banner', async () => {
      const createBannerInput = {
        name: 'Test Banner',
        title: 'Test Banner Title',
        text: 'Test Banner Text',
        active: true,
        showOnArticles: true,
        delay: 0,
        actions: [],
        showOnPages: [],
        showForLoginStatus: LoginStatus.ALL,
        collapsible: true,
        hideForMinutes: 24 * 60,
      };
      vi.spyOn(prisma.banner, 'create').mockResolvedValue(banner);
      expect(await service.create(createBannerInput)).toEqual(banner);
    });
  });

  describe('update', () => {
    it('should update a banner', async () => {
      const updatedBanner = { ...banner, name: 'Updated Banner' };
      const updateBannerInput = {
        id: '1',
        name: 'Updated Banner',
        title: 'Updated Banner Title',
        text: 'Updated Banner Text',
        active: true,
        showOnArticles: true,
        delay: 0,
        actions: [],
        showOnPages: [],
        showForLoginStatus: LoginStatus.ALL,
        collapsible: true,
        hideForMinutes: 24 * 60,
      };
      vi.spyOn(prisma.banner, 'update').mockResolvedValue(updatedBanner);
      expect(await service.update(updateBannerInput)).toEqual(updatedBanner);
    });

    const updateData = async (input: Record<string, unknown>) => {
      vi.spyOn(prisma.banner, 'update').mockResolvedValue(banner);
      await service.update({ id: '1', active: false, ...input } as never);

      return (prisma.banner.update as Mock).mock.calls[0][0].data;
    };

    it('keeps the actions and pages when they are left out', async () => {
      const data = await updateData({});

      expect(data).not.toHaveProperty('actions');
      expect(data).not.toHaveProperty('showOnPages');
      expect(data.active).toBe(false);
    });

    it('removes the image when the image id is left out', async () => {
      expect((await updateData({})).imageId).toBeNull();
    });

    it('replaces the actions with the sent list', async () => {
      const actions = [
        { label: 'Abo', url: 'https://example.com', style: 'outline' },
      ];

      expect((await updateData({ actions })).actions).toEqual({
        deleteMany: {},
        create: actions,
      });
    });

    it.each([[[]], [null]])('removes all actions for %j', async actions => {
      expect((await updateData({ actions })).actions).toEqual({
        deleteMany: {},
        create: [],
      });
    });

    it('replaces the pages with the sent list', async () => {
      expect(
        (await updateData({ showOnPages: [{ id: '2' }] })).showOnPages
      ).toEqual({ set: [], connect: [{ id: '2' }] });
    });

    it.each([[[]], [null]])('removes all pages for %j', async showOnPages => {
      const { set, connect } = (await updateData({ showOnPages })).showOnPages;

      expect(set).toEqual([]);
      expect(connect ?? []).toEqual([]);
    });
  });

  describe('delete', () => {
    it('should delete a banner', async () => {
      vi.spyOn(prisma.banner, 'delete').mockResolvedValue(banner);
      expect(await service.delete('1')).toBeUndefined();
    });
  });

  describe('cache', () => {
    const args = {
      documentType: BannerDocumentType.ARTICLE,
      documentId: 'article-1',
      loggedIn: false,
      hasSubscription: false,
      hasPaywallBypass: false,
    };

    it('serves the primary banner from the cache', async () => {
      const findMany = vi
        .spyOn(prisma.banner, 'findMany')
        .mockResolvedValue([banner]);

      await service.findFirst(args);
      const second = await service.findFirst(args);

      expect(findMany).toHaveBeenCalledTimes(1);
      expect(second?.id).toBe('1');
    });

    it('remembers that there is no banner', async () => {
      const findMany = vi
        .spyOn(prisma.banner, 'findMany')
        .mockResolvedValue([]);

      await service.findFirst(args);
      const second = await service.findFirst(args);

      expect(findMany).toHaveBeenCalledTimes(1);
      expect(second).toBeUndefined();
    });

    it('caches the primary banner per audience', async () => {
      const findMany = vi
        .spyOn(prisma.banner, 'findMany')
        .mockResolvedValue([banner]);

      await service.findFirst(args);
      await service.findFirst({ ...args, loggedIn: true });

      expect(findMany).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['created', () => service.create({ title: 'New', actions: [] } as never)],
      ['updated', () => service.update({ id: '1', actions: [] } as never)],
      ['deleted', () => service.delete('1')],
    ])(
      'loads the primary banner again after a banner was %s',
      async (_, change) => {
        const findMany = vi
          .spyOn(prisma.banner, 'findMany')
          .mockResolvedValue([banner]);
        vi.spyOn(prisma.banner, 'create').mockResolvedValue(banner);
        vi.spyOn(prisma.banner, 'update').mockResolvedValue(banner);
        vi.spyOn(prisma.banner, 'delete').mockResolvedValue(banner);

        await service.findFirst(args);
        await change();
        await service.findFirst(args);

        expect(findMany).toHaveBeenCalledTimes(2);
      }
    );
  });
});
