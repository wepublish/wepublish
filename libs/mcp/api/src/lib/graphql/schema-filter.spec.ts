import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildSchema,
  getNamedType,
  GraphQLNamedType,
  GraphQLObjectType,
  GraphQLSchema,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  parse,
  validate,
} from 'graphql';
import { reachableTypes } from '../testing/reachable-types';
import {
  DENIED_FIELDS,
  DENIED_TYPES,
  PERSONAL_FIELDS,
  PERSONAL_TYPES,
  RISKY_FIELDS,
} from './denylist';
import { GraphqlExecutor } from './graphql-executor';
import { filterSchema } from './schema-filter';

const fullSchema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const readOnly = filterSchema(fullSchema, {
  writeEnabled: false,
  personalData: true,
});
const writable = filterSchema(fullSchema, {
  writeEnabled: true,
  personalData: true,
});
const dangerous = filterSchema(fullSchema, {
  writeEnabled: true,
  dangerous: true,
  personalData: true,
});

const privateLevels = {
  reading: filterSchema(fullSchema, { writeEnabled: false }),
  writing: filterSchema(fullSchema, { writeEnabled: true }),
  'dangerous writing': filterSchema(fullSchema, {
    writeEnabled: true,
    dangerous: true,
  }),
};

const errorsOf = (schema: GraphQLSchema, source: string) =>
  validate(schema, parse(source)).map(error => error.message);

// Fields whose names look like a credential but are not one. Each needs a reason.
const NOT_SECRETS: Record<string, string> = {
  'Query.loginCodeEnabled': 'a yes or no the login page asks, no code',
  'Query.apiTokens': 'key metadata, the secret is never returned',
  'ExternalApp.apiToken': 'key metadata, never the secret',
  'ExternalApp.apiTokenId': 'an id',
  'Invoice.manuallySetAsPaidByApiTokenId': 'an id',
  'DeliveryChannelUserModel.changedByApiToken': 'key name and id',
  'DeliveryModeBulkChangeModel.changedByApiToken': 'key name and id',
  'EditorialAgentRule.createdByApiToken': 'key name and id',
  'EditorialAgentRule.modifiedByApiToken': 'key name and id',
  'EditorialHouseRuleEstimate.inputTokens': 'how much text a model reads',
  'UserDeliveryPreferenceModel.changedByApiToken': 'key name and id',
  'PrintIssue.closedByApiToken': 'key name and id',
  'PrintIssueDelivery.createdByApiToken': 'key name and id',
  'PrintIssueDelivery.deliveredByApiToken': 'key name and id',
  'PrintIssueRun.computedByApiToken': 'key name and id',
  'AuditLog.tokenName': 'the name of the key that acted',
  'SensitiveDataUser.totpEnabled': 'a flag',
  'SensitiveDataUser.totpExempt': 'a flag',
  'Query.tokens': 'peering token names and ids, the secret is never returned',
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
  'Mutation.deleteArticle': 'an id',
  'Mutation.deleteAudio': 'an id',
  'Mutation.deleteDocument': 'an id',
  'Mutation.deleteImage': 'an id',
  'Mutation.deletePage': 'an id',
  'Mutation.deletePeer': 'an id',
  'Mutation.deleteVideo': 'an id',
  'Mutation.draftEditorialAgentRule': 'the wording of a rule to save',
  'Mutation.importEvent': 'an id',
};

const SECRET_NAME =
  /(secret|password|passwd|token|api_?key|private_?key|room_?key|webhook_?url|credential|otp|jwt|ticket|^purl|login_?code|^code$)/i;

const NOT_PERSONAL: Record<string, string> = {
  'ActionMail.mailTemplateName': 'the name of a template',
  'EditorialAgentChange.note': 'why the AI could not word the change',
  'EditorialHouseRuleRun.error': 'what the AI provider answered',
  'EditorialSubAgentRun.error': 'what the AI provider answered',
  'MailSendRecipientModel.memberPlanName': 'the name of a plan',
  'NewsletterCampaign.mailchimpEditUrl': 'a link to the campaign',
  'NewsletterMergeFields.error': 'why Mailchimp did not list its fields',
  'OneChannelStatus.lastError': 'why We.Publish One was out of reach',
  'Query.mailTemplateMissingPlaceholders': 'placeholder names',
  'TrackingPixel.error': 'what ProLitteris answered',
  'UmamiAnalytics.excludedSearchParams': 'names of URL parameters',
  'UserLoginCodeStatus.issuedBy': 'where it was issued, or an id',
};

