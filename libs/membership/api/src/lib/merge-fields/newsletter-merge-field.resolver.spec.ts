import { ForbiddenException } from '@nestjs/common';
import {
  CanGetMailchimpSyncSettings,
  CanGetNewsletterCampaigns,
  CanGetUsers,
} from '@wepublish/permissions';
import { NewsletterMergeFieldResolver } from './newsletter-merge-field.resolver';
import { NewsletterMergeFieldService } from './newsletter-merge-field.service';

const session = (permissions: string[]) =>
  ({
    type: 'user',
    user: { id: 'editor-1' },
    roles: [{ id: 'role-1', permissionIDs: permissions }],
  }) as any;

const setup = () => {
  const service = { list: vi.fn(async () => []) };

  return {
    service,
    resolver: new NewsletterMergeFieldResolver(
      service as unknown as NewsletterMergeFieldService
    ),
  };
};

describe('NewsletterMergeFieldResolver', () => {
  // The sync integration and the newsletter both use the definitions, so
  // either may read them.
  it.each([
    ['the sync integration', CanGetMailchimpSyncSettings.id],
    ['newsletters', CanGetNewsletterCampaigns.id],
  ])('lets someone who may see %s read them', async (_what, id) => {
    const { resolver, service } = setup();

    await resolver.newsletterMergeFieldDefinitions(session([id]));

    expect(service.list).toHaveBeenCalled();
  });

  it('turns everyone else away', async () => {
    const { resolver, service } = setup();

    await expect(
      resolver.newsletterMergeFieldDefinitions(session([CanGetUsers.id]))
    ).rejects.toThrow(ForbiddenException);
    expect(service.list).not.toHaveBeenCalled();
  });
});
