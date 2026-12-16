import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildSchema,
  getNamedType,
  GraphQLNamedType,
  GraphQLSchema,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isUnionType,
  parse,
  validate,
} from 'graphql';
import { DENIED_FIELDS, DENIED_TYPES } from './denylist';
import { filterSchema } from './schema-filter';

const fullSchema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const readOnly = filterSchema(fullSchema, { writeEnabled: false });
const writable = filterSchema(fullSchema, { writeEnabled: true });

const errorsOf = (schema: GraphQLSchema, source: string) =>
  validate(schema, parse(source)).map(error => error.message);

// Fields whose names look like a credential but are not one. Each needs a reason.
const NOT_SECRETS: Record<string, string> = {
  'Query.apiTokens': 'key metadata, the secret is never returned',
  'ApiToken.creatorState': 'whether the key still works',
  'ExternalApp.apiToken': 'key metadata, never the secret',
  'ExternalApp.apiTokenId': 'an id',
  'Invoice.manuallySetAsPaidByApiTokenId': 'an id',
  'DeliveryChannelUserModel.changedByApiToken': 'key name and id',
  'DeliveryModeBulkChangeModel.changedByApiToken': 'key name and id',
  'UserDeliveryPreferenceModel.changedByApiToken': 'key name and id',
  'PrintIssue.closedByApiToken': 'key name and id',
  'PrintIssueDelivery.createdByApiToken': 'key name and id',
  'PrintIssueDelivery.deliveredByApiToken': 'key name and id',
  'PrintIssueRun.computedByApiToken': 'key name and id',
  'AuditLog.tokenName': 'the name of the key that acted',
  'MediumAuditLog.tokenName': 'the name of the key that acted',
  'SensitiveDataUser.totpEnabled': 'a flag',
  'SensitiveDataUser.totpExempt': 'a flag',
  'Query.tokens': 'peering token names and ids, the secret is never returned',
  'Query.checkLoginOtp': 'a flag, always true',
  'Query.userLoginCode': 'when the code was issued and expires, never the code',
  'Mutation.revokeUserLoginCode': 'a flag',
  'DiscountCode.code': 'a public campaign code, editors hand it out',
};

const NOT_SECRET_TEXT: Record<string, string> = {
  'Query.eventProviders': 'provider names',
  'Query.features': 'feature names',
  'Query.importedEventsIds': 'ids',
  'Query.mailTemplateMissingPlaceholders': 'placeholder names',
  'Query.newsletterCampaignPreview': 'the rendered newsletter',
  'Query.subscriptionsAsCsv': 'subscriptions, behind their own permission',
  'Query.userPollVote': 'the answer the user voted for',
  'Mutation.applyMediumFeatures': 'feature names',
  'Mutation.deleteArticle': 'an id',
  'Mutation.deleteAudio': 'an id',
  'Mutation.deleteDocument': 'an id',
  'Mutation.deleteImage': 'an id',
  'Mutation.deletePage': 'an id',
  'Mutation.deletePeer': 'an id',
  'Mutation.deleteVideo': 'an id',
  'Mutation.importEvent': 'an id',
};

// Arguments and input fields whose names look like a credential but set none.
// Each needs a reason.
const NOT_SECRET_INPUT: Record<string, string> = {
  'Mutation.createDiscountCode(code:)':
    'a public campaign code, editors hand it out',
  'Mutation.updateDiscountCode(code:)':
    'a public campaign code, editors hand it out',
  'Mutation.redeemGiftCode(code:)': 'spends a code the user holds, sets none',
  'Mutation.updateExternalApp(apiTokenId:)': 'an id',
  'CreateExternalAppInput.apiTokenId': 'an id',
};

const SECRET_NAME =
  /(secret|password|passwd|token|api_?key|private_?key|room_?key|webhook_?url|credential|otp|jwt|ticket|^purl|login_?code|^code$)/i;