const NOT_A_SEARCH_FOR_PEOPLE: Record<string, string> = {
  'Query.setting(name:)': 'a setting',
  'Query.userConsents(name:)': 'a consent',
  'ArticleTemplateFilter.name': 'a template',
  'AuthorFilter.name': 'authors are public',
  'BlockTemplateFilter.name': 'a template',
  'ConsentFilter.name': 'a consent',
  'EventFilter.name': 'an event',
  'ExternalAppFilter.name': 'an app',
  'GiftCodeOfferFilter.name': 'an offer',
  'GoodieFilter.name': 'a goodie',
  'ImageFilter.text': 'images; portraits are left out in privacy mode',
  'ImportedEventFilter.name': 'an event',
  'MemberPlanFilter.name': 'a plan',
  'PageTemplateFilter.name': 'a template',
  'SettingFilter.name': 'a setting',
  'UserRoleFilter.name': 'a role',
  'CreateSavedAudienceFilterInput.name': 'what to call the filter',
  'UpdateSavedAudienceFilterInput.name': 'what to call the filter',
};

const HARMLESS_SORTS: Record<string, string> = {
  'ApiTokenSort.Name': 'what the key is called',
  'ApiTokenSort.ScopeCount': 'a number',
  'ApiTokenSort.Status': 'a state',
  'ArticleTemplateSort.Name': 'a template',
  'AuthorSort.Name': 'authors are public',
  'BlockTemplateSort.Name': 'a template',
  'CommentSort.Rating': 'a number',
  'DiscountCodesort.Discount': 'a number',
  'GiftCodeOfferSort.Name': 'an offer',
  'GoodieSort.Name': 'a goodie',
  'PageTemplateSort.Name': 'a template',
  'TagSort.Tag': 'a tag',
  'TeaserListBlockSort.HotAndTrending': 'page views',
  'UserSort.EmailQuality': 'a state',
  'UserSort.EmailQualitySince': 'a date',
  'UserSort.PrintIssuesOwed': 'a number',
  'UserSort.SubscriptionCount': 'a number',
};

const IS_AN_ID = /(^i|I)[dD]s?$/;

const REVIEWED_TEXT: Record<string, string> = {
  ActionMail: 'event mailTemplateName',
  ApiToken: 'name prefix scopes',
  ArticleRevision:
    'canonicalUrl lead preTitle seoDescription seoTitle socialMediaDescription socialMediaTitle title',
  AuditLog: 'entity mutation tokenName',
  ChangelogEntry: 'description lead name title',
  Comment: 'lead text title url',
  Crowdfunding: 'name',
  DeliveryModeBulkChangeModel: 'audience',
  DeliverySuggestionModel: 'reason',
  EditorialAgentRule:
    'examples sourceMessage sourceQuote sourceSubAgentName text',
  EmailEvidenceModel: 'providerName',
  InvoiceItem: 'name',
  MailSendJobRecipientModel: 'memberPlanName',
  MailSendRecipientModel: 'memberPlanName',
  MailchimpSyncProgressType: 'status',
  PageRevision:
    'description seoDescription seoTitle socialMediaDescription socialMediaTitle title',
  PeriodicJobStep: 'key',
  PrintIssue: 'issueDate label title',
  PrintIssueDelivery: 'filename',
  PrintIssueRun: 'filename',
  PrintIssueSummary: 'date issue warnings',
  PublicSubscription: 'externalReward url',
  SensitiveDataUser: 'permissions',
  SeoChecklist: 'atomFeedUrl jsonFeedUrl rssFeedUrl sitemapUrl websiteUrl',
};

const REFERS_TO_A_PERSON =
  /(user|buyer|recipient|subscriber|subscription|member)s?(i?d)?$/i;

const typesWithPersonalData = new Set([
  ...PERSONAL_TYPES,
  ...[...PERSONAL_FIELDS].map(coordinate => coordinate.split('.')[0]),
]);

const isAboutPeople = (type: GraphQLObjectType) =>
  typesWithPersonalData.has(type.name) ||
  Object.values(type.getFields()).some(
    field =>
      typesWithPersonalData.has(getNamedType(field.type).name) ||
      REFERS_TO_A_PERSON.test(field.name)
  );

const PERSONAL_NAME =
  /(mail|first_?name|last_?name|user_?name|address|street|city|zip|phone|birth|^note$|bemerk|flair|fingerprint|guest|person|recipient|customer|csv|confirmedBy|issuedBy|completedBy|impersonatedBy|search|error)/i;

