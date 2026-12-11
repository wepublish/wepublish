import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  SubscriptionFlowModelCreateInput,
  SubscriptionFlowModelUpdateInput,
  SubscriptionIntervalCreateInput,
  SubscriptionIntervalUpdateInput,
} from './subscription-flow.model';
import {
  subscriptionFlowDaysAwayFromEndingNeedToBeNull,
  subscriptionFlowNonUniqueEvents,
  subscriptionFlowRequiredEvents,
} from './subscription-flow.type';
import {
  MailChannel,
  PaymentPeriodicity,
  Prisma,
  PrismaClient,
  SubscriptionEvent,
} from '@prisma/client';
import {
  DEFAULT_FLOW_EARLIEST_DAY,
  earliestInvoiceDay,
  shortestPeriodicity,
} from '@wepublish/utils/api';
import { startOfDay, subDays } from 'date-fns';
import { FeaturesService } from '@wepublish/features/api';
import {
  flowLegacyWhere,
  isForLegacyAndOthers,
  LEGACY_AND_OTHERS,
} from '../subscription/legacy-subscription';

const SUBSCRIPTION_EVENT_MAX_DAYS_AFTER = 90;
// The longest pause between two messages about the same failed renewal.
const MAX_REPEAT_DAYS = 365;

/** A flow as far as the subscriptions it applies to go. */
type FlowConditions = {
  default?: boolean;
  /** For the subscriptions of every member plan; then memberPlanId is not set. */
  allMemberPlans?: boolean;
  memberPlanId?: string | null;
  paymentMethods: { id: string }[];
  periodicities: PaymentPeriodicity[];
  autoRenewal: boolean[];
  /** Legacy subscriptions, the others, or both (the default). */
  legacy?: boolean[];
};

/** The earliest day an event of a flow may lie on, and what holds it there. */
export type EarliestDay = {
  days: number;
  /** The shortest periodicity a member plan's flow applies to; null for the default flow. */
  periodicity: PaymentPeriodicity | null;
};

// Prisma 7 drops an empty OR inside an AND/OR list, so a member plan's flow
// without an auto-renewal value has to match nobody explicitly.
const NO_SUBSCRIPTION: Prisma.SubscriptionWhereInput = { id: { in: [] } };

/**
 * The subscriptions the conditions of a flow match: those of its member plan,
 * or of every plan for a flow for all plans. Which of them a plan's own flow
 * takes first is for the caller to leave out.
 */
export function subscriptionsOfFlow(
  flow: FlowConditions
): Prisma.SubscriptionWhereInput {
  // A flow for all plans takes any value of a condition it leaves open; a
  // member plan's flow without a value matches nothing.
  const narrows = (values: unknown[]) =>
    !flow.allMemberPlans || values.length > 0;
  // Nothing to add for a flow for both; never an empty AND either.
  const legacy = flowLegacyWhere(flow.legacy ?? LEGACY_AND_OTHERS);

  return {
    ...(legacy.length > 0 && { AND: legacy }),
    memberPlanID: flow.memberPlanId ?? undefined,
    ...(narrows(flow.paymentMethods) && {
      paymentMethodID: {
        in: flow.paymentMethods.map(paymentMethod => paymentMethod.id),
      },
    }),
    ...(narrows(flow.periodicities) && {
      paymentPeriodicity: { in: flow.periodicities },
    }),
    ...(narrows(flow.autoRenewal) &&
      (flow.autoRenewal.length ?
        { OR: flow.autoRenewal.map(autoRenew => ({ autoRenew })) }
      : NO_SUBSCRIPTION)),
  };
}

/** What the list of flows is narrowed by; a count follows it. */
export type SubscriptionCountFilter = {
  memberPlanIds?: string[];
  paymentMethodIds?: string[];
  periodicities?: PaymentPeriodicity[];
  autoRenewal?: boolean[];
};

/** A flow as far as counting its subscriptions goes. */
type CountableFlow = FlowConditions & {
  id: string;
  active?: boolean;
  intervals?: { daysAwayFromEnding: number | null }[];
};

@Injectable()
export class SubscriptionFlowService {
  constructor(
    private prismaService: PrismaClient,
    private features: FeaturesService
  ) {}

