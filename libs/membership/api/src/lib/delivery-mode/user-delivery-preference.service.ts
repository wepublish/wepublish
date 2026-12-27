import { BadRequestException, Injectable } from '@nestjs/common';
import type { SessionActor } from '@wepublish/authentication/api';
import {
  DeliveryPreferenceOrigin,
  MailChannel,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { canReceiveLetters } from '@wepublish/letter/api';
import {
  MailAudienceInput,
  MailEmailSegment,
} from '../mail-send/mail-send.model';
import { freezeRollingDates } from '../mail-send/rolling-dates';
import {
  emailSegmentOf,
  MailSendRecipientService,
} from '../mail-send/mail-send-recipient.service';
import {
  DeliveryChannelCount,
  DeliveryModeAudiencePreview,
  DeliveryModeBulkResult,
  PaginatedDeliveryChannelUsers,
  PaginatedDeliveryModeBulkChanges,
  UserDeliveryPreferenceModel,
} from './delivery-mode.model';

const PAGE_SIZE = 500;

/** Without a row a person gets mail. */
const DEFAULT_CHANNEL = MailChannel.mail;

const channelWhere = (channel: MailChannel): Prisma.UserWhereInput =>
  channel === DEFAULT_CHANNEL ?
    {
      OR: [
        { deliveryPreference: null },
        { deliveryPreference: { is: { channel } } },
      ],
    }
  : { deliveryPreference: { is: { channel } } };

/** A channel the person asked for themselves, other than the one given. */
const ownChoiceElsewhere = (channel: MailChannel) => ({
  origin: DeliveryPreferenceOrigin.userChoice,
  channel: { not: channel },
});

const searchWhere = (search: string): Prisma.UserWhereInput => ({
  OR: (['name', 'firstName', 'email'] as const).map(field => ({
    [field]: { contains: search, mode: 'insensitive' as const },
  })),
});

export type DeliveryPreferenceChange = {
  origin: DeliveryPreferenceOrigin;
  reason?: string | null;
  changedByUserId?: string | null;
  /** The API key that made the change on behalf of that user. */
  changedByApiTokenId?: string | null;
};

const changedBySelect = {
  select: { id: true, email: true, name: true, firstName: true },
} as const;

const changedByInclude = {
  changedBy: changedBySelect,
  changedByApiToken: { select: { id: true, name: true } },
} as const;

/**
 * Which way a user's automated subscription mails go. No row means mail; a
 * row is written by an admin (manual, or userChoice when the person asked for
 * the channel) or by confirming a suggestion.
 */
@Injectable()
export class UserDeliveryPreferenceService {
  constructor(
    private prisma: PrismaClient,
    private recipients: MailSendRecipientService
  ) {}

  async get(userId: string): Promise<UserDeliveryPreferenceModel> {
    const [user, preference, patterns] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        include: { address: true, emailQuality: { select: { level: true } } },
      }),
      this.prisma.userDeliveryPreference.findUnique({
        where: { userId },
        include: changedByInclude,
      }),
      this.recipients.placeholderPatterns(),
    ]);

    return {
      channel: preference?.channel ?? DEFAULT_CHANNEL,
      origin: preference?.origin ?? null,
      reason: preference?.reason ?? null,
      changedAt: preference?.changedAt ?? null,
      changedBy: preference?.changedBy ?? null,
      changedByApiToken: preference?.changedByApiToken ?? null,
      canReceiveLetters: !!user && canReceiveLetters(user),
      // Email can always be chosen; whether it reaches anyone is worth a word.
      emailSegment:
        user ? emailSegmentOf(user, patterns) : MailEmailSegment.unknown,
    };
  }

  /**
   * A switch to letters needs a usable postal address; the way back to mail is
   * always open, and so is saying whose wish the current channel is.
   */
  async set(
    userId: string,
    channel: MailChannel,
    change: DeliveryPreferenceChange
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { address: true, deliveryPreference: true },
    });

    if (!user) {
      throw new BadRequestException('User not found.');
    }

    if (
      channel === MailChannel.letter &&
      user.deliveryPreference?.channel !== MailChannel.letter &&
      !canReceiveLetters(user)
    ) {
      throw new BadRequestException(
        'The user has no usable postal address, so letters cannot be chosen.'
      );
    }

    await this.store(userId, channel, change);
  }

  /**
   * Switch everyone in an audience, one decision per person. Left as they are:
   * those who asked for another channel themselves, and those without a
   * usable address when moving to letters.
   */
  async setForAudience(
    audience: MailAudienceInput,
    channel: MailChannel,
    changedBy: SessionActor
  ): Promise<DeliveryModeBulkResult> {
    // Rolling dates are fixed here, so the people switched and the record
    // kept of the switch are the same audience.
    audience = freezeRollingDates(audience, new Date());

    let skip = 0;
    let userCount = 0;
    let changed = 0;
    let skippedWithoutAddress = 0;
    let skippedUserChoice = 0;

    for (;;) {
      // The letter channel resolves one row per person, whatever the audience.
      const page = await this.recipients.resolvePage(
        audience,
        skip,
        PAGE_SIZE,
        MailChannel.letter
      );

      if (!page.length) {
        break;
      }

      // What a person asked for themselves is not for a filter to undo; it
      // takes a deliberate change on their own page.
      const ownChoice = new Map(
        (
          await this.prisma.userDeliveryPreference.findMany({
            where: {
              userId: { in: page.map(({ user }) => user.id) },
              origin: DeliveryPreferenceOrigin.userChoice,
            },
            select: { userId: true, channel: true },
          })
        ).map(({ userId, channel }) => [userId, channel])
      );

      for (const { user } of page) {
        userCount++;

        const asked = ownChoice.get(user.id);

        // Already where they asked to be: storing the switch over it would
        // turn their wish into an admin's decision.
        if (asked === channel) {
          continue;
        }

        if (asked) {
          skippedUserChoice++;
          continue;
        }

        if (channel === MailChannel.letter && !canReceiveLetters(user)) {
          skippedWithoutAddress++;
          continue;
        }

        await this.store(user.id, channel, {
          origin: DeliveryPreferenceOrigin.manual,
          reason: 'bulk',
          changedByUserId: changedBy.userId,
          changedByApiTokenId: changedBy.apiTokenId,
        });
        changed++;
      }

      skip += page.length;
    }

    // The preference rows only remember their last change; this keeps which
    // filter it was, for the record.
    await this.prisma.deliveryModeBulkChange.create({
      data: {
        channel,
        audience: audience as unknown as Prisma.InputJsonValue,
        userCount,
        changed,
        skippedWithoutAddress,
        skippedUserChoice,
        changedByUserId: changedBy.userId,
        changedByApiTokenId: changedBy.apiTokenId,
      },
    });

    return { changed, skippedWithoutAddress, skippedUserChoice };
  }

  /** Every channel with its people, the default one first. */
  async channelCounts(): Promise<DeliveryChannelCount[]> {
    const [userCount, groups] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.userDeliveryPreference.groupBy({
        by: ['channel'],
        _count: { _all: true },
      }),
    ]);
    const stored = (channel: MailChannel) =>
      groups.find(group => group.channel === channel)?._count._all ?? 0;
    const others = Object.values(MailChannel).filter(
      channel => channel !== DEFAULT_CHANNEL
    );
    const elsewhere = others.reduce((sum, channel) => sum + stored(channel), 0);

    return [
      { channel: DEFAULT_CHANNEL, userCount: userCount - elsewhere },
      ...others.map(channel => ({ channel, userCount: stored(channel) })),
    ];
  }

  async listByChannel(
    channel: MailChannel,
    search: string | undefined,
    skip: number,
    take: number
  ): Promise<PaginatedDeliveryChannelUsers> {
    const term = search?.trim();
    const where =
      term ?
        { AND: [channelWhere(channel), searchWhere(term)] }
      : channelWhere(channel);

    const [users, totalCount, patterns] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [{ name: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        skip,
        take,
        include: {
          address: true,
          emailQuality: { select: { level: true } },
          deliveryPreference: { include: changedByInclude },
        },
      }),
      this.prisma.user.count({ where }),
      this.recipients.placeholderPatterns(),
    ]);

    return {
      totalCount,
      nodes: users.map(user => ({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          firstName: user.firstName,
        },
        channel: user.deliveryPreference?.channel ?? DEFAULT_CHANNEL,
        origin: user.deliveryPreference?.origin ?? null,
        reason: user.deliveryPreference?.reason ?? null,
        changedAt: user.deliveryPreference?.changedAt ?? null,
        changedBy: user.deliveryPreference?.changedBy ?? null,
        changedByApiToken: user.deliveryPreference?.changedByApiToken ?? null,
        canReceiveLetters: canReceiveLetters(user),
        emailSegment: emailSegmentOf(user, patterns),
      })),
    };
  }

  async listBulkChanges(
    skip: number,
    take: number,
    channel?: MailChannel
  ): Promise<PaginatedDeliveryModeBulkChanges> {
    const where = channel ? { channel } : undefined;
    const [nodes, totalCount] = await Promise.all([
      this.prisma.deliveryModeBulkChange.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: changedByInclude,
      }),
      this.prisma.deliveryModeBulkChange.count({ where }),
    ]);

    return {
      nodes: nodes.map(node => ({
        ...node,
        audience: node.audience as Record<string, unknown>,
      })),
      totalCount,
    };
  }

  async previewAudience(
    audience: MailAudienceInput,
    channel: MailChannel
  ): Promise<DeliveryModeAudiencePreview> {
    const [userCount, withoutAddressCount, userChoiceCount, segments] =
      await Promise.all([
        this.recipients.countUsers(audience),
        channel === MailChannel.letter ?
          // Not those skipped for their own wish already: the two numbers
          // are added up.
          this.recipients.countWithoutAddress(audience, MailChannel.letter, {
            NOT: { deliveryPreference: { is: ownChoiceElsewhere(channel) } },
          })
        : Promise.resolve(0),
        this.recipients.countUsers(audience, {
          deliveryPreference: { is: ownChoiceElsewhere(channel) },
        }),
        this.recipients.countUsersBySegment(audience),
      ]);

    return { userCount, withoutAddressCount, userChoiceCount, segments };
  }

  private async store(
    userId: string,
    channel: MailChannel,
    change: DeliveryPreferenceChange
  ): Promise<void> {
    const data = {
      channel,
      origin: change.origin,
      reason: change.reason ?? null,
      changedByUserId: change.changedByUserId ?? null,
      changedByApiTokenId: change.changedByApiTokenId ?? null,
      changedAt: new Date(),
    };

    await this.prisma.userDeliveryPreference.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    // A decision was made; whatever was suggested is answered.
    await this.prisma.deliverySuggestion.deleteMany({ where: { userId } });
  }
}