const reachableTypes = (schema: GraphQLSchema) => {
  const seen = new Map<string, GraphQLNamedType>();
  const visit = (type: GraphQLNamedType) => {
    if (seen.has(type.name)) {
      return;
    }

    seen.set(type.name, type);

    if (isObjectType(type) || isInterfaceType(type)) {
      Object.values(type.getFields()).forEach(field =>
        visit(getNamedType(field.type))
      );
    }

    if (isInterfaceType(type)) {
      schema.getPossibleTypes(type).forEach(visit);
    }

    if (isUnionType(type)) {
      type.getTypes().forEach(visit);
    }
  };

  [schema.getQueryType(), schema.getMutationType()]
    .filter(<T>(type: T | null | undefined): type is T => !!type)
    .forEach(visit);

  return [...seen.values()];
};

describe('the denylist', () => {
  it.each([...DENIED_TYPES])('names a type that exists: %s', name => {
    expect(fullSchema.getType(name)).toBeDefined();
  });

  it.each([...DENIED_FIELDS])('names a field that exists: %s', coordinate => {
    const [type, field] = coordinate.split('.');
    const parent = fullSchema.getType(type);

    expect(
      isObjectType(parent) || isInterfaceType(parent) ?
        parent.getFields()[field]
      : undefined
    ).toBeDefined();
  });

  it('leaves no output field that looks like a credential', () => {
    const suspicious = reachableTypes(writable).flatMap(type =>
      isObjectType(type) || isInterfaceType(type) ?
        Object.keys(type.getFields())
          .filter(field => SECRET_NAME.test(field))
          .map(field => `${type.name}.${field}`)
          .filter(coordinate => !(coordinate in NOT_SECRETS))
      : []
    );

    expect(suspicious).toEqual([]);
  });

  it('leaves no argument or input field that looks like a credential', () => {
    const inputs = new Map<string, GraphQLNamedType>();
    const collect = (type: GraphQLNamedType) => {
      if (isInputObjectType(type) && !inputs.has(type.name)) {
        inputs.set(type.name, type);
        Object.values(type.getFields()).forEach(field =>
          collect(getNamedType(field.type))
        );
      }
    };

    const args = reachableTypes(writable).flatMap(type =>
      isObjectType(type) || isInterfaceType(type) ?
        Object.values(type.getFields()).flatMap(field =>
          field.args.map(arg => {
            collect(getNamedType(arg.type));

            return {
              name: arg.name,
              coordinate: `${type.name}.${field.name}(${arg.name}:)`,
            };
          })
        )
      : []
    );
    const fields = [...inputs.values()].flatMap(type =>
      isInputObjectType(type) ?
        Object.keys(type.getFields()).map(name => ({
          name,
          coordinate: `${type.name}.${name}`,
        }))
      : []
    );

    expect(
      [...args, ...fields]
        .filter(
          ({ name, coordinate }) =>
            SECRET_NAME.test(name) && !(coordinate in NOT_SECRET_INPUT)
        )
        .map(({ coordinate }) => coordinate)
    ).toEqual([]);
  });

  it('leaves no operation that answers with unexplained text', () => {
    const unexplained = [writable.getQueryType(), writable.getMutationType()]
      .flatMap(type =>
        Object.values(type?.getFields() ?? {})
          .filter(field => getNamedType(field.type).name === 'String')
          .map(field => `${type?.name}.${field.name}`)
      )
      .filter(coordinate => !(coordinate in NOT_SECRET_TEXT));

    expect(unexplained).toEqual([]);
  });
});