  /**
   * How many subscriptions a flow can still send a message to: those still
   * running, and those ended within the flow's latest day. A subscription
   * belongs to one flow by its conditions alone, never by time, so it is
   * counted at most once. An ended one whose flow has nothing left for it is
   * counted nowhere, even if a later-ending flow, such as the default one,
   * would still message it were that flow switched off. So the counts of all
   * flows add up to the subscriptions that can still get a message, not to
   * every subscription. An inactive flow handles none; ifActive tells what it
   * would take once switched on.
   */
  async countSubscriptions(
    flow: CountableFlow,
    filter: SubscriptionCountFilter = {},
    { ifActive = false }: { ifActive?: boolean } = {}
  ): Promise<number> {
    if (flow.active === false && !ifActive) {
      return 0;
    }

    const latestDay = Math.max(
      0,
      ...(flow.intervals ?? []).map(
        interval => interval.daysAwayFromEnding ?? 0
      )
    );

    // A flow comes after the flows of a plan, and the default flow after
    // every other: what those take does not reach it.
    const before =
      flow.default || flow.allMemberPlans ?
        await this.prismaService.subscriptionFlow.findMany({
          where: {
            active: true,
            default: false,
            ...(flow.allMemberPlans && { allMemberPlans: false }),
            NOT: { id: flow.id },
          },
          include: { paymentMethods: true },
        })
      : [];

    const narrowed: Prisma.SubscriptionWhereInput[] = [
      ...(filter.memberPlanIds?.length ?
        [{ memberPlanID: { in: filter.memberPlanIds } }]
      : []),
      ...(filter.paymentMethodIds?.length ?
        [{ paymentMethodID: { in: filter.paymentMethodIds } }]
      : []),
      ...(filter.periodicities?.length ?
        [{ paymentPeriodicity: { in: filter.periodicities } }]
      : []),
      // A boolean has no `in` filter: one alternative per value instead.
      ...(filter.autoRenewal?.length ?
        [{ OR: filter.autoRenewal.map(autoRenew => ({ autoRenew })) }]
      : []),
    ];

    return this.prismaService.subscription.count({
      where: {
        AND: [
          {
            OR: [
              { deactivation: null },
              {
                paidUntil: {
                  gte: subDays(startOfDay(new Date()), latestDay),
                },
              },
            ],
          },
          ...(flow.default ? [] : [subscriptionsOfFlow(flow)]),
          ...(before.length ?
            [{ NOT: { OR: before.map(subscriptionsOfFlow) } }]
          : []),
          ...narrowed,
        ],
      },
    });
  }

  /** How many subscriptions a flow handles, or would once switched on. */
  async handledCount(subscriptionFlowId: string) {
    const flow = await this.prismaService.subscriptionFlow.findUnique({
      where: { id: subscriptionFlowId },
      include: { paymentMethods: true, intervals: true },
    });

    if (!flow) {
      throw new NotFoundException(
        `The subscription flow '${subscriptionFlowId}' could not be found.`
      );
    }

    return this.countSubscriptions(flow, {}, { ifActive: true });
  }

  /**
   * Switches a flow on or off. Off, its subscriptions fall to the next flow;
   * the default flow is the last one and stays on. On, it must not share
   * subscriptions with another active flow.
   */
  async setFlowActive(subscriptionFlowId: string, active: boolean) {
    const flow = await this.prismaService.subscriptionFlow.findUnique({
      where: { id: subscriptionFlowId },
      include: { paymentMethods: true },
    });

    if (!flow) {
      throw new NotFoundException(
        `The subscription flow '${subscriptionFlowId}' could not be found.`
      );
    }

    if (flow.default && !active) {
      throw new BadRequestException(
        'The default flow cannot be switched off: every subscription falls back to it.'
      );
    }

    if (
      active &&
      (await this.filterHasOverlap(flow, {
        id: flow.id,
        paymentMethodIds: flow.paymentMethods.map(
          paymentMethod => paymentMethod.id
        ),
        periodicities: flow.periodicities,
        autoRenewal: flow.autoRenewal,
      }))
    ) {
      throw new BadRequestException(
        "You can't switch this flow on because there is a filter overlap with an active flow!"
      );
    }

    await this.prismaService.subscriptionFlow.update({
      where: { id: subscriptionFlowId },
      data: { active },
    });

    return this.getFlows(false);
  }

