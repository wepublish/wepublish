import {
  AllPermissions,
  CanGetInvoices,
  CanGetSubscriptions,
} from '@wepublish/permissions';
import { addDays, addMonths, format } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { OperationRefused } from '../graphql/operation-guard';
import { ContentTool, ToolContext, withoutEmpty } from './content-tool';
import { rangeOf } from './days';
import { websiteLink } from './links';

const TOPICS = ['subscriptions', 'revenue', 'articles'] as const;

type Topic = (typeof TOPICS)[number];

export type StatisticsInput = {
  from?: string;
  to?: string;
  about?: Topic[];
};

type Plan = { plan: string };
type Month = { month: string };
type Subscriptions = { active_at_end: number; new: number; ended: number };
type Payments = { paid: number; invoices: number };

export type StatisticsOutput = {
  from: string;
  to: string;
  subscriptions?: Partial<
    Subscriptions & {
      active_at_start: number;
      change: number;
      renewed: number;
      changed_plan: number;
      overdue: number;
      renewal_rate_percent: number;
      cancellation_rate_percent: number;
      upcoming: {
        renewals: number;
        first_renewals: number;
        repeat_renewals: number;
        ending: number;
        cancelled: number;
      };
      by_plan: (Plan & Subscriptions)[];
      by_month: (Month & Subscriptions)[];
      why_ended: Record<string, number>;
    }
  >;
  revenue?: (Payments & {
    currency: string;
    set_as_paid_by_hand: number;
    still_open: number;
    by_plan: (Plan & Payments)[];
    by_month: (Month & Payments)[];
  })[];
  articles?: {
    published: number;
    most_read?: { id: string; title: string; url: string }[];
  };
  not_allowed?: string;
  note?: string;
};

const SUBSCRIPTIONS = /* GraphQL */ `
  query SubscriptionStatistics(
    $start: DateTime!
    $end: DateTime!
    $today: DateTime!
    $last: DateTime!
    $untilNow: Boolean!
    $fromNow: Boolean!
  ) {
    subscriptionSummary(start: $start, end: $end) @include(if: $untilNow) {
      activeAtStart
      activeAtEnd
      created
      replaced
      renewed
      deactivated
      overdue
      renewalRate
      cancellationRate
      byMemberPlan {
        memberPlan
        activeAtEnd
        created
        deactivated
      }
      byMonth {
        month
        activeAtEnd
        created
        deactivated
      }
      deactivationReasons {
        reason
        count
      }
    }
    upcoming: subscriptionSummary(start: $today, end: $last)
      @include(if: $fromNow) {
      upcomingFirstRenewals
      upcomingRepeatRenewals
      ending
      upcomingDeactivations
    }
  }
`;

const REVENUE = /* GraphQL */ `
  query RevenueStatistics($start: DateTime!, $end: DateTime!) {
    revenueSummary(start: $start, end: $end) {
      currency
      amount
      invoiceCount
      manuallyPaidAmount
      manuallyPaidCount
      openAmount
      openCount
      byMemberPlan {
        memberPlan
        amount
        invoiceCount
      }
      byMonth {
        month
        amount
        invoiceCount
      }
    }
  }
`;

const ARTICLES = /* GraphQL */ `
  query ArticleStatistics(
    $filter: ArticleFilter
    $start: DateTime!
    $untilNow: Boolean!
  ) {
    articles(filter: $filter, take: 1) {
      totalCount
    }
    hotAndTrending(start: $start, take: 10) @include(if: $untilNow) {
      id
      url
      published {
        title
      }
    }
  }
`;

const ABOUT_SUBSCRIPTIONS =
  'Subscriptions: active means paid for that day, also if already cancelled. `new` were created in this time and paid. `ended` were cancelled or not paid, see `why_ended`. `overdue` ran out in this time and were neither renewed nor cancelled; they are not in `ended`. So active_at_start + new - ended need not be active_at_end. `renewal_rate_percent`: of all that came to their end in this time, how many renewed or changed the plan; `cancellation_rate_percent` is the rest. These are the numbers of the audience dashboard in the editor.';
const aboutUpcoming = (start: string) =>
  `\`upcoming\` is from ${start} until \`to\`: \`renewals\` are due for renewal and have automatic renewal on, \`first_renewals\` of them for the first time; whether they renew depends on payment. \`ending\` will end: \`cancelled\` of them were cancelled, the others do not renew automatically.`;
const COUNTED_UNTIL_TODAY =
  'All other subscription numbers stop today: active_at_end is as of today.';
const ABOUT_REVENUE =
  'Revenue: `paid` was paid in this time; invoices set as paid by hand are not in it. `still_open` was due in this time and is not paid as of today.';

const READING_UNTIL_TODAY =
  'Which articles were read most is known only up to today: leave out `to`.';