describe('filterSchema', () => {
  it('keeps what an editor reads', () => {
    expect(
      errorsOf(
        readOnly,
        '{ articles(take: 5) { nodes { id latest { title } } } }'
      )
    ).toEqual([]);
    expect(errorsOf(readOnly, '{ peers { id name hostURL } }')).toEqual([]);
  });

  it.each([
    ['a credential field', '{ peers { token } }', 'Cannot query field "token"'],
    [
      'a payment secret',
      '{ invoice(id: "1") { id } paywall(id: "1") { bypasses { token } } }',
      'Cannot query field "token"',
    ],
    [
      'provider settings',
      '{ paymentProviderSettings { id } }',
      'Cannot query field "paymentProviderSettings"',
    ],
    [
      'a query that takes a credential',
      '{ remotePeerProfile(hostURL: "x", token: "y") { name } }',
      'Cannot query field "remotePeerProfile"',
    ],
    [
      'a gift code',
      '{ giftCode(id: "1") { code } }',
      'Cannot query field "code"',
    ],
    [
      'the key that encrypts a collaboration room',
      '{ collabRoomKey(room: "article:1") }',
      'Cannot query field "collabRoomKey"',
    ],
  ])('removes %s', (_, source, message) => {
    expect(errorsOf(readOnly, source).join('\n')).toContain(message);
  });

  it('has no mutations while writing is off, and never subscriptions', () => {
    expect(readOnly.getMutationType()).toBeUndefined();
    expect(readOnly.getSubscriptionType()).toBeUndefined();
    expect(writable.getSubscriptionType()).toBeUndefined();
    // graphql-js 16 does not refuse a mutation against a schema without one:
    // the operation guard checks the operation type itself.
  });

  it('keeps ordinary mutations once writing is on', () => {
    expect(
      errorsOf(writable, 'mutation { deleteTag(id: "1") { id } }')
    ).toEqual([]);
  });

  it.each([
    'mutation { createSession(email: "a", password: "b") { token } }',
    'mutation { createApiToken(name: "x", scopes: [], expiresAt: "2030-01-01") { token } }',
    'mutation { generateTotpSetup { secret } }',
    'mutation { updatePeer(id: "1", token: "x") { id } }',
    'mutation { impersonateUser(userId: "1", reason: "x") { token } }',
    'mutation { reissueUserLoginCode(userId: "1") { code purl } }',
    'mutation { reissueUserLoginCode(userId: "1") { status { id } } }',
    'mutation { createCollabTicket(room: "article:1") }',
    'mutation { sendWebsiteLogin(email: "a@example.com") }',
  ])('removes sign-in and key mutations even with writing on: %s', source => {
    expect(errorsOf(writable, source)).not.toEqual([]);
  });

  // what the caller sets here still works after the MCP client is revoked
  it.each([
    [
      "a new account with a password of the caller's choosing",
      'mutation { createUser(active: true, email: "a@example.com", name: "A", password: "known", totpExempt: true, properties: [], roleIDs: []) { id } }',
      'createUser',
    ],
    [
      'an account moved to another address or let off 2FA',
      'mutation { updateUser(id: "1", email: "a@example.com", totpExempt: true) { id } }',
      'updateUser',
    ],
    [
      'the own account moved to another address',
      'mutation { requestEmailChange(newEmail: "a@example.com") }',
      'requestEmailChange',
    ],
    [
      'a new paywall with bypass tokens',
      'mutation { createPaywall(active: true, anyMemberPlan: true, bypassTokens: ["known"], fadeout: true, hideContentAfter: 1, memberPlanIds: []) { id } }',
      'createPaywall',
    ],
    [
      'bypass tokens for a paywall',
      'mutation { updatePaywall(id: "1", bypassTokens: ["known"]) { id } }',
      'updatePaywall',
    ],
  ])('removes mutations that set a credential: %s', (_, source, field) => {
    expect(errorsOf(fullSchema, source)).toEqual([]);
    expect(errorsOf(writable, source).join('\n')).toContain(
      `Cannot query field "${field}"`
    );
  });

  it('drops denied types entirely, so a fragment cannot name them', () => {
    expect(writable.getType('TotpSetup')).toBeUndefined();
    expect(writable.getType('SettingPaymentProvider')).toBeUndefined();
    expect(writable.getType('UserLoginCodeIssue')).toBeUndefined();
  });
});