const PERSONAL_FILTER = /(mail|name|^text$|search|address|fingerprint|phone)/i;

const TEXT = new Set(['String', 'JSON', 'JSONObject', 'RichText', 'DateTime']);

const HARMLESS_HTML: Record<string, string> = {
  'HTMLBlockInput.html': 'only reachable through BlockContentInput.html',
};

const coordinatesOf = (
  schema: GraphQLSchema,
  matching: (type: GraphQLNamedType) => boolean = () => true
) =>
  Object.values(schema.getTypeMap())
    .filter(({ name }) => !name.startsWith('__'))
    .flatMap(type =>
      isObjectType(type) || isInterfaceType(type) ?
        Object.values(type.getFields()).flatMap(field => [
          ...(matching(getNamedType(field.type)) ?
            [`${type.name}.${field.name}`]
          : []),
          ...field.args
            .filter(arg => matching(getNamedType(arg.type)))
            .map(arg => `${type.name}.${field.name}(${arg.name}:)`),
        ])
      : isInputObjectType(type) ?
        Object.values(type.getFields())
          .filter(field => matching(getNamedType(field.type)))
          .map(field => `${type.name}.${field.name}`)
      : isEnumType(type) ?
        type
          .getValues()
          .filter(() => matching(type))
          .map(value => `${type.name}.${value.name}`)
      : []
    );

const reachableInputs = (schema: GraphQLSchema) =>
  reachableTypes(schema).filter(isInputObjectType);

describe('the denylist', () => {
  it.each([...DENIED_TYPES, ...PERSONAL_TYPES])(
    'names a type that exists: %s',
    name => {
      expect(fullSchema.getType(name)).toBeDefined();
    }
  );

  it.each([...DENIED_FIELDS, ...RISKY_FIELDS, ...PERSONAL_FIELDS])(
    'names something that exists: %s',
    coordinate => {
      expect(coordinatesOf(fullSchema)).toContain(coordinate);
    }
  );

  it('leaves no argument or input that takes a file, which no tool call can carry', () => {
    expect(coordinatesOf(dangerous, ({ name }) => name === 'Upload')).toEqual(
      []
    );
  });

  it.each([
    ['writing', writable, []],
    [
      'dangerous writing',
      dangerous,
      [
        'BlockContentInput.html',
        'CreateBannerInput.html',
        'LetterLayoutInput.footerHtml',
        'LetterLayoutInput.headerHtml',
        'MailTemplateVariantInput.htmlContent',
        'UpdateBannerInput.html',
      ],
    ],
  ])('takes HTML only where it is known to: %s', (_, schema, known) => {
    const html = reachableInputs(schema).flatMap(type =>
      Object.keys(type.getFields())
        .filter(field => /html/i.test(field))
        .map(field => `${type.name}.${field}`)
    );

    expect(html.sort()).toEqual(expect.arrayContaining(known));
    expect(
      html.filter(
        coordinate =>
          !known.includes(coordinate) && !(coordinate in HARMLESS_HTML)
      )
    ).toEqual([]);
  });

  it.each([
    ['writing', writable],
    ['dangerous writing', dangerous],
  ])(
    'leaves no output field that looks like a credential to %s',
    (_, schema) => {
      const suspicious = reachableTypes(schema).flatMap(type =>
        isObjectType(type) || isInterfaceType(type) ?
          Object.keys(type.getFields())
            .filter(field => SECRET_NAME.test(field))
            .map(field => `${type.name}.${field}`)
            .filter(coordinate => !(coordinate in NOT_SECRETS))
        : []
      );

      expect(suspicious).toEqual([]);
    }
  );

  it.each([
    ['writing', writable],
    ['dangerous writing', dangerous],
  ])(
    'leaves no operation that answers with unexplained text to %s',
    (_, schema) => {
      const unexplained = [schema.getQueryType(), schema.getMutationType()]
        .flatMap(type =>
          Object.values(type?.getFields() ?? {})
            .filter(field => getNamedType(field.type).name === 'String')
            .map(field => `${type?.name}.${field.name}`)
        )
        .filter(coordinate => !(coordinate in NOT_SECRET_TEXT));

      expect(unexplained).toEqual([]);
    }
  );
});

const HOW_TO_SORT_A_MUTATION = `
\`write\` is for content. What costs someone money or gives paid content away,
changes accounts, consents, deliveries or settings, reaches many people or
brings code onto the website belongs into RISKY_FIELDS, and what hands out
access into DENIED_FIELDS. Add a new mutation to WRITE_MUTATIONS only if it is
none of that.
`;

