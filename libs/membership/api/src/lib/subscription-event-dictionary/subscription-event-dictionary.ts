import {
  Action,
  LookupActionInput,
  TemplateAction,
} from './subscription-event-dictionary.type';
import { startOfDay, subDays } from 'date-fns';
import {
  MailTemplate,
  PaymentMethod,
  PrismaClient,
  Subscription,
  SubscriptionEvent,
  SubscriptionFlow,
  SubscriptionInterval,
} from '@prisma/client';
import { Injectable, NotFoundException } from '@nestjs/common';
import { isLegacySubscription } from '../subscription/legacy-subscription';

/**
 * This class loads all subscription flows and allows filtering by member plan,
 * payment method, periodicity, renewal and EITHER the daysAwayFromEnding or a
 * list of event names.
 */
@Injectable()
export class SubscriptionEventDictionary {
  private allFlows: (SubscriptionFlow & {
    actions: Action[];
    paymentMethods: PaymentMethod[];
    intervals: (SubscriptionInterval & { mailTemplate: MailTemplate | null })[];
  })[] = [];

  constructor(private prismaService: PrismaClient) {}

  /**
   * Get the earliest date when an invoice must be created.
   * @param date The current date.
   * @returns The earliest date.
   */
  public async getEarliestInvoiceCreationDate(date: Date): Promise<Date> {
    await this.initialize();
    const allIntervals = this.allFlows.map(flow => flow.intervals).flat();
    const allCreationEvents = allIntervals.filter(
      interval => interval.event === SubscriptionEvent.INVOICE_CREATION
    );

    if (allCreationEvents.length === 0) {
      throw new NotFoundException('No invoice creation date found!');
    }

    let earliest = Number.MAX_SAFE_INTEGER;
    for (const event of allCreationEvents) {
      if (
        event.daysAwayFromEnding !== null &&
        event.daysAwayFromEnding < earliest
      ) {
        earliest = event.daysAwayFromEnding;
      }
    }
    return subDays(this.normalizeDate(date), earliest);
  }

  /**
   * Get an array of the dates where custom events have been defined.
   * @param date The current date.
   * @returns An array of dates.
   */
  public async getDatesWithCustomEvent(date: Date): Promise<Date[]> {
    await this.initialize();
    const customEventDaysAwayFromEnding: number[] = [];
    const allIntervals = this.allFlows.map(flow => flow.intervals).flat();
    const allCustomEvents = allIntervals.filter(
      interval => interval.event === SubscriptionEvent.CUSTOM
    );
    for (const event of allCustomEvents) {
      if (
        event.daysAwayFromEnding !== null &&
        !customEventDaysAwayFromEnding.includes(event.daysAwayFromEnding)
      ) {
        customEventDaysAwayFromEnding.push(event.daysAwayFromEnding);
      }
    }
    return customEventDaysAwayFromEnding.map(daysAwayFromEnding =>
      subDays(this.normalizeDate(date), daysAwayFromEnding)
    );
  }

  /**
   * Try to get the MailTemplates for a specific filter of [memberPlan,
   * paymentMethod, periodicity, autoRenewal, legacy]. You additionally need to pass
   * either `daysAwayFromEnding` or `events` to filter further. If any
   * filter leads to an empty result set, the templates of the default flow are
   * returned.
   * @param query The filter of the above properties.
   * @returns An array of MailTemplates.
   */
  public async getActionsForSubscriptions(
    query: LookupActionInput
  ): Promise<Action[]> {
    await this.initialize();
    if (query.daysAwayFromEnding && query.events) {
      throw new Error(
        'Its not supported to query for daysAwayFromEnding combined with an event list'
      );
    }

    const defaultFlow = this.allFlows.find(flow => flow.default);

    if (!defaultFlow) {
      throw new Error('Default flow is missing!');
    }

    // A flow for all plans takes any value of a condition it leaves open.
    const takes = <T>(open: boolean, values: T[], value: T) =>
      (open && !values.length) || values.includes(value);

    const matching = this.allFlows.filter(
      flow =>
        !flow.default &&
        takes(
          flow.allMemberPlans,
          flow.paymentMethods.map(pm => pm.id),
          query.paymentMethodId
        ) &&
        takes(flow.allMemberPlans, flow.periodicities, query.periodicity) &&
        takes(flow.allMemberPlans, flow.autoRenewal, query.autorenwal) &&
        takes(flow.allMemberPlans, flow.legacy, query.legacy)
    );
    // A flow of the subscription's own plan comes before one for all plans.
    const ofPlan = matching.filter(
      flow => !flow.allMemberPlans && flow.memberPlanId === query.memberplanId
    );
    const filteredFlows =
      ofPlan.length ? ofPlan : matching.filter(flow => flow.allMemberPlans);

    if (filteredFlows.length === 0) {
      return this.getActionByDay(
        defaultFlow.actions,
        query.daysAwayFromEnding,
        query.events
      );
    }

    return this.getActionByDay(
      filteredFlows[0].actions,
      query.daysAwayFromEnding,
      query.events
    );
  }

