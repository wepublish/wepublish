import { NewsletterCampaignService } from '../newsletter-campaign.service';
import { NewsletterStatsResolver } from './newsletter-stats.resolver';
import { NewsletterStatsService } from './newsletter-stats.service';

const setup = () => {
  const campaigns = { get: vi.fn(async (id: string) => ({ id })) };
  const stats = {
    report: vi.fn(async () => ({ recipients: 3 })),
    summary: vi.fn(async () => ({
      recipients: 3,
      delivered: 3,
      openRate: 0.5,
      clickThroughRate: null,
    })),
  };
  const resolver = new NewsletterStatsResolver(
    campaigns as unknown as NewsletterCampaignService,
    stats as unknown as NewsletterStatsService
  );

  return { resolver, campaigns, stats };
};

describe('NewsletterStatsResolver', () => {
  it('reports on a campaign that exists', async () => {
    const { resolver, campaigns, stats } = setup();
    campaigns.get.mockRejectedValueOnce(new Error('not found'));

    await expect(resolver.newsletterCampaignStats('gone')).rejects.toThrow(
      'not found'
    );
    await expect(resolver.newsletterCampaignStats('c1')).resolves.toEqual({
      recipients: 3,
    });
    expect(stats.report).toHaveBeenCalledWith('c1');
    expect(stats.report).toHaveBeenCalledTimes(1);
  });

  it('sums up only campaigns that were sent over SMTP', async () => {
    const { resolver, stats } = setup();

    await expect(
      resolver.statsSummary({ id: 'c1', sendStatus: null } as never)
    ).resolves.toBeNull();
    await expect(
      resolver.statsSummary({ id: 'c2', sendStatus: 'sent' } as never)
    ).resolves.toMatchObject({ openRate: 0.5 });
    expect(stats.summary).toHaveBeenCalledWith('c2');
    expect(stats.summary).toHaveBeenCalledTimes(1);
  });
});