const WRITE_MUTATIONS = [
  'approveComment',
  'archiveNewsletterCampaign',
  'createArticle',
  'createArticleTemplate',
  'createAuthor',
  'createBlockStyle',
  'createBlockTemplate',
  'createComment',
  'createCrowdfunding',
  'createEvent',
  'createNavigation',
  'createNewsletterCampaign',
  'createPage',
  'createPageTemplate',
  'createPoll',
  'createPollAnswer',
  'createPollExternalVoteSource',
  'createTag',
  'deleteArticle',
  'deleteArticleTemplate',
  'deleteAudio',
  'deleteAuthor',
  'deleteBlockTemplate',
  'deleteComment',
  'deleteCrowdfunding',
  'deleteDocument',
  'deleteEvent',
  'deleteImage',
  'deleteNavigation',
  'deletePage',
  'deletePageTemplate',
  'deletePoll',
  'deletePollAnswer',
  'deletePollExternalVoteSource',
  'deletePollVotes',
  'deleteTag',
  'deleteVideo',
  'discardArticleDraft',
  'discardPageDraft',
  'draftEditorialAgentChange',
  'draftEditorialAgentRule',
  'dryRunMailchimpSync',
  'duplicateArticle',
  'duplicateNewsletterCampaign',
  'duplicatePage',
  'importEvent',
  'importPeerArticle',
  'markNotificationRead',
  'patchArticle',
  'patchPage',
  'publishArticle',
  'publishNewsletterCampaign',
  'publishPage',
  'rejectComment',
  'requestChangesOnComment',
  'resolveEditorialAgentFinding',
  'restoreArticleRevision',
  'restorePageRevision',
  'startEditorialAgentRun',
  'stopEditorialAgentRun',
  'stopEditorialHouseRuleRun',
  'unarchiveNewsletterCampaign',
  'unpublishArticle',
  'unpublishPage',
  'updateArticle',
  'updateArticleTemplate',
  'updateAudio',
  'updateAuthor',
  'updateBlockTemplate',
  'updateComment',
  'updateCrowdfunding',
  'updateDocument',
  'updateEvent',
  'updateImage',
  'updateNavigation',
  'updateNewsletterCampaign',
  'updatePage',
  'updatePageTemplate',
  'updatePoll',
  'updateSeoChecklistItem',
  'updateTag',
  'updateVideo',
  'uploadImageFromUrl',
];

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

  it.each([
    'voteOnPoll',
    'likeArticle',
    'dislikeArticle',
    'rateComment',
    'addUserComment',
    'updateUserComment',
  ])("never acts as a reader in the person's name: %s", name => {
    expect(dangerous.getMutationType()?.getFields()[name]).toBeUndefined();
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
    'mutation { reissueUserLoginCode(userId: "1") { code } }',
    'mutation { reissueUserLoginCode(userId: "1") { status { id } } }',
    'mutation { createCollabTicket(room: "article:1") }',
    'mutation { sendWebsiteLogin(email: "a@example.com") }',
  ])('removes sign-in and key mutations at every level: %s', source => {
    expect(errorsOf(writable, source)).not.toEqual([]);
    expect(errorsOf(dangerous, source)).not.toEqual([]);
  });

  it.each([
    'mutation { createUser(name: "x", email: "a@example.com", active: true, properties: [], roleIDs: ["admin"]) { id } }',
    'mutation { updateUser(id: "1", email: "a@example.com") { id } }',
    'mutation { createUserRole(name: "x", permissionIDs: []) { id } }',
    'mutation { updateUserRole(id: "1", permissionIDs: []) { id } }',
    'mutation { requestEmailChange(newEmail: "a@example.com") }',
    'mutation { deleteUser(id: "1") { id } }',
    'mutation { deleteUserRole(id: "1") { id } }',
    'mutation { updateWebsiteSettings(theme: {}) { theme } }',
    'mutation { updateSetting(name: SESSION_TTL_DAYS, value: 1) { id } }',
    'mutation { resumeMailSendJob(id: "1") { id } }',
    'mutation { retryPeriodicJob { id } }',
    'mutation { deleteSubscriptionFlow(id: "1") { id } }',
    'mutation { updateSubscription(id: "1", monthlyAmount: 100000) { id } }',
    'mutation { deleteInvoice(id: "1") { id } }',
    'mutation { deleteBanner(id: "1") }',
    'mutation { deleteMailTemplate(id: "1") }',
  ])(
    'allows money, accounts, settings and mass mailings only to dangerous writing: %s',
    source => {
      expect(errorsOf(writable, source).join('\n')).toContain(
        'Cannot query field'
      );
      expect(errorsOf(dangerous, source)).toEqual([]);
    }
  );

  it('takes HTML code in an article only from dangerous writing', () => {
    const source = (block: string) =>
      `mutation { patchArticle(id: "1", blocks: [${block}]) { id } }`;

    expect(errorsOf(writable, source('{ title: { title: "Hello" } }'))).toEqual(
      []
    );
    expect(
      errorsOf(writable, source('{ html: { html: "<script>" } }')).join()
    ).toContain('"html" is not defined by type "BlockContentInput"');
    expect(
      errorsOf(dangerous, source('{ html: { html: "<script>" } }'))
    ).toEqual([]);
  });

  it('takes styles for an embedded page, which could cover the website, only from dangerous writing', () => {
    const source =
      'mutation { patchArticle(id: "1", blocks: [{ embed: { url: "https://example.com", styleCustom: "position: fixed" } }]) { id } }';

    expect(errorsOf(writable, source).join()).toContain(
      '"styleCustom" is not defined by type "IFrameBlockInput"'
    );
    expect(errorsOf(dangerous, source)).toEqual([]);
  });

  it.each([
    'mutation { updateBlockStyle(id: "1", name: "Wide") { id } }',
    'mutation { deleteBlockStyle(id: "1") { id } }',
  ])(
    'renames or deletes a block style, which changes the live website at once, only with dangerous writing: %s',
    source => {
      expect(errorsOf(writable, source).join()).toMatch(
        /Cannot query field "(update|delete)BlockStyle"/
      );
      expect(errorsOf(dangerous, source)).toEqual([]);
    }
  );

  it('lets ordinary writing create a block style', () => {
    expect(
      errorsOf(
        writable,
        'mutation { createBlockStyle(name: "Wide", blocks: [Image]) { id } }'
      )
    ).toEqual([]);
  });

  it('lets ordinary writing run exactly the reviewed mutations', () => {
    expect(
      Object.keys(writable.getMutationType()?.getFields() ?? {}).sort(),
      HOW_TO_SORT_A_MUTATION
    ).toEqual(WRITE_MUTATIONS);
  });

  it('keeps out what only We.Publish One can call', () => {
    for (const field of [
      'mediumAuditLogs',
      'mediumChangelogActions',
      'mediumMigrations',
      'mediumStats',
    ]) {
      expect(dangerous.getQueryType()?.getFields()).not.toHaveProperty(field);
    }
  });

  const UNBOUNDED_DASHBOARD = [
    'dailySubscriptionStats',
    'revenue',
    'expectedRevenue',
    'newSubscribers',
    'newDeactivations',
    'renewingSubscribers',
    'activeSubscribers',
  ];
  const everyLevel: Record<string, GraphQLSchema> = {
    reading: readOnly,
    writing: writable,
    'dangerous writing': dangerous,
    ...Object.fromEntries(
      Object.entries(privateLevels).map(([level, schema]) => [
        `${level} in privacy mode`,
        schema,
      ])
    ),
  };

  it.each(
    UNBOUNDED_DASHBOARD.flatMap(field =>
      Object.keys(everyLevel).map(level => [field, level])
    )
  )(
    'keeps out %s, a dashboard query that loads every row or day of its range, while %s',
    (field, level) => {
      expect(fullSchema.getQueryType()?.getFields()).toHaveProperty(field);
      expect(everyLevel[level].getQueryType()?.getFields()).not.toHaveProperty(
        field
      );
    }
  );

  it.each([true, false])(
    'answers graphql_query on such a query that it is never available, with personal data %s',
    async personalData => {
      const executor = new GraphqlExecutor(fullSchema, {
        writeEnabled: true,
        maxDepth: 10,
        maxComplexity: 5000,
        timeoutMs: 1000,
        maxResponseBytes: 40_000,
      });

      await expect(
        executor.run({
          kind: 'query',
          source:
            '{ dailySubscriptionStats(start: "2026-01-01T00:00:00Z") { date } }',
          variables: {},
          session: { type: 'user', user: { id: 'u1' } } as never,
          scopes: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
          personalData,
        })
      ).rejects.toThrow(
        /Cannot query field "dailySubscriptionStats".*\nThis is never available over this connection/
      );
    }
  );

  it('keeps the bounded summaries the statistics tool reads', () => {
    for (const schema of Object.values(everyLevel)) {
      expect(schema.getQueryType()?.getFields()).toHaveProperty(
        'subscriptionSummary'
      );
      expect(schema.getQueryType()?.getFields()).toHaveProperty(
        'revenueSummary'
      );
    }
  });

  it.each([
    '{ mailTemplatePreview(input: {}) { subject } }',
    'mutation { sendTestMailTemplate(input: {}) }',
    '{ mailSendPreview(input: {}) { html } }',
    '{ letterLayoutPreview(input: {}) { pdf } }',
    '{ promptHTML(query: "x") { id } }',
    '{ checkInvoiceStatus(id: "1") { id } }',
    'mutation { setPaymentProviderCustomers(userId: "1", input: []) { customerID } }',
    '{ user(id: "1") { paymentProviderCustomers { customerID } } }',
    'mutation { createUser(name: "x", email: "a@example.com", active: true, properties: [], roleIDs: [], password: "secret") { id } }',
    'mutation { uploadImage(file: "x", tags: []) { id } }',
    'mutation { testSystemMail(event: LOGIN_LINK) }',
    'mutation { requestEmailVerification { id } }',
    'mutation { updateUser(id: "1", totpExempt: true) { id } }',
    'mutation { createUser(name: "x", email: "a@example.com", active: true, properties: [], roleIDs: [], totpExempt: true) { id } }',
  ])('keeps out what hands out logins, money or a password: %s', source => {
    expect(errorsOf(dangerous, source).join('\n')).toMatch(
      /Cannot query field "(mailTemplatePreview|sendTestMailTemplate|mailSendPreview|letterLayoutPreview|promptHTML|checkInvoiceStatus|setPaymentProviderCustomers|customerID|uploadImage|testSystemMail|requestEmailVerification)"|Unknown argument "(password|totpExempt)"/
    );
  });

  it('lifts exactly the risky mutations for dangerous writing', () => {
    const restricted = new Set(coordinatesOf(writable));
    const lifted = coordinatesOf(dangerous).filter(
      coordinate => !restricted.has(coordinate)
    );

    expect(
      lifted
        .filter(
          coordinate =>
            !coordinate.includes('(') ||
            !lifted.includes(coordinate.slice(0, coordinate.indexOf('(')))
        )
        .sort()
    ).toEqual([...RISKY_FIELDS].sort());
  });

  it.each([
    '{ peers { token } }',
    '{ paymentProviderSettings { id } }',
    '{ mcpClients { id } }',
    'mutation { revokeMcpClient(id: "1") { id } }',
    'mutation { pauseMcpClient(id: "1") { id } }',
    'mutation { resumeMcpClient(id: "1") { id } }',
    'mutation { pauseAllMcpClients }',
    'mutation { resumeAllMcpClients }',
    'mutation { approveMcpAuthorization(id: "1", scopes: []) { redirectUrl } }',
    '{ mcpServerInfo { enabled } }',
    '{ mcpAuthorizationRequest(id: "1") { clientName } }',
    '{ checkLoginOtp(email: "a@example.com") }',
  ])(
    'keeps secrets and its own administration out at every level: %s',
    source => {
      expect(errorsOf(fullSchema, source)).toEqual([]);
      expect(errorsOf(dangerous, source).join('\n')).toContain(
        'Cannot query field'
      );
    }
  );

  it('has no subscriptions, however much is allowed', () => {
    expect(dangerous.getSubscriptionType()).toBeUndefined();
  });

  it('drops denied types entirely, so a fragment cannot name them', () => {
    expect(writable.getType('TotpSetup')).toBeUndefined();
    expect(writable.getType('SettingPaymentProvider')).toBeUndefined();
    expect(writable.getType('UserLoginCodeIssue')).toBeUndefined();
  });
});

