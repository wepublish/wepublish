import { Args, Query, Resolver } from '@nestjs/graphql';
import { Permissions } from '@wepublish/permissions/api';
import {
  AnonymousSubscriber,
  DailySubscriptionStats,
  DashboardSubscription,
  SubscriptionSummary,
} from './dashboard-subscription.model';
import { DashboardSubscriptionService } from './dashboard-subscription.service';
import { SettingName, Settings } from '@wepublish/settings/api';
import {
  CanGetActiveSubscriberFirstNames,
  CanGetSubscriptions,
} from '@wepublish/permissions';

@Resolver()
export class DashboardSubscriptionResolver {
  constructor(private subscriptions: DashboardSubscriptionService) {}

  @Permissions(CanGetSubscriptions)
  @Settings(SettingName.MAKE_NEW_SUBSCRIBERS_API_PUBLIC)
  @Query(returns => [DashboardSubscription], {
    name: 'newSubscribers',
    description: `
      Returns all new subscribers in a given timeframe.
      Includes already deactivated ones.
    `,
  })
  newSubscribers(
    @Args('start') start: Date,
    @Args('end', { nullable: true, type: () => Date }) end: Date | null
  ) {
    return this.subscriptions.newSubscribers(start, end ?? new Date());
  }

  @Permissions(CanGetSubscriptions)
  @Settings(SettingName.MAKE_ACTIVE_SUBSCRIBERS_API_PUBLIC)
  @Query(returns => [DashboardSubscription], {
    name: 'activeSubscribers',
    description: `
      Returns all active subscribers.
      Includes subscribers with a cancelled but not run out subscription.
    `,
  })
  activeSubscribers() {
    return this.subscriptions.activeSubscribers();
  }

  @Permissions(CanGetActiveSubscriberFirstNames)
  @Query(returns => [AnonymousSubscriber], {
    name: 'activeSubscriberFirstNames',
    description: `
      Returns the first name and creation date of every active subscription, newest first.
      Active includes a cancelled subscription that has not run out yet. Nothing else about the subscriber is exposed.
    `,
  })
  activeSubscriberFirstNames() {
    return this.subscriptions.activeSubscriberFirstNames();
  }

  @Permissions(CanGetSubscriptions)
  @Settings(SettingName.MAKE_RENEWING_SUBSCRIBERS_API_PUBLIC)
  @Query(returns => [DashboardSubscription], {
    name: 'renewingSubscribers',
    description: `
      Returns all renewing subscribers in a given timeframe.
    `,
  })
  renewingSubscribers(
    @Args('start') start: Date,
    @Args('end', { nullable: true, type: () => Date }) end: Date | null
  ) {
    return this.subscriptions.renewingSubscribers(start, end ?? new Date());
  }

  @Permissions(CanGetSubscriptions)
  @Settings(SettingName.MAKE_NEW_DEACTIVATIONS_API_PUBLIC)
  @Query(returns => [DashboardSubscription], {
    name: 'newDeactivations',
    description: `
      Returns all new deactivations in a given timeframe.
      This considers the time the deactivation was made, not when the subscription runs out.
    `,
  })
  newDeactivations(
    @Args('start') start: Date,
    @Args('end', { nullable: true, type: () => Date }) end: Date | null
  ) {
    return this.subscriptions.newDeactivations(start, end ?? new Date());
  }

  @Permissions(CanGetSubscriptions)
  @Query(returns => [DailySubscriptionStats], {
    name: 'dailySubscriptionStats',
    description: `
      Returns daily stats in a given timeframe of at most 36 months.
    `,
  })
  async DailySubscriptionStats(
    @Args('start') start: Date,
    @Args('end', { nullable: true, type: () => Date }) end: Date | null,
    @Args('memberPlanIds', { nullable: true, type: () => [String] })
    memberPlanIds: string[] | null
  ) {
    return await this.subscriptions.dailySubscriptionStats(
      start,
      end ?? new Date(),
      memberPlanIds ?? []
    );
  }

  @Permissions(CanGetSubscriptions)
  @Query(returns => SubscriptionSummary, {
    name: 'subscriptionSummary',
    description:
      'Subscription figures from start to end: totals, per member plan, per month and by deactivation reason. Equals the daily figures of the dashboard added up over the days, so prefer it for figures. Covers whole days in the time zone of the server (normally UTC), at most 36 months. Days after today count 0 for created, replaced, renewed, deactivated and overdue. Counts subscriptions, not people. No personal data.',
  })
  subscriptionSummary(
    @Args('start', {
      description: 'A moment on the first day. The whole day is covered.',
    })
    start: Date,
    @Args('end', {
      nullable: true,
      type: () => Date,
      description:
        'A moment on the last day. The whole day is covered. Default: today.',
    })
    end: Date | null,
    @Args('memberPlanIds', {
      nullable: true,
      type: () => [String],
      description:
        'Count only subscriptions of these member plans. An unknown ID is an error. Default: all member plans.',
    })
    memberPlanIds: string[] | null
  ) {
    return this.subscriptions.subscriptionSummary(
      start,
      end ?? new Date(),
      memberPlanIds ?? []
    );
  }
}
