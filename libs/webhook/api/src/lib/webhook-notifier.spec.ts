import type { Mock } from 'vitest';
import { ModuleRef } from '@nestjs/core';
import { WebhooksEvents } from '@nestjs/webhooks';
import { MailContext } from '@wepublish/mail/api';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { Subject } from 'rxjs';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { WebhookNotifier } from './webhook-notifier';

const URL = 'https://hooks.example.test/a';
const settle = () => new Promise(resolve => setImmediate(resolve));

describe('WebhookNotifier', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let db: FakeWebhookPrisma;
  let send: Mock;
  let events: Subject<unknown>;
  let notifier: WebhookNotifier;

  const recipients = () =>
    send.mock.calls.map(([{ recipient }]) => recipient).sort();
  const mail = () => send.mock.calls[0][0];

  beforeEach(() => {
    vi.stubEnv('EDITOR_URL', 'https://editor.example.test/');

    db = new FakeWebhookPrisma();
    db.userRole.add({ id: 'admin', permissionIDs: [] });
    db.userRole.add({ id: 'editor', permissionIDs: [] });
    db.userRole.add({ id: 'tech', permissionIDs: ['CAN_GET_WEBHOOKS'] });

    const user = (id: string, roleIDs: string[], active = true) =>
      db.user.add({ id, email: `${id}@example.test`, name: id, active, roleIDs });

    user('creator', ['tech']);
    user('anna', ['admin']);
    user('ben', ['admin']);
    user('tina', ['tech']);
    user('eve', ['editor']);
    user('gone', ['admin'], false);

    db.webhookEndpointSettings.add({
      id: 'ep_1',
      createdById: 'creator',
      notifyUserIds: ['anna'],
    });

    send = vi.fn().mockResolvedValue({});
    events = new Subject();
    notifier = new WebhookNotifier(
      db.asPrisma(),
      {
        get: () => ({
          get: async (id: string) =>
            id === 'ep_1' ? { id, url: URL, description: 'CRM sync' } : null,
        }),
      } as unknown as ModuleRef,
      { sendComposedContent: send } as unknown as MailContext,
      { events$: events } as unknown as WebhooksEvents
    );
    notifier.onModuleInit();
  });

  afterEach(() => {
    notifier.onModuleDestroy();
    vi.unstubAllEnvs();
  });

  describe('who gets the mail', () => {
    it('is the creator and the people chosen for the webhook', async () => {
      await notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why');

      expect(recipients()).toEqual([
        'anna@example.test',
        'creator@example.test',
      ]);
    });

    it('is each of them once', async () => {
      db.webhookEndpointSettings.rows[0].notifyUserIds = ['anna', 'creator'];

      await notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why');

      expect(send).toHaveBeenCalledTimes(2);
    });

    it('still includes a creator who may no longer see webhooks', async () => {
      db.user.rows[0].roleIDs = ['editor'];

      await notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why');

      expect(recipients()).toContain('creator@example.test');
    });

    it('leaves out chosen people who are inactive, deleted or may no longer see webhooks', async () => {
      db.webhookEndpointSettings.rows[0].notifyUserIds = [
        'tina',
        'eve',
        'gone',
        'nobody',
      ];

      await notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why');

      expect(recipients()).toEqual([
        'creator@example.test',
        'tina@example.test',
      ]);
    });

    it('is the creator of the API key for a webhook an integration registered', async () => {
      db.apiToken.add({ id: 'key-1', createdById: 'ben' });
      Object.assign(db.webhookEndpointSettings.rows[0], {
        createdById: null,
        apiTokenId: 'key-1',
        notifyUserIds: [],
      });

      await notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why');

      expect(recipients()).toEqual(['ben@example.test']);
    });

    it('is everyone who may manage webhooks when nobody else is left', async () => {
      db.user.rows[0].active = false;
      db.webhookEndpointSettings.rows[0].notifyUserIds = ['gone'];

      await notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why');

      expect(recipients()).toEqual(['anna@example.test', 'ben@example.test']);
    });
  });

  describe('what the mail says', () => {
    it('names the webhook, the reason and where to look, for a pause', async () => {
      await notifier.endpointPaused(
        { id: 'ep_1', url: URL },
        'The user who created the endpoint is inactive.'
      );

      const { content, mailLogID, data } = mail();

      expect(content.subject).toBe('Webhook paused: CRM sync');
      expect(content.textContent).toContain(URL);
      expect(content.textContent).toContain(
        'The user who created the endpoint is inactive.'
      );
      expect(content.textContent).toContain(
        'https://editor.example.test/webhooks'
      );
      expect(content.htmlContent).toContain(URL);
      expect(mailLogID).toEqual(expect.any(String));
      expect(data).toEqual({});
    });

    it('says "switched off" when the receiver is gone or kept failing', async () => {
      await notifier.endpointDisabled({ id: 'ep_1' }, 'No message was accepted.');

      expect(mail().content.subject).toBe('Webhook switched off: CRM sync');
      expect(mail().content.textContent).toContain('No message was accepted.');
    });

    it('names a webhook without a description by its address', async () => {
      db.webhookEndpointSettings.add({ id: 'ep_2', createdById: 'creator' });

      await notifier.endpointPaused({ id: 'ep_2', url: URL }, 'why');

      expect(mail().content.subject).toBe(`Webhook paused: ${URL}`);
    });

    it('escapes what comes from outside in the HTML', async () => {
      await notifier.endpointPaused(
        { id: 'ep_1', url: 'https://x.test/?a=<b>&c' },
        'why'
      );

      expect(mail().content.htmlContent).toContain(
        'https://x.test/?a=&lt;b&gt;&amp;c'
      );
    });
  });

  it('writes when the package switches a webhook off', async () => {
    events.next({ type: 'endpoint-disabled', endpointId: 'ep_1', reason: 'gone' });
    await settle();

    expect(mail().content.subject).toBe('Webhook switched off: CRM sync');
    expect(mail().content.textContent).toContain('410 Gone');
  });

  it('goes on with the others when one mail fails, and never throws', async () => {
    send.mockRejectedValueOnce(new Error('the provider is down'));

    await expect(
      notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why')
    ).resolves.toBeUndefined();

    expect(send).toHaveBeenCalledTimes(2);
  });

  it('never throws when the recipients cannot be read', async () => {
    db.user.findMany = vi.fn().mockRejectedValue(new Error('connection lost'));

    await expect(
      notifier.endpointPaused({ id: 'ep_1', url: URL }, 'why')
    ).resolves.toBeUndefined();
  });

  it('sends nothing without a mail provider', async () => {
    const silent = new WebhookNotifier(
      db.asPrisma(),
      { get: () => null } as unknown as ModuleRef
    );

    await expect(
      silent.endpointPaused({ id: 'ep_1', url: URL }, 'why')
    ).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
});
