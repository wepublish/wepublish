import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SyncProviderSettingsService } from '@wepublish/settings/api';
import { MailchimpSyncService } from './mailchimp-sync.service';
import { MailchimpSyncResolver } from './mailchimp-sync.resolver';
import { MailchimpAudienceWebhookService } from './mailchimp-audience-webhook.service';
import { ClickTrackingExtension } from './extensions/click-tracking.extension';
import { MailchimpAudienceEvidenceService } from './mailchimp-audience-evidence';
import { MailchimpCampaignClicksService } from './mailchimp-campaign-clicks';

vi.mock('@mailchimp/mailchimp_marketing', () => ({
  __esModule: true,
  default: {
    setConfig: vi.fn(),
    lists: {
      getAllLists: vi.fn().mockResolvedValue({ lists: [] }),
      getListMembersInfo: vi
        .fn()
        .mockResolvedValue({ members: [], total_items: 0 }),
      getListMergeFields: vi.fn().mockResolvedValue({ merge_fields: [] }),
      getListInterestCategories: vi.fn().mockResolvedValue({ categories: [] }),
      listInterestCategoryInterests: vi.fn(),
      setListMember: vi.fn(),
    },
    batches: { start: vi.fn(), status: vi.fn() },
  },
}));

const configs = [
  {
    id: 'mailchimp-sync',
    enabled: true,
    decryptedApiKey: 'apikey-us1',
    mailchimp_listId: 'list-1',
    mailchimp_mergeFieldMappings: [],
    mailchimp_interestGroupMappings: [],
    mailchimp_defaultInterestGroupIds: [],
    mailchimp_extensions: {},
  },
  {
    id: 'switched-off',
    enabled: false,
    decryptedApiKey: 'apikey-us1',
    mailchimp_listId: 'list-1',
    mailchimp_mergeFieldMappings: [],
    mailchimp_interestGroupMappings: [],
    mailchimp_defaultInterestGroupIds: [],
    mailchimp_extensions: {},
  },
];

const prisma = {
  settingSyncProvider: {
    findUnique: vi.fn(
      async ({ where: { id } }: { where: { id: string } }) =>
        configs.find(config => config.id === id) ?? null
    ),
    findMany: vi.fn(async () => configs.map(({ id }) => ({ id }))),
  },
  user: { findMany: vi.fn().mockResolvedValue([]) },
  subscription: { findMany: vi.fn().mockResolvedValue([]) },
  mailchimpSyncError: {
    findMany: vi.fn().mockResolvedValue([]),
    count: vi.fn().mockResolvedValue(0),
    deleteMany: vi.fn(),
    upsert: vi.fn(),
  },
};

const settings = {
  getEnabledSyncConfigs: vi.fn(async () =>
    configs.filter(config => config.enabled)
  ),
  getSyncConfig: vi.fn(async (id: string) => {
    const config = configs.find(config => config.id === id);

    if (!config) {
      throw new NotFoundException(
        `Sync Provider Setting with id ${id} not found`
      );
    }

    return config;
  }),
  updateSyncResult: vi.fn(),
};

describe('Mailchimp sync config ids', () => {
  let resolver: MailchimpSyncResolver;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module = await Test.createTestingModule({
      providers: [
        MailchimpSyncResolver,
        MailchimpSyncService,
        { provide: PrismaClient, useValue: prisma },
        { provide: SyncProviderSettingsService, useValue: settings },
        { provide: MailchimpAudienceWebhookService, useValue: {} },
        { provide: ClickTrackingExtension, useValue: { execute: vi.fn() } },
        {
          provide: MailchimpAudienceEvidenceService,
          useValue: { record: vi.fn().mockResolvedValue({ recorded: 0 }) },
        },
        {
          provide: MailchimpCampaignClicksService,
          useValue: {
            record: vi.fn().mockResolvedValue({ campaigns: 0, recorded: 0 }),
          },
        },
      ],
    }).compile();

    resolver = module.get(MailchimpSyncResolver);
  });

  describe('an id that does not exist', () => {
    it('is refused by triggerMailchimpSync', async () => {
      const trigger = async () => resolver.triggerMailchimpSync('made-up');

      await expect(trigger()).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is refused by dryRunMailchimpSync', async () => {
      await expect(
        resolver.dryRunMailchimpSync('made-up')
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is refused by mailchimpSyncErrors instead of answering no errors', async () => {
      await expect(
        resolver.mailchimpSyncErrors('made-up')
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is refused by deleteAllMailchimpSyncErrors', async () => {
      await expect(
        resolver.deleteAllMailchimpSyncErrors('made-up')
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.mailchimpSyncError.deleteMany).not.toHaveBeenCalled();
    });

    it('is refused by mailchimpSyncProgress', async () => {
      const progress = async () => resolver.mailchimpSyncProgress('made-up');

      await expect(progress()).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is refused by mailchimpLists', async () => {
      await expect(resolver.mailchimpLists('made-up')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('is refused with the ids that exist, as /mcp cannot read syncProviderSettings', async () => {
      await expect(resolver.mailchimpSyncErrors('made-up')).rejects.toThrow(
        'Mailchimp sync config "made-up" not found. Existing ids: "mailchimp-sync", "switched-off".'
      );
    });

    it('says when no config exists at all', async () => {
      prisma.settingSyncProvider.findMany.mockResolvedValueOnce([]);

      await expect(resolver.mailchimpSyncErrors('made-up')).rejects.toThrow(
        'Mailchimp sync config "made-up" not found. Existing ids: none.'
      );
    });
  });

  describe('a config that is switched off', () => {
    it('is refused by triggerMailchimpSync, saying it is switched off', async () => {
      const trigger = async () => resolver.triggerMailchimpSync('switched-off');

      await expect(trigger()).rejects.toBeInstanceOf(BadRequestException);
      await expect(trigger()).rejects.toThrow(/switched off/);
    });

    it('leaves no progress behind after a refused trigger', async () => {
      const trigger = async () => resolver.triggerMailchimpSync('switched-off');
      const progress = async () =>
        resolver.mailchimpSyncProgress('switched-off');

      await trigger().catch(() => undefined);

      await expect(progress()).resolves.toBeNull();
    });

    it('is refused by dryRunMailchimpSync, saying it is switched off', async () => {
      await expect(
        resolver.dryRunMailchimpSync('switched-off')
      ).rejects.toThrow(/switched off/);
    });

    it('still answers mailchimpSyncErrors', async () => {
      await expect(
        resolver.mailchimpSyncErrors('switched-off')
      ).resolves.toEqual({ nodes: [], totalCount: 0 });
    });
  });

  describe('a config that is switched on', () => {
    it('starts the sync', async () => {
      const trigger = async () =>
        resolver.triggerMailchimpSync('mailchimp-sync');

      await expect(trigger()).resolves.toBe(true);
    });

    it('answers mailchimpSyncErrors', async () => {
      await expect(
        resolver.mailchimpSyncErrors('mailchimp-sync')
      ).resolves.toEqual({ nodes: [], totalCount: 0 });
    });

    it('deletes its sync errors', async () => {
      await expect(
        resolver.deleteAllMailchimpSyncErrors('mailchimp-sync')
      ).resolves.toBe(true);
      expect(prisma.mailchimpSyncError.deleteMany).toHaveBeenCalledWith({
        where: { syncProviderId: 'mailchimp-sync' },
      });
    });
  });
});
