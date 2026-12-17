import {
  astFromValue,
  DocumentNode,
  FieldNode,
  FragmentDefinitionNode,
  getArgumentValues,
  getVariableValues,
  GraphQLInputType,
  GraphQLSchema,
  Kind,
  OperationDefinitionNode,
  OperationTypeNode,
  parse,
  SelectionSetNode,
  valueFromASTUntyped,
  visit,
} from 'graphql';
import { withPlainIds, withPlainIdsInDocument } from '../graphql/plain-ids';

const PREVIEW = `query Recipients($audience: MailAudienceInput!, $channel: MailChannel) {
  mailSendRecipientPreview(audience: $audience, channel: $channel) { count userCount withoutAddressCount }
}`;

const JOB = `query Job($id: String!) {
  mailSendJob(id: $id) { channel totalCount sentCount failedCount sendingCount }
}`;

export const COUNTING = [PREVIEW, JOB];

export type Lookup = (
  source: string,
  variables: Record<string, unknown>
) => Promise<{ data?: unknown; errors: { message: string }[] }>;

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

class Uncounted extends Error {}

const withStringIds = (document: DocumentNode, schema: GraphQLSchema) =>
  schema.getType('ID') ? document : (
    visit(document, {
      NamedType: type =>
        type.name.value === 'ID' ?
          { ...type, name: { ...type.name, value: 'String' } }
        : undefined,
    })
  );

const external = (value: unknown, type: GraphQLInputType) => {
  const ast = astFromValue(value, type);

  return ast ? valueFromASTUntyped(ast) : undefined;
};

const fieldsOf = (
  set: SelectionSetNode,
  fragments: Map<string, FragmentDefinitionNode>,
  seen = new Set<string>()
): FieldNode[] =>
  set.selections.flatMap(selection => {
    if (selection.kind === Kind.FIELD) {
      return [selection];
    }

    if (selection.kind === Kind.INLINE_FRAGMENT) {
      return fieldsOf(selection.selectionSet, fragments, seen);
    }

    const fragment = fragments.get(selection.name.value);

    if (!fragment || seen.has(fragment.name.value)) {
      return [];
    }

    seen.add(fragment.name.value);

    return fieldsOf(fragment.selectionSet, fragments, seen);
  });

const sendsIn = (document: DocumentNode) => {
  const fragments = new Map(
    document.definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map(fragment => [fragment.name.value, fragment])
  );

  return document.definitions
    .filter(
      (definition): definition is OperationDefinitionNode =>
        definition.kind === Kind.OPERATION_DEFINITION &&
        definition.operation === OperationTypeNode.MUTATION
    )
    .flatMap(operation =>
      fieldsOf(operation.selectionSet, fragments).map(field => ({
        operation,
        field,
      }))
    )
    .filter(({ field }) =>
      [
        'createMailSendJob',
        'resumeMailSendJob',
        'sendMailTemplateToUser',
      ].includes(field.name.value)
    );
};

const answerOf = async <Data>(
  lookup: Lookup,
  source: string,
  variables: Record<string, unknown>
) => {
  const { data, errors } = await lookup(source, variables);

  if (errors.length || !data) {
    throw new Uncounted(errors[0]?.message ?? 'No answer.');
  }

  return data as Data;
};

const count = async (
  name: string,
  args: Record<string, unknown>,
  input: GraphQLInputType | undefined,
  lookup: Lookup
): Promise<Send> => {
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
  let document: DocumentNode;

  try {
    document = withStringIds(parse(withPlainIdsInDocument(source)), schema);
  } catch {
    return undefined;
  }

  const found = sendsIn(document);
  const mutations = schema.getMutationType()?.getFields() ?? {};
  const resolved = found.flatMap(({ operation, field }) => {
    const definition = mutations[field.name.value];
    const coerced = getVariableValues(
      schema,
      operation.variableDefinitions ?? [],
      withPlainIds(variables)
    );

    if (!definition || !coerced.coerced) {
      return [];
    }

    try {
      return [
        {
          name: field.name.value,
          args: getArgumentValues(definition, field, coerced.coerced),
          input: definition.args.find(({ name }) => name === 'input')?.type,
        },
      ];
    } catch {
      return [];
    }
  });

  const many =
    resolved.length > 1 ||
    resolved.some(({ name }) => name !== 'sendMailTemplateToUser');

  if (resolved.length < found.length || !many) {
    return undefined;
  }

  const sends: Send[] = [];

  for (const { name, args, input } of resolved) {
    sends.push(await count(name, args, input, lookup));
  }

  return {
    sends,
    toAudience: resolved.some(({ name }) => name === 'createMailSendJob'),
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