  async getFlows(defaultFlowOnly: boolean, memberPlanId?: string) {
    let where = {};

    if (defaultFlowOnly) {
      where = {
        default: true,
      };
    } else if (memberPlanId !== undefined) {
      // do not pass undefined member plan id.
      where = {
        OR: [
          {
            memberPlanId,
          },
          {
            memberPlanId: null,
          },
        ],
      };
    }

    const flows = await this.prismaService.subscriptionFlow.findMany({
      where,
      orderBy: {
        default: 'desc',
      },
      include: {
        paymentMethods: true,
        memberPlan: {
          include: {
            availablePaymentMethods: true,
          },
        },
        intervals: {
          include: {
            mailTemplate: true,
          },
        },
      },
    });

    for (const flow of flows) {
      if (flow.memberPlan?.availablePaymentMethods?.length) {
        flow.memberPlan.availablePaymentMethods = await Promise.all(
          flow.memberPlan.availablePaymentMethods.map(async method => ({
            ...method,
            paymentMethods: await this.prismaService.paymentMethod.findMany({
              where: {
                id: {
                  in: method.paymentMethodIDs,
                },
              },
            }),
          }))
        );
      }
    }

    return flows;
  }

  /**
   * The earliest day an event of this flow may lie on. An invoice is only
   * created once the current period has begun, so the shortest periodicity a
   * flow applies to sets it. The default flow is the fallback of every
   * subscription, so its day is fixed at what suits the shortest of them:
   * nothing a member plan comes to offer can make it wrong.
   */
  async earliestDay(flow: FlowConditions): Promise<EarliestDay> {
    if (flow.default) {
      return { days: DEFAULT_FLOW_EARLIEST_DAY, periodicity: null };
    }

    return this.earliestDayOf(flow.periodicities);
  }

  private earliestDayOf(periodicities: PaymentPeriodicity[]): EarliestDay {
    return {
      days: earliestInvoiceDay(periodicities),
      periodicity: shortestPeriodicity(periodicities) ?? null,
    };
  }

  /**
   * Whether a day is one this flow's events may lie on. A day that is too
   * early could not be kept for the shortest subscriptions of the flow.
   */
  private async assertDayInRange(subscriptionFlowId: string, day: number) {
    const flow = await this.prismaService.subscriptionFlow.findUnique({
      where: { id: subscriptionFlowId },
      include: { paymentMethods: true },
    });

    if (!flow) {
      throw new NotFoundException(
        `The subscription flow '${subscriptionFlowId}' could not be found.`
      );
    }

    const earliest = await this.earliestDay(flow);

    if (day < earliest.days || day > SUBSCRIPTION_EVENT_MAX_DAYS_AFTER) {
      throw new BadRequestException(
        `daysAwayFromEnding is not in allowed range of ${earliest.days} to ${SUBSCRIPTION_EVENT_MAX_DAYS_AFTER}: ${day}. ${describeEarliestDay(earliest, flow.default)}`
      );
    }
  }

  async createFlow(flow: SubscriptionFlowModelCreateInput) {
    this.assertConditions(!!flow.allMemberPlans, flow);

    // Either of one member plan or of all of them, never both or neither.
    if (!!flow.memberPlanId === !!flow.allMemberPlans) {
      throw new BadRequestException(
        'A subscription flow is either for one member plan (memberPlanId) or for all of them (allMemberPlans).'
      );
    }

    await this.assertLegacyAllowed(flow.legacy);

    if (await this.filterHasOverlap(flow, flow)) {
      throw new BadRequestException(
        "You can't create this flow because there is a filter overlap!"
      );
    }

    await this.prismaService.subscriptionFlow.create({
      data: {
        default: false,
        allMemberPlans: !!flow.allMemberPlans,
        memberPlan:
          flow.memberPlanId ?
            {
              connect: {
                id: flow.memberPlanId,
              },
            }
          : undefined,
        paymentMethods: {
          connect: flow.paymentMethodIds.map(paymentMethodId => ({
            id: paymentMethodId,
          })),
        },
        periodicities: flow.periodicities,
        autoRenewal: flow.autoRenewal,
        legacy: flow.legacy ?? [...LEGACY_AND_OTHERS],
        intervals: {
          create: [
            {
              daysAwayFromEnding: -14,
              event: SubscriptionEvent.INVOICE_CREATION,
              mailTemplate: undefined,
            },
            {
              daysAwayFromEnding: 5,
              event: SubscriptionEvent.DEACTIVATION_UNPAID,
              mailTemplate: undefined,
            },
          ],
        },
      },
    });

    return this.getFlows(false);
  }

