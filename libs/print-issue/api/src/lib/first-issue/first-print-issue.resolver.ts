import {
  Field,
  ObjectType,
  Parent,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { FeaturesService } from '@wepublish/features/api';
import { PublicSubscription } from '@wepublish/membership/api';
import { PublicPrintIssue } from '../print-issue-start.resolver';
import { ymdToDbDate } from '../rules/dates';
import {
  FirstPrintIssueDataloader,
  firstPrintIssueKey,
} from './first-print-issue.dataloader';

@ObjectType({
  description: 'The printed issue a subscription starts with («Abo-Start»).',
})
export class SubscriptionFirstPrintIssue {
  @Field(() => PublicPrintIssue, {
    nullable: true,
    description:
      'The first issue; null while the reader chose the upcoming issue and staff have not created it.',
  })
  issue!: PublicPrintIssue | null;

  @Field(() => PublicPrintIssue, {
    nullable: true,
    description:
      'While that issue does not exist yet: the issue the subscription starts after.',
  })
  after!: PublicPrintIssue | null;
}

/**
 * Not behind a permission: it says nothing the public printIssueStart does
 * not say, and readers see their own subscription.
 */
@Resolver(() => PublicSubscription)
export class SubscriptionFirstPrintIssueResolver {
  constructor(
    private features: FeaturesService,
    private firstIssues: FirstPrintIssueDataloader
  ) {}

  @ResolveField(() => SubscriptionFirstPrintIssue, {
    nullable: true,
    description:
      'The printed issue the subscription starts with; null without a chosen «Abo-Start» or without print issues.',
  })
  async firstPrintIssue(
    @Parent()
    { firstPrintIssueId, firstPrintIssueAfter }: PublicSubscription
  ) {
    if (
      !firstPrintIssueId ||
      !(await this.features.isEnabled('print-export'))
    ) {
      return null;
    }

    const view = await this.firstIssues.load(
      firstPrintIssueKey({
        id: firstPrintIssueId,
        after: !!firstPrintIssueAfter,
      })
    );

    return view && { issue: view.issue, after: view.after };
  }

  @ResolveField(() => Date, {
    nullable: true,
    description:
      'The day the printed issues of the subscription count from: the ship day of its first issue (see firstPrintIssue). While no issue ships on or after a start day that was set ahead, firstPrintIssue is empty and this is that day.',
  })
  async firstPrintIssueFrom(
    @Parent()
    {
      firstPrintIssueId,
      firstPrintIssueAfter,
      firstPrintIssueFrom,
    }: PublicSubscription & { firstPrintIssueFrom?: Date | null }
  ) {
    if (!(await this.features.isEnabled('print-export'))) {
      return null;
    }

    // a day no issue ships on or after yet, or one stored by an instance
    // still on the old code while a release rolled out
    if (!firstPrintIssueId) {
      return firstPrintIssueFrom ?? null;
    }

    const view = await this.firstIssues.load(
      firstPrintIssueKey({
        id: firstPrintIssueId,
        after: !!firstPrintIssueAfter,
      })
    );

    return view ? ymdToDbDate(view.from) : null;
  }
}
