import type { Mock } from 'vitest';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { SessionCacheInvalidator } from '@wepublish/authentication/api';
import { PublicContentCacheInvalidator } from '@wepublish/public-content-cache/api';
import { MailContext, MailchimpContactService } from '@wepublish/mail/api';
import { WebhookEmitter } from '@wepublish/webhook/api';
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
  let emit: Mock;
  let create: Mock;
  let sendMail: Mock;

  beforeEach(async () => {
    emit = vi.fn().mockResolvedValue(undefined);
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
        { provide: SessionCacheInvalidator, useValue: {} },
        { provide: PublicContentCacheInvalidator, useValue: {} },
        { provide: WebhookEmitter, useValue: { emit } },
      ],
    }).compile();

    service = module.get(UserService);
  });

  it.each(['signup', 'sso', 'staff'] as const)(
    'emits user.created with the origin "%s"',
    async origin => {
      await service.createUser(input, origin);

      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(
        'user.created',
        {
          userId: 'user-1',
          origin,
          createdAt: '2026-12-08T09:30:00.000Z',
        },
        {
          dedupeKey: 'user.created:user-1',
          subject: { type: 'user', id: 'user-1' },
        }
      );
    }
  );

  // Thin payload: who the user is stays in We.Publish unless an endpoint
  // opted in, and then the dispatcher adds it, not the emit.
  it('puts neither name nor email into the event', async () => {
    await service.createUser(input, 'signup');

    expect(JSON.stringify(emit.mock.calls[0])).not.toContain('example.com');
    expect(JSON.stringify(emit.mock.calls[0])).not.toContain('Reader');
  });

  it('emits even when the welcome mail fails: the user exists', async () => {
    sendMail.mockRejectedValue(new Error('mail provider down'));

    await expect(service.createUser(input, 'signup')).rejects.toThrow(
      'mail provider down'
    );

    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('emits nothing when the user was not created', async () => {
    create.mockRejectedValue(new Error('unique constraint'));

    await expect(service.createUser(input, 'signup')).rejects.toThrow();

    expect(emit).not.toHaveBeenCalled();
  });
});