const NOTHING_ABOUT_READING =
  'There are no numbers about reading: no web analytics is connected here, or it has nothing for this time.';

const MOST_PLANS = 30;

const FRESH_MS = 60_000;
const MOST_ANSWERS = 100;
const MAY_BE_OLD = 'The numbers may be up to a minute old.';

const recent = new Map<
  string,
  { until: number; answer: Promise<StatisticsOutput> }
>();

export const forgetStatistics = () => recent.clear();

const largestOf = (topic: string, plans: number) =>
  plans > MOST_PLANS ?
    `by_plan of ${topic} shows the ${MOST_PLANS} largest of ${plans} plans.`
  : undefined;

type Changes = { activeAtEnd: number; created: number; deactivated: number };
type Paid = { amount: number; invoiceCount: number };

const dayOnServer = (day: string, hour: number) => {
  const [year, month, date] = day.split('-').map(Number);

  return new Date(year, month - 1, date, hour);
};

const changesOf = ({ activeAtEnd, created, deactivated }: Changes) => ({
  active_at_end: activeAtEnd,
  new: created,
  ended: deactivated,
});

const units = (cents: number) => Math.round(cents) / 100;

const paymentsOf = ({ amount, invoiceCount }: Paid) => ({
  paid: units(amount),
  invoices: invoiceCount,
});

type Days = ReturnType<typeof rangeOf> & { firstDay: string; lastDay: string };

const today = ({ now, timeZone }: ToolContext) =>
  formatInTimeZone(now, timeZone, 'yyyy-MM-dd');

const todayOnServer = ({ now }: ToolContext) => format(now, 'yyyy-MM-dd');

const looksAhead = ({ lastDay }: Days, context: ToolContext) =>
  lastDay > todayOnServer(context);

const looksBack = ({ firstDay }: Days, context: ToolContext) =>
  firstDay <= todayOnServer(context);

type Summary = Changes & {
  activeAtStart: number;
  replaced: number;
  renewed: number;
  overdue: number;
  renewalRate: number | null;
  cancellationRate: number | null;
  byMemberPlan: (Changes & { memberPlan: string })[];
  byMonth: (Changes & { month: string })[];
  deactivationReasons: { reason: string; count: number }[];
};

type Upcoming = {
  upcomingFirstRenewals: number;
  upcomingRepeatRenewals: number;
  ending: number;
  upcomingDeactivations: number;
};

const upcomingOf = ({
  upcomingFirstRenewals,
  upcomingRepeatRenewals,
  ending,
  upcomingDeactivations,
}: Upcoming) => ({
  renewals: upcomingFirstRenewals + upcomingRepeatRenewals,
  first_renewals: upcomingFirstRenewals,
  repeat_renewals: upcomingRepeatRenewals,
  ending: ending + upcomingDeactivations,
  cancelled: upcomingDeactivations,
});

const summaryOf = (summary: Summary) => ({
  active_at_start: summary.activeAtStart,
  ...changesOf(summary),
  change: summary.activeAtEnd - summary.activeAtStart,
  renewed: summary.renewed,
  changed_plan: summary.replaced,
  overdue: summary.overdue,
  renewal_rate_percent: summary.renewalRate,
  cancellation_rate_percent: summary.cancellationRate,
  by_plan: summary.byMemberPlan
    .slice(0, MOST_PLANS)
    .map(({ memberPlan, ...plan }) => ({
      plan: memberPlan,
      ...changesOf(plan),
    })),
  by_month: summary.byMonth.map(({ month, ...changes }) => ({
    month,
    ...changesOf(changes),
  })),
  why_ended: Object.fromEntries(
    summary.deactivationReasons.map(({ reason, count }) => [reason, count])
  ),
});

const subscriptionsIn = async (
  days: Days,
  context: ToolContext,
  cut: string[]
): Promise<StatisticsOutput['subscriptions']> => {
  const { firstDay, lastDay } = days;
  const now = todayOnServer(context);
  const untilNow = looksBack(days, context);
  const fromNow = looksAhead(days, context);
  const { data } = await context.ask<{
    subscriptionSummary?: Summary;
    upcoming?: Upcoming;
  }>(SUBSCRIPTIONS, {
    start: dayOnServer(firstDay, 12).toISOString(),
    end: dayOnServer(fromNow ? now : lastDay, 12).toISOString(),
    today: dayOnServer(untilNow ? now : firstDay, 12).toISOString(),
    last: dayOnServer(lastDay, 12).toISOString(),
    untilNow,
    fromNow,
  });
  const { upcoming, subscriptionSummary } = data;
  const largest =
    subscriptionSummary &&
    largestOf('subscriptions', subscriptionSummary.byMemberPlan.length);

  if (largest) {
    cut.push(largest);
  }

  return withoutEmpty({
    ...(subscriptionSummary && summaryOf(subscriptionSummary)),
    upcoming: upcoming && upcomingOf(upcoming),
  }) as StatisticsOutput['subscriptions'];
};

