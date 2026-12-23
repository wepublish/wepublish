import { GraphQLSchema } from 'graphql';
import {
  answerOf,
  externalArgs,
  Lookup,
  MutationCall,
  mutationCalls,
  Uncounted,
} from './mutation-arguments';

type Reach = { count: number; what: string };

type Flow = {
  id: string;
  default: boolean;
  memberPlan?: { name: string } | null;
  numberOfSubscriptions: number;
  intervals: {
    id: string;
    event: string;
    mailTemplate?: { id: string } | null;
  }[];
};

const TAG = `query TagOf($id: String!) { tag(id: $id) { tag type } }`;

const TAGGED = {
  Article: `query Tagged($tags: [String!]) { articles(filter: { tags: $tags, includeHidden: true }, take: 1) { totalCount } }`,
  Page: `query Tagged($tags: [String!]) { pages(filter: { tags: $tags, includeHidden: true }, take: 1) { totalCount } }`,
  Event: `query Tagged($tags: [String!]) { events(filter: { tags: $tags }, take: 1) { totalCount } }`,
  Author: `query Tagged($tags: [String!]) { authors(filter: { tagIds: $tags }, take: 1) { totalCount } }`,
  Comment: `query Tagged($tags: [String!]) { comments(filter: { tags: $tags }, take: 1) { totalCount } }`,
};

const TAGGED_WORDS: Record<keyof typeof TAGGED, [string, string]> = {
  Article: ['article', 'articles'],
  Page: ['page', 'pages'],
  Event: ['event', 'events'],
  Author: ['author', 'authors'],
  Comment: ['comment', 'comments'],
};

const FLOWS = `query Flows {
  subscriptionFlows(defaultFlowOnly: false) { id default memberPlan { name } numberOfSubscriptions intervals { id event mailTemplate { id } } }
}`;

const TEMPLATE_USE = `query TemplateUse {
  subscriptionFlows(defaultFlowOnly: false) { id default memberPlan { name } numberOfSubscriptions intervals { id event mailTemplate { id } } }
  systemMails { event mailTemplate { id } }
}`;

const SWITCH = `query Switch($audience: MailAudienceInput!, $channel: MailChannel!) {
  deliveryModeAudiencePreview(audience: $audience, channel: $channel) { userCount userChoiceCount withoutAddressCount }
}`;

const SUGGESTIONS = `query Suggestions($kind: DeliverySuggestionKind!, $filter: DeliverySuggestionFilter) {
  deliverySuggestions(kind: $kind, filter: $filter, take: 1) { totalCount }
}`;

export const COUNTING_CONTENT = [TAG, ...Object.values(TAGGED)];
export const COUNTING_SETTINGS = [FLOWS, TEMPLATE_USE, SWITCH, SUGGESTIONS];

const nobody: Reach = { count: 0, what: '' };

const plural = (count: number, [one, many]: [string, string]) =>
  `${count} ${count === 1 ? one : many}`;

const flowName = (flow: Flow) =>
  flow.default ? 'the default flow'
  : flow.memberPlan ? `the flow of «${flow.memberPlan.name}»`
  : 'the flow for all member plans';

const flows = async (lookup: Lookup) =>
  (await answerOf<{ subscriptionFlows: Flow[] }>(lookup, FLOWS, {}))
    .subscriptionFlows;

const flowReach = (flow: Flow | undefined): Reach =>
  flow ?
    {
      count: flow.numberOfSubscriptions,
      what: `this changes the mails and letters of ${flowName(flow)}, which ${flow.numberOfSubscriptions} subscriptions get`,
    }
  : nobody;

const byFlowId = async ({ args }: MutationCall, lookup: Lookup) =>
  flowReach(
    (await flows(lookup)).find(
      ({ id }) => id === (args['id'] ?? args['subscriptionFlowId'])
    )
  );

const byIntervalId = async ({ args }: MutationCall, lookup: Lookup) =>
  flowReach(
    (await flows(lookup)).find(({ intervals }) =>
      intervals.some(({ id }) => id === args['id'])
    )
  );

const deleteTag = async ({ args }: MutationCall, lookup: Lookup) => {
  const id = String(args['id']);
  const { data, errors } = await lookup(TAG, { id });
  const tag = (
    data as { tag?: { tag?: string | null; type: string } | null } | undefined
  )?.tag;

  if (errors.length || !tag || !(tag.type in TAGGED)) {
    return nobody;
  }

  const type = tag.type as keyof typeof TAGGED;
  const answer = await answerOf<Record<string, { totalCount: number }>>(
    lookup,
    TAGGED[type],
    { tags: [id] }
  );
  const count = Object.values(answer)[0]?.totalCount ?? 0;

  return {
    count,
    what: `deleting the tag «${tag.tag}» takes it off ${plural(count, TAGGED_WORDS[type])}`,
  };
};