  async updateFlow(flow: SubscriptionFlowModelUpdateInput) {
    await this.assertLegacyAllowed(flow.legacy);

    const originalFlow = await this.prismaService.subscriptionFlow.findUnique({
      where: {
        id: flow.id,
      },
      include: {
        paymentMethods: true,
      },
    });

    if (!originalFlow) {
      throw new NotFoundException(
        `The subscription flow '${flow.id}' could not be found.`
      );
    }

    // The conditions the flow has once it is saved.
    const conditions = {
      paymentMethodIds:
        flow.paymentMethodIds ??
        originalFlow.paymentMethods.map(paymentMethod => paymentMethod.id),
      periodicities: flow.periodicities ?? originalFlow.periodicities,
      autoRenewal: flow.autoRenewal ?? originalFlow.autoRenewal,
      legacy: flow.legacy ?? originalFlow.legacy,
    };

    if (originalFlow.allMemberPlans) {
      this.assertConditions(true, conditions);
    } else if (
      (flow.periodicities && !flow.periodicities.length) ||
      (flow.autoRenewal && !flow.autoRenewal.length) ||
      (flow.paymentMethodIds && !flow.paymentMethodIds.length)
    ) {
      throw new BadRequestException(
        'Its not allowed to update subscription flow with no periodicities OR autoRenewal OR paymentMethods'
      );
    }

    // An inactive flow is held against the others when it is switched on.
    if (
      originalFlow.active &&
      (await this.filterHasOverlap(
        originalFlow,
        originalFlow.allMemberPlans ? { ...flow, ...conditions } : flow
      ))
    ) {
      throw new BadRequestException(
        "You can't update this flow because there is a filter overlap!"
      );
    }

    await this.assertEventsSuit(originalFlow, flow.periodicities);

    await this.prismaService.$transaction([
      this.prismaService.subscriptionFlow.update({
        where: { id: flow.id },
        data: {
          paymentMethods: {
            disconnect: originalFlow.paymentMethods.map(paymentMethod => ({
              id: paymentMethod.id,
            })),
          },
        },
      }),
      this.prismaService.subscriptionFlow.update({
        where: { id: flow.id },
        data: {
          paymentMethods:
            flow.paymentMethodIds ?
              {
                connect: flow.paymentMethodIds.map(paymentMethodId => ({
                  id: paymentMethodId,
                })),
              }
            : undefined,
          periodicities: flow.periodicities,
          autoRenewal: flow.autoRenewal,
          legacy: flow.legacy,
        },
      }),
    ]);

    return this.getFlows(false);
  }

  async deleteFlow(subscriptionFlowId: string) {
    const originalFlow = await this.prismaService.subscriptionFlow.findUnique({
      where: {
        id: subscriptionFlowId,
      },
      include: {
        paymentMethods: true,
        intervals: true,
      },
    });

    if (!originalFlow) {
      throw new NotFoundException('The given filter is not found!');
    }

    if (originalFlow.default) {
      throw new BadRequestException("It's not allowed to delete default flow!");
    }

    await this.prismaService.$transaction([
      this.prismaService.subscriptionFlow.delete({
        where: {
          id: subscriptionFlowId,
        },
      }),
      this.prismaService.subscriptionInterval.deleteMany({
        where: {
          id: {
            in: originalFlow.intervals.map(
              additionalInterval => additionalInterval.id
            ),
          },
        },
      }),
    ]);

    return this.getFlows(false);
  }

  /**
   * The channels a template is written for. A flow always mails, so its
   * template needs an email version; printing the event for readers in letter
   * mode needs a letter version on top.
   */
  private async templateChannels(
    mailTemplateId: string
  ): Promise<MailChannel[]> {
    const variants = await this.prismaService.mailTemplateVariant.findMany({
      where: { templateId: mailTemplateId },
      select: { channel: true },
    });

    return variants.map(({ channel }) => channel);
  }

  private assertMailable(channels: MailChannel[]) {
    if (!channels.includes(MailChannel.mail)) {
      throw new BadRequestException(
        'This template has no email version. A subscription flow always sends the email.'
      );
    }
  }

  private assertPrintable(channels: MailChannel[]) {
    if (!channels.includes(MailChannel.letter)) {
      throw new BadRequestException(
        'This template has no letter version, so the event cannot be sent as a letter.'
      );
    }
  }