describe.each(Object.entries(privateLevels))(
  'privacy mode while %s',
  (_, schema) => {
    it.each([
      '{ users { nodes { id name } } }',
      '{ users { nodes { id firstName } } }',
      '{ users { nodes { id email } } }',
      '{ users { nodes { id birthday } } }',
      '{ users { nodes { id note } } }',
      '{ users { nodes { id properties { key value } } } }',
      '{ users { nodes { id address { city } } } }',
      '{ comments { nodes { id guestUsername } } }',
      '{ comments { nodes { id guestUserImage { url } } } }',
      '{ comments { nodes { id guestUserImageID } } }',
      '{ comments { nodes { id user { name } } } }',
      '{ subscriptions { nodes { id user { name } } } }',
      '{ userSubscriptions { id properties { key value } } }',
      '{ invoices { nodes { id mail } } }',
      '{ invoices { nodes { id description } } }',
      '{ mailLogs { nodes { id subject } } }',
      '{ mailLogs { nodes { id recipient { email } } } }',
      '{ auditLogs { nodes { id userEmail } } }',
      '{ auditLogs { nodes { id coEditors } } }',
      '{ users { nodes { id emailQuality { reason } } } }',
      '{ deliverySuggestions(kind: toMail) { nodes { id emailQuality { reason } } } }',
      '{ activeSubscriberFirstNames { firstName } }',
      '{ subscriptionsAsCsv }',
      '{ printIssueCsv(id: "1") { csv } }',
      '{ mailTemplateSubscriptions { label } }',
    ])('keeps back who a person is: %s', source => {
      expect(errorsOf(dangerous, source)).toEqual([]);
      expect(errorsOf(schema, source)).toEqual([
        expect.stringContaining('Cannot query field'),
      ]);
    });

    it.each([
      ['users by name', '{ users(filter: { name: "Anna" }) { totalCount } }'],
      [
        'users by email',
        '{ users(filter: { text: "a@example.com" }) { totalCount } }',
      ],
      [
        'invoices by email',
        '{ invoices(filter: { mail: "a@example.com" }) { totalCount } }',
      ],
      [
        'the audit log by email',
        '{ auditLogs(filter: { userEmail: "a@example.com" }) { totalCount } }',
      ],
      [
        'gift codes by recipient',
        '{ giftCodes(filter: { search: "Anna" }) { totalCount } }',
      ],
    ])('does not search %s, which would give them away', (_, source) => {
      expect(errorsOf(dangerous, source)).toEqual([]);
      expect(errorsOf(schema, source)).toEqual([
        expect.stringContaining('is not defined by type'),
      ]);
    });

    it.each([
      ['users by name', '{ users(sort: Name) { nodes { id } } }'],
      ['users by first name', '{ users(sort: FirstName) { nodes { id } } }'],
      ['API keys by owner', '{ apiTokens(sort: Owner) { nodes { id } } }'],
    ])('does not sort %s, which would tell the order', (_, source) => {
      expect(errorsOf(dangerous, source)).toEqual([]);
      expect(errorsOf(schema, source)).toEqual([
        expect.stringContaining('does not exist in'),
      ]);
    });

    it('does not find people by the bounce text of their address', () => {
      const source =
        '{ deliverySuggestions(kind: toMail, filter: { reasons: ["hardBounce: a@example.com"] }) { totalCount } }';

      expect(errorsOf(dangerous, source)).toEqual([]);
      expect(errorsOf(schema, source)).toEqual([
        expect.stringContaining('is not defined by type'),
      ]);
    });

    it.each([
      '{ users { nodes { id active createdAt roles { name } } } }',
      '{ subscriptions(filter: { autoRenew: true }) { totalCount nodes { id startsAt paidUntil autoRenew monthlyAmount memberPlan { name } userID } } }',
      '{ invoices { nodes { id paidAt total items { name amount } } } }',
      '{ articles { nodes { id latest { title authors { author { name } } } } } }',
      '{ authors { nodes { id name bio } } }',
      '{ comments { nodes { id text } } }',
    ])(
      'still reads everything that says nothing about a person: %s',
      source => {
        expect(errorsOf(schema, source)).toEqual([]);
      }
    );

    it('leaves no output field that looks personal without a reason', () => {
      const suspicious = reachableTypes(schema).flatMap(type => {
        if (!isObjectType(type) && !isInterfaceType(type)) {
          return [];
        }

        const isPerson = ['firstName', 'email'].some(
          field =>
            field in
            (fullSchema.getType(type.name) as GraphQLObjectType).getFields()
        );

        return Object.values(type.getFields())
          .filter(
            ({ name, type: answer }) =>
              TEXT.has(getNamedType(answer).name) &&
              !IS_AN_ID.test(name) &&
              (PERSONAL_NAME.test(name) || (isPerson && /name/i.test(name)))
          )
          .filter(
            ({ type: answer, name }) =>
              getNamedType(answer).name !== 'DateTime' || /birth/i.test(name)
          )
          .map(({ name }) => `${type.name}.${name}`);
      });

      expect(
        suspicious.filter(coordinate => !(coordinate in NOT_PERSONAL))
      ).toEqual([]);
    });

    it('leaves no filter that finds a person by what it keeps back', () => {
      const query = schema.getQueryType();
      const suspicious = [
        ...Object.values(query?.getFields() ?? {}).flatMap(field =>
          field.args
            .filter(
              arg =>
                getNamedType(arg.type).name === 'String' &&
                !IS_AN_ID.test(arg.name) &&
                PERSONAL_FILTER.test(arg.name)
            )
            .map(arg => `Query.${field.name}(${arg.name}:)`)
        ),
        ...reachableInputs(schema)
          .filter(({ name }) => /Filter/.test(name))
          .flatMap(type =>
            Object.values(type.getFields())
              .filter(
                field =>
                  getNamedType(field.type).name === 'String' &&
                  !IS_AN_ID.test(field.name) &&
                  PERSONAL_FILTER.test(field.name)
              )
              .map(field => `${type.name}.${field.name}`)
          ),
      ];

      expect(
        suspicious.filter(
          coordinate => !(coordinate in NOT_A_SEARCH_FOR_PEOPLE)
        )
      ).toEqual([]);
    });
  }
);

