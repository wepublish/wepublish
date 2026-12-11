import { APIResponse, request as playwrightRequest } from '@playwright/test';
import { test as base, createBdd } from 'playwright-bdd';
import { ApiClient, createAdminClient } from '../support/api-client';
import { BexioTestCompany } from '../support/bexio';
import { env, missingCapabilities } from '../support/env';
import {
  Entity,
  nextRunId,
  seededFaker,
  TestData,
} from '../support/factories';
import { ImapInbox } from '../support/imap-inbox';
import { Inbox, mailBackend } from '../support/inbox';
import { MailchimpTestAudience } from '../support/mailchimp';
import { MailpitInbox } from '../support/mailpit';
import { ResendInbox } from '../support/resend-inbox';
import { SimulatedCheckout } from '../support/simulated-payment';
import { FlowQuery } from '../support/subscription-flows';
import type { LoadRun } from '../support/load';

/** Per-scenario state shared between steps. Extend as new steps need it. */
export type ScenarioContext = {
  response?: APIResponse;
  /** Synthetic data by the alias the Gherkin gives it (`"Paid story"`). */
  entities: Map<string, Entity>;
  /** Alias of the article the reader has open. */
  currentArticle?: string;
  /** The open we.publish invoice of a reader and its subscription, by reader alias. */
  openInvoices: Map<string, { invoiceId: string; subscriptionId: string }>;
  /** bexio invoices the scenario made the provider create; canceled afterwards. */
  bexioInvoices: number[];
  /** A reader's subscription with what picks its subscription flow, by reader alias. */
  subscriptions: Map<string, FlowQuery & { id: string }>;
  /** When the scenario started, less some slack for the server's clock. */
  startedAt: Date;
  /** The renewal load test's readers and nightly run (`@load`). */
  load?: LoadRun;
};

type TestFixtures = {
  ctx: ScenarioContext;
  /** Skips the scenario when a capability tag (@mutating, @mail, …) is not configured. */
  capabilities: void;
  /** Creates synthetic data through the API and deletes it after the scenario. */
  data: TestData;
  inbox: Inbox;
  /**
   * Mail from outside servers (bexio), not from the target's API; needs
   * @inbound-mail. Skips the scenario when today's quota is nearly used.
   */
  inboundInbox: ResendInbox;
  /** The bexio test company; needs @bexio. */
  bexio: BexioTestCompany;
  /** The Mailchimp test audience; needs @mailchimp. Deletes the scenario's readers from it afterwards. */
  mailchimp: MailchimpTestAudience;
  checkout: SimulatedCheckout;
};

type WorkerFixtures = {
  /** Admin GraphQL client, logged in once per worker on first use. */
  adminApi: () => Promise<ApiClient>;
};

/**
 * Shared test instance for all step files. Add custom fixtures (page objects,
 * per-scenario state) here via `base.extend`, then import `Given/When/Then`
 * from this file, never directly from `playwright-bdd`.
 */
export const test = base.extend<TestFixtures, WorkerFixtures>({
  // eslint-disable-next-line no-empty-pattern
  ctx: async ({}, use) => {
    await use({
      entities: new Map(),
      openInvoices: new Map(),
      bexioInvoices: [],
      subscriptions: new Map(),
      startedAt: new Date(Date.now() - 30_000),
    });
  },

  capabilities: [
    async ({ $tags }, use, testInfo) => {
      const missing = missingCapabilities($tags);

      if (!testInfo.project.use.baseURL) {
        missing.push(`no ${testInfo.project.name} URL for this target`);
      }

      testInfo.skip(missing.length > 0, missing.join(', '));
      await use();
    },
    { auto: true },
  ],

  // Known bug: the simulated checkout page is served with helmet's CSP
  // `form-action 'self'`, and Chrome then blocks the 303 back to the website
  // whenever API and website are different origins. Bypassed for @payment
  // only, until libs/payment/api widens form-action for that page.
  bypassCSP: async ({ $tags }, use) => {
    await use($tags.includes('@payment'));
  },

  adminApi: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const request = await playwrightRequest.newContext();
      let client: Promise<ApiClient> | undefined;

      await use(() => (client ??= createAdminClient(request)));
      await request.dispose();
    },
    { scope: 'worker' },
  ],

  data: async ({ adminApi, ctx, $tags }, use, testInfo) => {
    const data = new TestData(
      adminApi,
      seededFaker(testInfo.titlePath.join(' › ')),
      () => nextRunId(testInfo.workerIndex),
      ctx.entities,
      // readers of @mailchimp scenarios end up in the real audience
      $tags.includes('@mailchimp') ? env.mailchimp?.emailDomain : undefined
    );

    await use(data);
    await data.cleanup();
  },

  inbox: async ({ request }, use) => {
    // Some slack for the clock of the mail server and its whole-second dates.
    const since = new Date(Date.now() - 30_000);
    const inbox =
      mailBackend(env) === 'mailpit' && env.mailpitUrl ?
        new MailpitInbox(request, env.mailpitUrl)
      : env.imap ?
        new ImapInbox(env.imap, since, {
          purgeOlderThanDays: env.imapPurgeOlderThanDays,
          keepMails: env.keepMails,
        })
      : undefined;

    if (!inbox) {
      throw new Error(
        'No inbox configured; tag the scenario with @mail (see e2e/README.md).'
      );
    }

    await use(inbox);
    await inbox.close();
  },

  inboundInbox: async ({ request }, use, testInfo) => {
    if (!env.resend) {
      throw new Error(
        'No inbound inbox configured; tag the scenario with @inbound-mail (see e2e/README.md).'
      );
    }

    const inbox = new ResendInbox(request, env.resend, new Date(Date.now() - 30_000));
    const used = await inbox.receivedToday();

    // A full mailbox would fail the scenario for a reason that is not a bug.
    testInfo.skip(
      used >= env.resendDailyBudget,
      `Resend daily quota nearly used: ${used} mails today, budget ${env.resendDailyBudget}`
    );

    await use(inbox);
    await inbox.close();
  },

  bexio: async ({ request, ctx }, use) => {
    if (!env.bexio) {
      throw new Error('No bexio test company configured; tag the scenario with @bexio (see e2e/README.md).');
    }

    const bexio = new BexioTestCompany(request, env.bexio);

    await use(bexio);

    for (const id of ctx.bexioInvoices) {
      await bexio.cancel(id).catch(error =>
        console.warn(`[e2e] could not cancel bexio invoice ${id}: ${(error as Error).message}`)
      );
    }
  },

  mailchimp: async ({ request, ctx }, use) => {
    if (!env.mailchimp) {
      throw new Error('No Mailchimp test audience configured; tag the scenario with @mailchimp (see e2e/README.md).');
    }

    const audience = new MailchimpTestAudience(request, env.mailchimp);

    await use(audience);

    for (const entity of ctx.entities.values()) {
      if (entity.kind === 'reader') {
        await audience.remove(entity.email).catch(error =>
          console.warn(`[e2e] could not delete ${entity.email} in Mailchimp: ${(error as Error).message}`)
        );
      }
    }
  },

  checkout: async ({ page }, use) => {
    await use(new SimulatedCheckout(page));
  },
});

export const { Given, When, Then } = createBdd(test);