  async createInterval(interval: SubscriptionIntervalCreateInput) {
    await this.isIntervalValid(interval);

    if (interval.mailTemplateId) {
      const channels = await this.templateChannels(interval.mailTemplateId);

      this.assertMailable(channels);

      if (interval.sendAsLetter) {
        this.assertPrintable(channels);
      }
    } else if (interval.sendAsLetter) {
      throw new BadRequestException(
        'An event without a template cannot be sent as a letter.'
      );
    }

    await this.prismaService.subscriptionInterval.create({
      data: {
        daysAwayFromEnding: interval.daysAwayFromEnding,
        sendAsLetter: interval.sendAsLetter ?? false,
        // A failed renewal went out every night before it could be set, and
        // the email still does unless told otherwise; a letter every night
        // is nobody's wish.
        mailRepeatDays:
          interval.mailRepeatDays !== undefined ? interval.mailRepeatDays
          : interval.event === SubscriptionEvent.RENEWAL_FAILED ? 1
          : null,
        letterRepeatDays: interval.letterRepeatDays ?? null,
        subscriptionFlow: {
          connect: {
            id: interval.subscriptionFlowId,
          },
        },
        event: interval.event,
        mailTemplate:
          interval.mailTemplateId ?
            {
              connect: {
                id: interval.mailTemplateId,
              },
            }
          : {},
      },
    });

    return this.getFlows(false);
  }

  async updateInterval(interval: SubscriptionIntervalUpdateInput) {
    const eventToUpdate =
      await this.prismaService.subscriptionInterval.findUnique({
        where: {
          id: interval.id,
        },
      });

    if (!eventToUpdate) {
      throw new NotFoundException('The given interval not found!');
    }

    // A partial update (e.g. only the letter switch) is validated against
    // what stays in place.
    await this.isIntervalValid(
      {
        event: eventToUpdate.event,
        subscriptionFlowId: eventToUpdate.subscriptionFlowId,
        ...interval,
        daysAwayFromEnding:
          interval.daysAwayFromEnding ?? eventToUpdate.daysAwayFromEnding,
      },
      false
    );

    // An update that does not mention the template (the letter switch on its
    // own) leaves it where it is; an explicit null takes it off the event.
    const changesTemplate = !!interval.mailTemplateId;
    const removesTemplate = interval.mailTemplateId === null;
    const mailTemplateId =
      removesTemplate ? null : (
        (interval.mailTemplateId ?? eventToUpdate.mailTemplateId)
      );
    const channels =
      mailTemplateId ? await this.templateChannels(mailTemplateId) : [];

    if (changesTemplate) {
      this.assertMailable(channels);
    }

    if (interval.sendAsLetter) {
      this.assertPrintable(channels);
    }

    // The event moves to a template that cannot be printed: readers in letter
    // mode get its email from now on, and the switch says so.
    const dropsLetter =
      (changesTemplate || removesTemplate) &&
      interval.sendAsLetter === undefined &&
      eventToUpdate.sendAsLetter &&
      !channels.includes(MailChannel.letter);

    await this.prismaService.subscriptionInterval.update({
      where: {
        id: interval.id,
      },
      data: {
        ...(changesTemplate ?
          { mailTemplate: { connect: { id: interval.mailTemplateId! } } }
        : removesTemplate ? { mailTemplate: { disconnect: true } }
        : {}),
        daysAwayFromEnding: interval.daysAwayFromEnding,
        // The flow editor updates days and template without mentioning the
        // switch; only an explicit value changes it.
        ...(interval.sendAsLetter === undefined ?
          {}
        : { sendAsLetter: interval.sendAsLetter }),
        ...(dropsLetter ? { sendAsLetter: false } : {}),
        // Null is a value here, once only; an update that leaves the days
        // out leaves them as they are.
        ...(interval.mailRepeatDays === undefined ?
          {}
        : { mailRepeatDays: interval.mailRepeatDays }),
        ...(interval.letterRepeatDays === undefined ?
          {}
        : { letterRepeatDays: interval.letterRepeatDays }),
      },
    });

    return this.getFlows(false);
  }

  async deleteInterval(id: string) {
    const intervalToDelete =
      await this.prismaService.subscriptionInterval.findUnique({
        where: {
          id,
        },
      });

    if (!intervalToDelete) {
      throw new NotFoundException('The given interval not found!');
    }

    if (subscriptionFlowRequiredEvents.includes(intervalToDelete.event)) {
      throw new BadRequestException(
        `Its not allowed to delete a required ${intervalToDelete.event} event! `
      );
    }

    await this.prismaService.subscriptionInterval.delete({
      where: {
        id,
      },
    });

    return this.getFlows(false);
  }