it('has no new text on a type about people: put it into PERSONAL_FIELDS if it can hold a name, an address, an email, a birthday or a note, else into REVIEWED_TEXT', () => {
  const texts = reachableTypes(privateLevels['dangerous writing'])
    .filter(
      type =>
        (isObjectType(type) || isInterfaceType(type)) &&
        !/^(Query|Mutation)$|Block$/.test(type.name) &&
        isAboutPeople(fullSchema.getType(type.name) as GraphQLObjectType)
    )
    .flatMap(type =>
      Object.values((type as GraphQLObjectType).getFields())
        .filter(
          ({ name, type: answer }) =>
            /^(String|JSON|JSONObject|RichText)$/.test(
              getNamedType(answer).name
            ) && !IS_AN_ID.test(name)
        )
        .map(({ name }) => `${type.name}.${name}`)
    );
  const reviewed = Object.entries(REVIEWED_TEXT).flatMap(([type, fields]) =>
    fields.split(' ').map(field => `${type}.${field}`)
  );

  expect(texts.sort()).toEqual(reviewed.sort());
});

it.each([
  'mutation { requestEmailChange(newEmail: "a@example.com") }',
  'mutation { updateUser(id: "1", email: "a@example.com") { id } }',
  'mutation { addMailchimpContact(input: { email: "a@example.com" }) { success } }',
  'mutation { createUser(name: "A", email: "a@example.com", active: true, properties: [], roleIDs: []) { id } }',
  'mutation { updateSetting(name: PLACEHOLDER_EMAIL_PATTERNS, value: "a@") { id } }',
  'mutation { updateComment(id: "1", userID: "2") { id } }',
  'mutation { updateComment(id: "1", guestUserImageID: null) { id } }',
  'mutation { updateUser(id: "1", userImageID: null) { id } }',
  '{ invoice(id: "1") { items { description } } }',
  '{ printIssue(id: "1") { note } }',
])('leaves no way around the privacy mode: %s', source => {
  const refused =
    /Cannot query field|Unknown argument|does not exist in "SettingName"/;

  expect(errorsOf(dangerous, source).join()).not.toMatch(refused);
  expect(errorsOf(privateLevels['dangerous writing'], source).join()).toMatch(
    refused
  );
});