const revenueIn = async (
  { firstDay, lastDay }: Days,
  { ask }: ToolContext,
  cut: string[]
): Promise<StatisticsOutput['revenue']> => {
  const { data } = await ask<{
    revenueSummary: (Paid & {
      currency: string;
      manuallyPaidAmount: number;
      openAmount: number;
      byMemberPlan: (Paid & { memberPlan: string | null })[];
      byMonth: (Paid & { month: string })[];
    })[];
  }>(REVENUE, {
    start: dayOnServer(firstDay, 0).toISOString(),
    end: addDays(dayOnServer(lastDay, 0), 1).toISOString(),
  });

  const largest = largestOf(
    'revenue',
    Math.max(
      0,
      ...data.revenueSummary.map(({ byMemberPlan }) => byMemberPlan.length)
    )
  );

  if (largest) {
    cut.push(largest);
  }

  return data.revenueSummary.map(summary => ({
    currency: summary.currency,
    ...paymentsOf(summary),
    set_as_paid_by_hand: units(summary.manuallyPaidAmount),
    still_open: units(summary.openAmount),
    by_plan: summary.byMemberPlan
      .slice(0, MOST_PLANS)
      .map(({ memberPlan, ...plan }) => ({
        plan: memberPlan ?? '(without subscription)',
        ...paymentsOf(plan),
      })),
    by_month: summary.byMonth.map(({ month, ...paid }) => ({
      month,
      ...paymentsOf(paid),
    })),
  }));
};

const isUntilNow = (lastDay: string, context: ToolContext) =>
  lastDay >= today(context);

const articlesIn = async (
  { from, before, lastDay }: Days,
  context: ToolContext
): Promise<StatisticsOutput['articles']> => {
  const { ask } = context;
  const { data } = await ask<{
    articles: { totalCount: number };
    hotAndTrending?: {
      id: string;
      url?: string | null;
      published?: { title?: string | null } | null;
    }[];
  }>(ARTICLES, {
    filter: {
      published: true,
      includeHidden: true,
      publicationDateFrom: {
        comparison: 'GreaterThanOrEqual',
        date: from?.toISOString(),
      },
      publicationDateTo: {
        comparison: 'LowerThan',
        date: before?.toISOString(),
      },
    },
    start: from?.toISOString(),
    untilNow: isUntilNow(lastDay, context),
  });
  const mostRead = data.hotAndTrending
    ?.filter(({ published }) => published)
    .map(({ id, url, published }) => ({
      id: `article:${id}`,
      title: published?.title ?? '(without title)',
      url: websiteLink(url, context) ?? '',
    }));

  return {
    published: data.articles.totalCount,
    ...(mostRead?.length && { most_read: mostRead }),
  };
};

const daysOf = ({ from, to }: StatisticsInput, context: ToolContext) => {
  const { now, timeZone } = context;
  const { lastDay = today(context) } = rangeOf({ to }, now, timeZone);

  return rangeOf(
    {
      from:
        from?.trim() ||
        format(addMonths(dayOnServer(lastDay, 12), -11), 'yyyy-MM-01'),
      to: lastDay,
    },
    now,
    timeZone
  ) as Days;
};

async function count(
  input: StatisticsInput,
  days: Days,
  context: ToolContext
): Promise<StatisticsOutput> {
  const { can } = context;
  const about = input.about?.length ? input.about : [...TOPICS];
  const allowed: Record<Topic, boolean> = {
    subscriptions: can(CanGetSubscriptions),
    revenue: can(CanGetInvoices),
    articles: true,
  };
  const wanted = (topic: Topic) => about.includes(topic) && allowed[topic];
  const notAllowed = about.filter(topic => !allowed[topic]);

  if (!about.some(wanted)) {
    throw new OperationRefused(
      `The signed-in person may not see statistics about ${notAllowed.join(' and ')}. Tell them.`
    );
  }

  const cut: string[] = [];
  const subscriptions =
    wanted('subscriptions') ? await subscriptionsIn(days, context, cut) : null;
  const revenue =
    wanted('revenue') ? await revenueIn(days, context, cut) : null;
  const articles = wanted('articles') ? await articlesIn(days, context) : null;

  return withoutEmpty({
    from: days.firstDay,
    to: days.lastDay,
    subscriptions,
    revenue,
    articles,
    not_allowed:
      notAllowed.length > 0 &&
      `The signed-in person may not see ${notAllowed.join(' and ')}.`,
    note: [
      subscriptions && looksBack(days, context) && ABOUT_SUBSCRIPTIONS,
      subscriptions &&
        looksAhead(days, context) &&
        aboutUpcoming(looksBack(days, context) ? 'today' : '`from`'),
      subscriptions &&
        looksAhead(days, context) &&
        looksBack(days, context) &&
        COUNTED_UNTIL_TODAY,
      revenue && ABOUT_REVENUE,
      ...cut,
      articles &&
        !articles.most_read &&
        (isUntilNow(days.lastDay, context) ?
          NOTHING_ABOUT_READING
        : READING_UNTIL_TODAY),
      MAY_BE_OLD,
    ]
      .filter(Boolean)
      .join(' '),
  }) as StatisticsOutput;
}