  /**
   * A flow that is to apply to a shorter periodicity must not have events
   * that are too early for it: move them first.
   */
  private async assertEventsSuit(
    flow: { id: string; periodicities: PaymentPeriodicity[] },
    periodicities: PaymentPeriodicity[] | undefined
  ) {
    if (!periodicities) {
      return;
    }

    const earliest = this.earliestDayOf(periodicities);

    if (earliest.days <= earliestInvoiceDay(flow.periodicities)) {
      return;
    }

    const tooEarly = (
      await this.prismaService.subscriptionInterval.findMany({
        where: { subscriptionFlowId: flow.id },
      })
    ).filter(
      ({ daysAwayFromEnding }) =>
        daysAwayFromEnding !== null && daysAwayFromEnding < earliest.days
    );

    if (tooEarly.length) {
      throw new BadRequestException(
        `These events are too early for the new conditions: ${tooEarly
          .map(
            ({ event, daysAwayFromEnding }) =>
              `${event} (${daysAwayFromEnding})`
          )
          .join(', ')}. ${describeEarliestDay(earliest)} Move the events first.`
      );
    }
  }

  /**
   * Whether another flow would take some of the same subscriptions. Only
   * flows of the same kind compete: those of the same member plan, or those
   * for all plans. Between the kinds the order decides: a plan's own flow
   * comes before one for all plans.
   */
  /**
   * A member plan's flow needs every condition. A flow for all plans may
   * leave conditions open, which then take any value, but not all of them: it
   * would take every subscription, like a second default flow. Being for
   * legacy subscriptions only, or for the others only, is a condition too;
   * being for both leaves it open.
   */
  private assertConditions(
    allMemberPlans: boolean,
    flow: {
      paymentMethodIds: string[];
      periodicities: PaymentPeriodicity[];
      autoRenewal: boolean[];
      legacy?: boolean[];
    }
  ) {
    if (
      allMemberPlans &&
      !isForLegacyAndOthers(flow.legacy ?? LEGACY_AND_OTHERS)
    ) {
      return;
    }

    const given = [
      flow.paymentMethodIds,
      flow.periodicities,
      flow.autoRenewal,
    ].filter(values => values.length).length;

    if (allMemberPlans ? given === 0 : given < 3) {
      throw new BadRequestException(
        allMemberPlans ?
          'A subscription flow for all member plans needs at least one of periodicities, autoRenewal or paymentMethods, or has to be for legacy subscriptions only or for the others only.'
        : 'Its not allowed to create subscription flow with no periodicities OR autoRenewal OR paymentMethods'
      );
    }
  }

  /**
   * A flow has to be for somebody, and telling legacy subscriptions apart is
   * only possible where the editor shows it.
   */
  private async assertLegacyAllowed(legacy: boolean[] | undefined) {
    if (!legacy) {
      return;
    }

    if (!legacy.length) {
      throw new BadRequestException(
        'A subscription flow has to be for legacy subscriptions, the others, or both'
      );
    }

    if (
      !isForLegacyAndOthers(legacy) &&
      !(await this.features.isEnabled('legacy-subscriptions'))
    ) {
      throw new BadRequestException(
        'Flows for legacy subscriptions need the legacy-subscriptions feature'
      );
    }
  }

