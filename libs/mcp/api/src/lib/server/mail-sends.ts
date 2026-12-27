import { GraphQLSchema } from 'graphql';
import {
  answerOf,
  external,
  Lookup,
  MutationCall,
  mutationCalls,
  Uncounted,
} from './mutation-arguments';

export type { Lookup } from './mutation-arguments';

const PREVIEW = `query Recipients($audience: MailAudienceInput!, $channel: MailChannel) {
  mailSendRecipientPreview(audience: $audience, channel: $channel) { count userCount withoutAddressCount }
}`;

const JOB = `query Job($id: String!) {
  mailSendJob(id: $id) { channel totalCount sentCount failedCount sendingCount }
}`;

export const COUNTING = [PREVIEW, JOB];

type Send = {
  messages: number;
  people?: number;
  letters: boolean;
  withoutAddress: number;
};

type Preview = {
  mailSendRecipientPreview?: {
    count: number;
    userCount: number;
    withoutAddressCount: number;
  };
};

type Job = {
  mailSendJob?: {
    channel: string;
    totalCount: number;
    sentCount: number;
    failedCount: number;
    sendingCount: number;
  } | null;
};

const count = async (
  { name, args, definition }: MutationCall,
  lookup: Lookup
): Promise<Send> => {
  const input = definition.args.find(arg => arg.name === 'input')?.type;

  if (name === 'sendMailTemplateToUser') {
    return {
      messages: 1,
      people: 1,
      letters: args['channel'] === 'letter',
      withoutAddress: 0,
    };
  }

  if (name === 'resumeMailSendJob') {
    const { mailSendJob: job } = await answerOf<Job>(lookup, JOB, {
      id: args['id'],
    });
    const left = (job?.totalCount ?? 0) - (job?.sentCount ?? 0);

    return {
      messages:
        args['retryUnfinished'] ? left : (
          left - (job?.failedCount ?? 0) - (job?.sendingCount ?? 0)
        ),
      letters: job?.channel === 'letter',
      withoutAddress: 0,
    };
  }

  const { audience, channel } = (
    input ?
      external(args['input'], input)
    : {}) as Record<string, unknown>;
  const { mailSendRecipientPreview: preview } = await answerOf<Preview>(
    lookup,
    PREVIEW,
    { audience, channel }
  );
  const letters = channel === 'letter';
  const withoutAddress = letters ? (preview?.withoutAddressCount ?? 0) : 0;
  const messages = (preview?.count ?? 0) - withoutAddress;

  return {
    messages,
    people: letters ? messages : (preview?.userCount ?? 0),
    letters,
    withoutAddress,
  };
};

const sendsOf = async (
  schema: GraphQLSchema,
  source: string,
  variables: Record<string, unknown>,
  lookup: Lookup
) => {
  const calls = mutationCalls(schema, source, variables, [
    'createMailSendJob',
    'resumeMailSendJob',
    'sendMailTemplateToUser',
  ]);
  const many =
    calls.length > 1 ||
    calls.some(({ name }) => name !== 'sendMailTemplateToUser');

  if (!many) {
    return undefined;
  }

  const sends: Send[] = [];

  for (const call of calls) {
    sends.push(await count(call, lookup));
  }

  return {
    sends,
    toAudience: calls.some(({ name }) => name === 'createMailSendJob'),
  };
};

const sum = (sends: Send[], of: (send: Send) => number | undefined) =>
  sends.reduce((total, send) => total + (of(send) ?? 0), 0);

export async function refuseMailSend({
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
  let found: Awaited<ReturnType<typeof sendsOf>>;

  try {
    found = await sendsOf(schema, source, variables, lookup);
  } catch (error) {
    if (error instanceof Uncounted) {
      return `Nothing was sent: the recipients could not be counted. ${error.message}`;
    }

    throw error;
  }

  if (!found) {
    return undefined;
  }

  const { sends, toAudience } = found;
  const messages = sum(sends, send => send.messages);

  if (confirm === messages) {
    return undefined;
  }

  const kind =
    sends.every(send => send.letters) ? 'letters'
    : sends.some(send => send.letters) ? 'mails and letters'
    : 'mails';
  const people =
    sends.every(send => send.people !== undefined) ?
      ` to ${sum(sends, send => send.people)} people`
    : '';
  const withoutAddress = sum(sends, send => send.withoutAddress);

  return [
    confirm === undefined ?
      `Nothing was sent. This sends ${messages} ${kind}${people}.`
    : `Nothing was sent: confirm is ${confirm}, but this sends ${messages} ${kind}${people}.`,
    withoutAddress ?
      `${withoutAddress} people without a postal address get none.`
    : '',
    `Tell the person this number and wait for their yes, then call this tool again with the same query and confirm: ${messages} (beside query, not in the GraphQL).`,
    toAudience ?
      'This mails We.Publish accounts, not the subscribers of a newsletter: a newsletter goes out from Mailchimp, after publishNewsletterCampaign saved it there as a draft.'
    : '',
  ]
    .filter(Boolean)
    .join(' ');
}