  /**
   * Load all subscription flows. This is automatically called once per instance.
   * {@link getActionsForSubscriptions}.
   */
  private async initialize() {
    this.allFlows = (
      await this.prismaService.subscriptionFlow.findMany({
        include: {
          paymentMethods: true,
          intervals: {
            include: {
              mailTemplate: true,
            },
          },
        },
      })
    )
      // A switched-off flow passes its subscriptions to the next one; the
      // default flow is never off.
      .filter(flow => flow.default || flow.active !== false)
      .map(flow => {
        return {
          ...flow,
          actions: flow.intervals.map(int => ({
            type: int.event,
            daysAwayFromEnding: int.daysAwayFromEnding,
            mailTemplateId: int.mailTemplate ? int.mailTemplate.id : null,
            sendAsLetter: int.sendAsLetter,
            mailRepeatDays: int.mailRepeatDays ?? null,
            letterRepeatDays: int.letterRepeatDays ?? null,
          })),
        };
      });

    const defaultFlows = this.allFlows.filter(flow => flow.default);

    if (defaultFlows.length === 0) {
      throw new NotFoundException('Default user subscription flow not found!');
    }

    if (defaultFlows.length > 1) {
      throw new Error(
        'Multiple default memberplans found! This is a data integrity error!'
      );
    }

    const nonDefaultFlows = this.allFlows.filter(flow => !flow.default);
    if (
      nonDefaultFlows.filter(flow => !flow.memberPlanId && !flow.allMemberPlans)
        .length
    ) {
      throw new Error(
        'Subscription Flow with no memberplan found that is not default! This is a data integrity error!'
      );
    }
  }

  /**
   * Filter the MailTemplates stored for a specific flow. They can either be
   * filtered by `daysAwayFromEnding` or by `lookupEvents`.
   * @param timeline The leaf of the store.
   * @param daysAwayFromEnding Number of days away from ending.
   * @param lookupEvents The event identifiers.
   * @returns Array of mail templates.
   */
  private getActionByDay(
    timeline: Action[],
    daysAwayFromEnding: number | undefined,
    lookupEvents: SubscriptionEvent[] | undefined
  ): Action[] {
    if (lookupEvents) {
      return timeline.filter(e => lookupEvents.includes(e.type));
    }
    // Return user actions for null and 0!
    if (!daysAwayFromEnding) {
      return timeline.filter(
        t => t.daysAwayFromEnding === 0 || t.daysAwayFromEnding === null
      );
    }
    return timeline.filter(t => t.daysAwayFromEnding === daysAwayFromEnding);
  }

  private normalizeDate(date: Date): Date {
    return startOfDay(date);
  }

  /**
   * Get the External Mail Template name for a specific subscription and subscription event.
   * @param prisma The Prisma client.
   * @param subsciption The subscription to search for.
   * @param subscriptionEvent The event to search for.
   * @returns The external template identifier OR undefined of none was found.
   */
  public async getSubsciptionTemplateIdentifier(
    subsciption: Subscription,
    subscriptionEvent: SubscriptionEvent
  ): Promise<string | undefined> {
    return (
      await this.getSubscriptionTemplateAction(subsciption, subscriptionEvent)
    )?.mailTemplateId;
  }

  /**
   * The template a subscription's flow uses for an event, and whether users
   * in letter mode get it printed. Undefined when the flow has no template.
   */
  public async getSubscriptionTemplateAction(
    subsciption: Subscription,
    subscriptionEvent: SubscriptionEvent
  ): Promise<TemplateAction | undefined> {
    const include = {
      intervals: {
        where: {
          event: subscriptionEvent,
        },
        include: {
          mailTemplate: true,
        },
      },
    };
    const autoRenewal = { has: subsciption.autoRenew };
    const periodicities = { has: subsciption.paymentPeriodicity };
    const paymentMethods = { some: { id: subsciption.paymentMethodID } };
    const legacy = { has: isLegacySubscription(subsciption) };

    // The same order as getActionsForSubscriptions: a flow of the plan, then
    // one for all plans, then the default flow.
    const flow =
      (await this.prismaService.subscriptionFlow.findFirst({
        where: {
          default: false,
          active: true,
          allMemberPlans: false,
          memberPlan: {
            id: subsciption.memberPlanID,
          },
          autoRenewal,
          periodicities,
          paymentMethods,
          legacy,
        },
        include,
      })) ??
      // A flow for all plans takes any value of a condition it leaves open.
      (await this.prismaService.subscriptionFlow.findFirst({
        where: {
          default: false,
          active: true,
          allMemberPlans: true,
          AND: [
            { OR: [{ autoRenewal: { isEmpty: true } }, { autoRenewal }] },
            { OR: [{ periodicities: { isEmpty: true } }, { periodicities }] },
            { OR: [{ paymentMethods: { none: {} } }, { paymentMethods }] },
            { OR: [{ legacy: { isEmpty: true } }, { legacy }] },
          ],
        },
        include,
      })) ??
      (await this.prismaService.subscriptionFlow.findFirst({
        where: {
          default: true,
        },
        include,
      }));
    const interval = flow?.intervals[0];

    if (!interval?.mailTemplate) {
      return undefined;
    }

    return {
      mailTemplateId: interval.mailTemplate.id,
      sendAsLetter: interval.sendAsLetter,
    };
  }
}