const keyOf = (input: StatisticsInput, days: Days, context: ToolContext) =>
  JSON.stringify([
    days.firstDay,
    days.lastDay,
    today(context),
    todayOnServer(context),
    input.about?.length ? [...new Set(input.about)].sort() : TOPICS,
    AllPermissions.map(permission => (context.can(permission) ? 1 : 0)).join(
      ''
    ),
  ]);

async function run(
  input: StatisticsInput,
  context: ToolContext
): Promise<StatisticsOutput> {
  const days = daysOf(input, context);
  const key = keyOf(input, days, context);
  const now = context.now.getTime();
  const kept = recent.get(key);

  recent.delete(key);

  if (kept && kept.until > now) {
    recent.set(key, kept);

    return kept.answer.catch(() => count(input, days, context));
  }

  const answer = count(input, days, context);

  recent.set(key, { until: now + FRESH_MS, answer });

  if (recent.size > MOST_ANSWERS) {
    const [oldest] = recent.keys();

    recent.delete(oldest);
  }

  answer.catch(() => {
    if (recent.get(key)?.answer === answer) {
      recent.delete(key);
    }
  });

  return answer;
}

const numbers = (...names: string[]) =>
  Object.fromEntries(names.map(name => [name, { type: 'number' as const }]));

const rows = (key: string, ...names: string[]) => ({
  type: 'array' as const,
  items: {
    type: 'object' as const,
    properties: { [key]: { type: 'string' as const }, ...numbers(...names) },
  },
});

export const statistics: ContentTool<StatisticsInput, StatisticsOutput> = {
  name: 'statistics',
  title: 'Statistics about subscriptions, revenue and articles',
  description:
    'Ready-made numbers for a time range: active, new, renewed and ended subscriptions, renewal and cancellation rate, revenue and open invoices, each also by member plan and by month, published and most read articles. With `to` in the future also how many subscriptions are due for renewal or will end until then. Use this for questions about subscriptions, revenue or articles: how many, how much or how it develops; do not count or add up yourself. Amounts are in the currency, not in cents. At most 36 months per call.',
  inputSchema: {
    type: 'object',
    properties: {
      from: {
        type: 'string',
        maxLength: 40,
        description:
          'First day, e.g. 2026-11-03, 2026-11 or 2026. Left out: the last twelve months.',
      },
      to: {
        type: 'string',
        maxLength: 40,
        description:
          'Last day, included; 2026-11 means until the end of it. Left out: today.',
      },
      about: {
        type: 'array',
        items: { type: 'string', enum: [...TOPICS] },
        description: 'Only these. Left out: all.',
      },
    },
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      from: { type: 'string' },
      to: { type: 'string' },
      subscriptions: {
        type: 'object',
        properties: {
          ...numbers(
            'active_at_start',
            'active_at_end',
            'change',
            'new',
            'ended',
            'renewed',
            'changed_plan',
            'overdue',
            'renewal_rate_percent',
            'cancellation_rate_percent'
          ),
          upcoming: {
            type: 'object',
            properties: numbers(
              'renewals',
              'first_renewals',
              'repeat_renewals',
              'ending',
              'cancelled'
            ),
          },
          by_plan: rows('plan', 'active_at_end', 'new', 'ended'),
          by_month: rows('month', 'active_at_end', 'new', 'ended'),
          why_ended: {
            type: 'object',
            additionalProperties: { type: 'number' },
          },
        },
      },
      revenue: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            currency: { type: 'string' },
            ...numbers('paid', 'invoices', 'set_as_paid_by_hand', 'still_open'),
            by_plan: rows('plan', 'paid', 'invoices'),
            by_month: rows('month', 'paid', 'invoices'),
          },
        },
      },
      articles: {
        type: 'object',
        properties: {
          published: { type: 'number' },
          most_read: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                url: { type: 'string' },
              },
            },
          },
        },
      },
      not_allowed: { type: 'string' },
      note: { type: 'string' },
    },
    required: ['from', 'to'],
  },
  documents: [SUBSCRIPTIONS, REVENUE, ARTICLES],
  run,
};