  private async filterHasOverlap(
    of: { memberPlanId?: string | null; allMemberPlans?: boolean | null },
    newFlow: Partial<SubscriptionFlowModelUpdateInput>
  ) {
    // In a flow for all plans an open condition takes any value, so it
    // shares every value with the other flow.
    const shares = <T>(a: Set<T>, b: Set<T>) =>
      (!!of.allMemberPlans && (a.size === 0 || b.size === 0)) ||
      [...a].some(value => b.has(value));

    // Only active flows take subscriptions.
    const whereClause = {
      active: true,
      ...(of.allMemberPlans ? { allMemberPlans: true }
      : of.memberPlanId ?
        { memberPlan: { id: of.memberPlanId }, allMemberPlans: false }
      : {}),
    };
    const allFlows = await this.prismaService.subscriptionFlow.findMany({
      where: whereClause,
      select: {
        id: true,
        paymentMethods: {
          select: {
            id: true,
          },
        },
        periodicities: true,
        autoRenewal: true,
        legacy: true,
      },
    });

    const own = allFlows.find(flow => flow.id === newFlow.id);

    for (const flow of allFlows) {
      // skip itself
      if (newFlow.id === flow.id) {
        continue;
      }

      const existingPM = new Set(flow.paymentMethods.map(pm => pm.id));
      const newPM = new Set((newFlow.paymentMethodIds || []).map(pm => pm));

      const existingPe = new Set(flow.periodicities);
      const newPe = new Set(newFlow.periodicities);

      const existingAr = new Set(flow.autoRenewal);
      const newAr = new Set(newFlow.autoRenewal);

      // An update that leaves legacy alone keeps what the flow has; only a new
      // flow falls back to being for both.
      const newLegacy = new Set(
        newFlow.legacy ?? own?.legacy ?? LEGACY_AND_OTHERS
      );

      // Sharing values in every condition means some subscription would
      // fall into both flows.
      if (
        shares(newPM, existingPM) &&
        shares(newPe, existingPe) &&
        shares(newAr, existingAr) &&
        shares(newLegacy, new Set(flow.legacy))
      ) {
        return true;
      }
    }

    return false;
  }

  private async isIntervalValid(
    interval: SubscriptionIntervalCreateInput,
    checkEventUniqueConstraint = true
  ) {
    if (
      interval.daysAwayFromEnding === null ||
      interval.daysAwayFromEnding === undefined
    ) {
      if (
        !subscriptionFlowDaysAwayFromEndingNeedToBeNull.includes(interval.event)
      ) {
        throw new BadRequestException(
          `For event ${interval.event} daysAwayFromEnding can not be null!`
        );
      }
    } else if (
      subscriptionFlowDaysAwayFromEndingNeedToBeNull.includes(interval.event)
    ) {
      throw new BadRequestException(
        `For event ${interval.event} daysAwayFromEnding needs to be null!`
      );
    }

    for (const days of [interval.mailRepeatDays, interval.letterRepeatDays]) {
      if (days === null || days === undefined) {
        continue;
      }

      // Only the failed renewal comes back every night; every other event
      // happens once.
      if (interval.event !== SubscriptionEvent.RENEWAL_FAILED) {
        throw new BadRequestException(
          `Event ${interval.event} is sent once and cannot be repeated.`
        );
      }

      if (!Number.isInteger(days) || days < 1 || days > MAX_REPEAT_DAYS) {
        throw new BadRequestException(
          `A message is repeated every 1 to ${MAX_REPEAT_DAYS} days, or sent once only.`
        );
      }
    }

    if (
      checkEventUniqueConstraint &&
      !subscriptionFlowNonUniqueEvents.includes(interval.event)
    ) {
      const dbIntervals =
        await this.prismaService.subscriptionInterval.findMany({
          where: {
            subscriptionFlow: {
              id: interval.subscriptionFlowId,
            },
          },
        });

      for (const dbInterval of dbIntervals) {
        if (dbInterval.event === interval.event) {
          throw new BadRequestException(
            `For each subscription flow its not allowed to have more than one events of the type ${interval.event}`
          );
        }
      }
    }

    // Limit daysAwayFromEnding
    if (interval.daysAwayFromEnding) {
      await this.assertDayInRange(
        interval.subscriptionFlowId,
        interval.daysAwayFromEnding
      );
    }

    // check for special daysAwayFromEnding event constraints
    if (interval.event === SubscriptionEvent.INVOICE_CREATION) {
      if (!!interval.daysAwayFromEnding && interval.daysAwayFromEnding > 0) {
        throw new BadRequestException(
          `It's not possible to set event ${interval.event} to a date later as the subscription is renewed`
        );
      }
    }

    if (interval.event === SubscriptionEvent.DEACTIVATION_UNPAID) {
      if (!!interval.daysAwayFromEnding && interval.daysAwayFromEnding < 0) {
        throw new BadRequestException(
          `It's not possible to set event ${interval.event} to a date before as the subscription is renewed`
        );
      }
    }
  }
}

function describeEarliestDay(
  { days, periodicity }: EarliestDay,
  isDefault = false
) {
  if (periodicity) {
    return `The earliest day is ${days}, as the flow applies to ${periodicity} subscriptions.`;
  }

  return isDefault ?
      `The earliest day is ${days}: the default flow applies to every subscription without a flow of its own.`
    : `The earliest day is ${days}, as the flow applies to subscriptions of any periodicity.`;
}