const templateUse = async ({ args }: MutationCall, lookup: Lookup) => {
  const id = args['id'] ?? args['templateId'];
  const { subscriptionFlows, systemMails } = await answerOf<{
    subscriptionFlows: Flow[];
    systemMails: { event: string; mailTemplate?: { id: string } | null }[];
  }>(lookup, TEMPLATE_USE, {});
  const uses = [
    ...subscriptionFlows.flatMap(flow =>
      flow.intervals
        .filter(({ mailTemplate }) => mailTemplate?.id === id)
        .map(
          ({ event }) =>
            `${event} of ${flowName(flow)} (${flow.numberOfSubscriptions} subscriptions)`
        )
    ),
    ...systemMails
      .filter(({ mailTemplate }) => mailTemplate?.id === id)
      .map(({ event }) => `the system mail ${event}`),
  ];

  return {
    count: uses.length,
    what: `the template is used by ${plural(uses.length, ['automatic mail', 'automatic mails'])}: ${uses.join(', ')}`,
  };
};

const audienceSwitch = async (call: MutationCall, lookup: Lookup) => {
  const variables = externalArgs(call);
  const { deliveryModeAudiencePreview: preview } = await answerOf<{
    deliveryModeAudiencePreview: {
      userCount: number;
      userChoiceCount: number;
      withoutAddressCount: number;
    };
  }>(lookup, SWITCH, variables);
  const count = Math.max(
    0,
    preview.userCount - preview.userChoiceCount - preview.withoutAddressCount
  );
  const left = [
    preview.userChoiceCount &&
      `${preview.userChoiceCount} who chose their channel themselves`,
    preview.withoutAddressCount &&
      `${preview.withoutAddressCount} without a postal address`,
  ].filter(Boolean);

  return {
    count,
    what: `this switches ${count} people to ${variables['channel'] === 'letter' ? 'letters' : 'mails'}${left.length ? `; ${left.join(' and ')} are left as they are` : ''}`,
  };
};

const allSuggestions = async (call: MutationCall, lookup: Lookup) => {
  const { deliverySuggestions } = await answerOf<{
    deliverySuggestions: { totalCount: number };
  }>(lookup, SUGGESTIONS, externalArgs(call));
  const count = deliverySuggestions.totalCount;

  return {
    count,
    what: `this applies ${plural(count, ['delivery suggestion', 'delivery suggestions'])}, each switching one person`,
  };
};

const COUNTERS: Record<
  string,
  (call: MutationCall, lookup: Lookup) => Promise<Reach>
> = {
  deleteTag,
  createSubscriptionInterval: byFlowId,
  updateSubscriptionInterval: byIntervalId,
  deleteSubscriptionInterval: byIntervalId,
  updateSubscriptionFlow: byFlowId,
  setSubscriptionFlowActive: byFlowId,
  deleteSubscriptionFlow: byFlowId,
  updateMailTemplate: templateUse,
  deleteMailTemplate: templateUse,
  deleteMailTemplateVariant: templateUse,
  setDeliveryModeForAudience: audienceSwitch,
  confirmAllDeliverySuggestions: allSuggestions,
};

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

export async function refuseWideChange({
  schema,
  source,
  variables,
  confirm,
  lookup,
}: {
  schema: GraphQLSchema;
  source: string;
  variables: Record<string, unknown>;
  confirm?: number;
  lookup: Lookup;
}): Promise<string | undefined> {
  const calls = mutationCalls(schema, source, variables, Object.keys(COUNTERS));

  if (!calls.length) {
    return undefined;
  }

  const reaches: Reach[] = [];

  try {
    for (const call of calls) {
      reaches.push(await COUNTERS[call.name](call, lookup));
    }
  } catch (error) {
    if (error instanceof Uncounted) {
      return `Nothing was changed: what this reaches could not be counted. ${error.message}`;
    }

    throw error;
  }

  const reached = reaches.filter(({ count }) => count > 0);
  const total = reached.reduce((sum, { count }) => sum + count, 0);

  if (!total || confirm === total) {
    return undefined;
  }

  const what = reached.map(({ what }) => what).join('; ');

  return [
    confirm === undefined ?
      `Nothing was changed. ${sentence(what)}.`
    : `Nothing was changed: confirm is ${confirm}, but ${what}.`,
    `Tell the person this number and wait for their yes, then call this tool again with the same query and confirm: ${total} (beside query, not in the GraphQL).`,
  ].join(' ');
}