it('leaves no way to sort by what the privacy mode keeps back', () => {
  const sorts = Object.values(
    privateLevels['dangerous writing'].getTypeMap()
  ).flatMap(type =>
    isEnumType(type) && /sort$/i.test(type.name) ?
      type.getValues().map(({ name }) => `${type.name}.${name}`)
    : []
  );

  expect(
    sorts.filter(
      coordinate =>
        !/(_AT|At)$/.test(coordinate) && !(coordinate in HARMLESS_SORTS)
    )
  ).toEqual([]);
});

it('lifts exactly the personal data when an admin switched the privacy mode off', () => {
  const kept = new Set(coordinatesOf(privateLevels['dangerous writing']));
  const lifted = coordinatesOf(dangerous).filter(
    coordinate => !kept.has(coordinate)
  );

  for (const coordinate of lifted) {
    const [type] = coordinate.split('.');
    const field = coordinate.split('(')[0];
    const root = fullSchema.getType(type);
    const returned =
      isObjectType(root) || isInterfaceType(root) ?
        getNamedType(root.getFields()[field.split('.')[1]].type).name
      : undefined;

    expect(
      PERSONAL_FIELDS.has(coordinate) ||
        PERSONAL_FIELDS.has(field) ||
        PERSONAL_TYPES.has(type) ||
        (!!returned && !privateLevels['dangerous writing'].getType(returned)) ||
        !privateLevels['dangerous writing'].getType(type),
      coordinate
    ).toBe(true);
  }
});
