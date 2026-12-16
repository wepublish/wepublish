import type { Mock } from 'vitest';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  AuthenticationService,
  SessionCacheInvalidator,
} from '@wepublish/authentication/api';
import { PublicContentCacheInvalidator } from '@wepublish/public-content-cache/api';
import { MailContext, MailchimpContactService } from '@wepublish/mail/api';
import { WebhookSender } from '@wepublish/webhook/api';
import { CreateUserInput } from './user.model';
import { UserService } from './user.service';
import { HibpService } from './hibp.service';
import { UserDataloaderService } from './user-dataloader.service';

const created = {
  id: 'user-1',
  email: 'reader@example.com',
  createdAt: new Date('2026-12-08T09:30:00.000Z'),
};

const input = {
  email: 'Reader@Example.com',
  name: 'Reader',
  active: true,
  roleIDs: [],
  properties: [],
} as unknown as CreateUserInput;

describe('UserService webhooks', () => {
  let service: UserService;
  let dispatch: Mock;
  let create: Mock;
  let sendMail: Mock;

  beforeEach(async () => {
    dispatch = vi.fn().mockResolvedValue(undefined);
    create = vi.fn().mockResolvedValue(created);
    sendMail = vi.fn().mockResolvedValue(undefined);

    const module = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: PrismaClient,
          useValue: {
            user: { create, findUnique: vi.fn().mockResolvedValue(null) },
          },
        },
        {
          provide: MailContext,
          useValue: {
            getUserTemplateId: vi.fn().mockResolvedValue('template-1'),
            sendMail,
          },
        },
        {
          provide: HibpService,
          useValue: { isPasswordPwned: vi.fn().mockResolvedValue(false) },
        },
        { provide: MailchimpContactService, useValue: {} },
        { provide: UserDataloaderService, useValue: { prime: vi.fn() } },
        { provide: AuthenticationService, useValue: {} },
        { provide: SessionCacheInvalidator, useValue: {} },
        { provide: PublicContentCacheInvalidator, useValue: {} },
        { provide: WebhookSender, useValue: { dispatch, prisma: {} } },
      ],
    }).compile();

    service = module.get(UserService);
  });

  /** Lets what the decorator started and did not wait for finish. */
  const settle = () => new Promise(resolve => setImmediate(resolve));

  it.each(['signup', 'sso', 'staff'] as const)(
    'sends user.created with the origin "%s"',
    async origin => {
      await service.createUser(input, origin);
      await settle();

      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith(
        'user.created',
        {
          userId: 'user-1',
          origin,
          createdAt: '2026-12-08T09:30:00.000Z',
        },
        { dedupeKey: 'user.created:user-1' }
      );
    }
  );

  // Thin payload: who the user is stays in We.Publish unless an endpoint
  // opted in, and then the sender adds it, not the event.
  it('puts neither name nor email into the event', async () => {
    await service.createUser(input, 'signup');
    await settle();

    expect(JSON.stringify(dispatch.mock.calls[0])).not.toContain('example.com');
    expect(JSON.stringify(dispatch.mock.calls[0])).not.toContain('Reader');
  });

  // The decorator reports a method that did its work. One that throws has
  // not, as far as its caller can tell, even if the user row exists.
  it('sends nothing when creating the user ends in an error', async () => {
    sendMail.mockRejectedValue(new Error('mail provider down'));

    await expect(service.createUser(input, 'signup')).rejects.toThrow(
      'mail provider down'
    );

    create.mockRejectedValue(new Error('unique constraint'));

    await expect(service.createUser(input, 'signup')).rejects.toThrow();
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });
});
