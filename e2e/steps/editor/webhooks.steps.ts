import { expect } from '@playwright/test';
import { poll } from '../../support/inbox';
import { Given, Then, When } from '../fixtures';

/** What the editor «Kim» may do: manage webhooks, and read what theirs sends. */
const KIM_PERMISSIONS = [
  'CAN_GET_WEBHOOKS',
  'CAN_MANAGE_WEBHOOKS',
  'CAN_GET_ARTICLE',
  'CAN_GET_PAGE',
];
const READ_PAGES = 'CAN_GET_PAGE';

/** The dispatcher runs every five seconds, and at once when kicked. */
const DISPATCHED = { timeout: 30_000, interval: 1_000 };

Given('the target sends webhooks', async ({ data, $testInfo }) => {
  const features = await data.features();

  $testInfo.skip(!features.includes('webhooks'), 'needs the feature webhooks on the target');
});

Given(
  'an editor {string} who may manage webhooks and read articles and pages',
  async ({ data }, alias: string) => {
    await data.createStaff(alias, KIM_PERMISSIONS);
  }
);

Given(
  '{string} set up a webhook {string} for published articles and pages',
  async ({ data }, creatorAlias: string, webhookAlias: string) => {
    await data.createWebhook(webhookAlias, data.get('reader', creatorAlias), [
      'article.published',
      'page.published',
    ]);
  }
);

When(
  '{string} sends a test event {string} to the webhook {string}',
  async ({ data }, _creatorAlias: string, eventType: string, webhookAlias: string) => {
    await data.sendWebhookTestEvent(data.get('webhook', webhookAlias), eventType);
  }
);

When('{string} may no longer read pages', async ({ data }, alias: string) => {
  await data.setStaffPermissions(
    data.get('reader', alias),
    KIM_PERMISSIONS.filter(permission => permission !== READ_PAGES)
  );
});

Then(
  'the delivery log shows an attempt to deliver {string} to the webhook {string}',
  async ({ data }, eventType: string, webhookAlias: string) => {
    const webhook = data.get('webhook', webhookAlias);
    const delivery = await poll(
      async () =>
        (await data.webhookState(webhook)).deliveries.find(
          candidate => candidate.eventType === eventType && candidate.attempts.length > 0
        ),
      { ...DISPATCHED, message: `no attempt to deliver ${eventType} was logged` }
    );

    expect(delivery.isTest, 'marked as a test event').toBe(true);
    // The receiver's address never resolves, so the attempt is logged with why.
    expect(delivery.attempts[0].error, 'the reason no answer came').toBeTruthy();
  }
);

Then('the webhook {string} is active', async ({ data }, webhookAlias: string) => {
  const { status } = await data.webhookState(data.get('webhook', webhookAlias));

  expect(status).toBe('active');
});

Then(
  'the webhook {string} is paused because its creator may no longer read {string}',
  async ({ data }, webhookAlias: string, permission: string) => {
    const webhook = data.get('webhook', webhookAlias);
    const paused = await poll(
      async () => {
        const state = await data.webhookState(webhook);

        return state.status === 'paused' ? state : undefined;
      },
      { ...DISPATCHED, message: 'the webhook was not paused' }
    );

    expect(paused.statusReason).toContain(permission);
  }
);

Then(
  'the delivery log shows that {string} was refused for the webhook {string} without reaching it',
  async ({ data }, eventType: string, webhookAlias: string) => {
    const { deliveries } = await data.webhookState(data.get('webhook', webhookAlias));
    const delivery = deliveries.find(candidate => candidate.eventType === eventType);

    expect(delivery, `a delivery of ${eventType}`).toBeDefined();
    expect(delivery?.status).toBe('failed');
    expect(delivery?.attempts.map(({ responseStatus }) => responseStatus)).toEqual([null]);
  }
);
