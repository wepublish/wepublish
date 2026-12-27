import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema } from 'graphql';
import { describeSchema } from './describe-schema';
import { filterSchema } from './schema-filter';

const schema = buildSchema(`
  type Query {
    """
    The articles of this site.
    Second line.
    """
    articles(
      "Only those that match."
      filter: ArticleFilter
      "How many, at most 100."
      take: Int! = 10
    ): PaginatedArticles!
    article(id: String!): Article
    invoices: [Invoice!]!
  }
  type Mutation {
    "Publishes it on the site."
    publishArticle(id: String!): Article!
  }
  input ArticleFilter { title: String published: Boolean sort: ArticleSort }
  enum ArticleSort { CreatedAt PublishedAt }
  type PaginatedArticles { nodes: [Article!]! totalCount: Int! }
  type Article { id: ID! latest: ArticleRevision }
  type ArticleRevision { title: String }
  type Invoice { "In cents." total: Int! }
`);

describe('describeSchema', () => {
  it('lists only names without arguments', () => {
    const text = describeSchema(schema);

    expect(text).toContain('Query fields (3): article, articles, invoices');
    expect(text).toContain('Mutation fields (1): publishArticle');
    expect(text).not.toContain('filter');
    expect(text).not.toContain('Publishes it');
  });

  it('finds root fields by name and description, with their signature', () => {
    const [text] = describeSchema(schema, { search: 'Articles' }).split(
      'In detail:'
    );

    expect(text).toContain(
      '- articles(filter: ArticleFilter, take: Int! = 10): PaginatedArticles! — The articles of this site.'
    );
    expect(text).toContain('- article(id: String!): Article');
    expect(text).toContain(
      '- publishArticle(id: String!): Article! — Publishes it on the site.'
    );
    expect(text).not.toContain('invoices');
    expect(text).not.toContain('Second line');
  });

  it('says beforehand what the person may not do', () => {
    const mayNot = (coordinate: string) =>
      coordinate === 'Mutation.publishArticle';
    const NOTE = /The signed-in person may not use publishArticle/;

    const found = describeSchema(schema, { search: 'publish' }, [], mayNot);

    expect(found).toMatch(
      /^- publishArticle\(.*NOT ALLOWED by the person's role, whatever the connection's level/m
    );
    expect(found).not.toMatch(/^- articles.*NOT ALLOWED/m);
    expect(
      describeSchema(schema, { fields: ['publishArticle'] }, [], mayNot)
    ).toMatch(NOTE);
    expect(
      describeSchema(schema, { fields: ['articles'] }, [], mayNot)
    ).not.toMatch(/may not/);
  });

  it('wants every word of a search, and falls back to any of them', () => {
    const all = describeSchema(schema, { search: 'publish article' });

    expect(all).toContain('publishArticle');
    expect(all).not.toContain('- articles');
    expect(describeSchema(schema, { search: 'unpaid invoice' })).toContain(
      '- invoices: [Invoice!]!'
    );
  });

  it('says what to do when a search finds nothing', () => {
    expect(describeSchema(schema, { search: 'weather' })).toMatch(
      /Nothing found for "weather".*without arguments/
    );
  });

  it('describes a field in full, with the types needed to call and read it', () => {
    const text = describeSchema(schema, { fields: ['articles'] });

    expect(text).toContain('take: Int! = 10');
    expect(text).toContain('How many, at most 100.');
    expect(text).toContain('Second line.');
    expect(text).toContain('input ArticleFilter {');
    expect(text).toContain('enum ArticleSort {');
    expect(text).toContain('type PaginatedArticles {');
    expect(text).toContain('type Article {');
    expect(text).not.toContain('type Invoice {');
    expect(text).not.toContain('publishArticle');
  });

  it('describes mutations too, whatever the case', () => {
    expect(describeSchema(schema, { fields: ['PUBLISHarticle'] })).toContain(
      'publishArticle(id: String!): Article!'
    );
  });

  it('describes types, whatever the case', () => {
    expect(describeSchema(schema, { types: ['invoice'] })).toContain(
      'type Invoice {'
    );
  });

  it('points to the other argument when a field is asked for as a type, or the other way round', () => {
    expect(describeSchema(schema, { types: ['articles'] })).toMatch(
      /articles is a field.*fields: \["articles"\]/
    );
    expect(describeSchema(schema, { fields: ['Invoice'] })).toMatch(
      /Invoice is a type.*types: \["Invoice"\]/
    );
  });

  it('describes the best hit in full right away', () => {
    const text = describeSchema(schema, { search: 'articles' });

    expect(text).toContain('In detail:');
    expect(text).toContain('How many, at most 100.');
    expect(text).toContain('input ArticleFilter {');
    expect(text).not.toContain('type Article {\n  id: ID!\n\n  title');
    expect(describeSchema(schema, { search: 'article' })).toContain(
      'input ArticleFilter {'
    );
  });

  it('finds an operation by what its arguments can be', () => {
    const settings = buildSchema(`
      type Query { me: String }
      type Mutation {
        updateSetting(name: SettingName!, value: String!): String
        rateComment(id: String!): String
      }
      enum SettingName { ALLOW_GUEST_COMMENTING ALLOW_GUEST_POLL_VOTING PEERING_TIMEOUT }
    `);

    expect(
      describeSchema(settings, { search: 'comment setting guest' })
    ).toMatch(/- updateSetting\(.*SettingName: ALLOW_GUEST_COMMENTING/);
  });

  it('says what else there would be, and why not here', () => {
    const wide = buildSchema(`
      type Query { subscriptions: [String!]! }
      type Mutation { deleteSubscription(id: String!): String }
    `);
    const narrow = buildSchema(`
      type Query { subscriptions: [String!]! }
    `);
    const wider = [
      { schema: () => narrow, because: 'Not this one.' },
      { schema: () => wide, because: 'Needs the level.' },
    ];

    expect(
      describeSchema(narrow, { search: 'delete subscription' }, wider)
    ).toMatch(
      /- subscriptions[^]*Not available here: deleteSubscription\. Needs the level\./
    );
    expect(
      describeSchema(narrow, { search: 'subscription' }, wider)
    ).not.toContain('Not available here');
    expect(describeSchema(narrow, { search: 'weather' }, wider)).toMatch(
      /^Nothing found[^]*without arguments for all names\.$/
    );
  });

  it('names the fields a type lacks here, and why', () => {
    const narrow = buildSchema(`
      type Query { mailLogs: [MailLog!]! }
      type MailLog { state: String }
    `);
    const personal = buildSchema(`
      type Query { mailLogs: [MailLog!]! }
      type MailLog { state: String error: String subject: String }
    `);
    const full = buildSchema(`
      type Query { mailLogs: [MailLog!]! }
      type MailLog { state: String error: String subject: String providerKey: String }
    `);
    const wider = [
      { schema: () => personal, because: 'Privacy mode.' },
      { schema: () => full, because: 'Never.' },
    ];
    const leftOut =
      '# Left out here: error, subject. Privacy mode.\n# Left out here: providerKey. Never.';

    expect(describeSchema(narrow, { types: ['MailLog'] }, wider)).toContain(
      leftOut
    );
    expect(describeSchema(narrow, { fields: ['mailLogs'] }, wider)).toContain(
      leftOut
    );
    expect(describeSchema(full, { types: ['MailLog'] }, wider)).not.toContain(
      'Left out'
    );
  });

  it('says so too when something weaker was found with the same words', () => {
    const narrow = buildSchema(`
      type Query { subscriptionCancellationMail: String subscription: String }
    `);
    const wider = [
      {
        schema: () =>
          buildSchema(`
            type Query { subscriptionCancellationMail: String subscription: String }
            type Mutation { cancelSubscription: String updateSubscription: String }
          `),
        because: 'Needs the level.',
      },
    ];

    expect(
      describeSchema(narrow, { search: 'cancel subscription' }, wider)
    ).toMatch(
      /- subscriptionCancellationMail[^]*Not available here: cancelSubscription\. Needs the level\./
    );
    expect(
      describeSchema(narrow, { search: 'subscription' }, wider)
    ).not.toContain('Not available here');
  });

  it('suggests a search for names that do not exist', () => {
    expect(
      describeSchema(schema, { types: ['Weather'], fields: ['forecast'] })
    ).toMatch(
      /forecast: no such field.*search[^]*Weather: no such type.*search/
    );
    expect(describeSchema(schema, { types: ['__Schema'] })).toMatch(
      /no such type/
    );
  });

  const real = filterSchema(
    buildSchema(
      readFileSync(
        join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
        'utf8'
      )
    ),
    { writeEnabled: true, dangerous: true }
  );

  it.each([
    ['Artikel', 'articles'],
    ['artikel erstellen', 'createArticle'],
    ['Artikel veröffentlichen', 'publishArticle'],
    ['publier un article', 'publishArticle'],
    ['Entwurf', 'patchArticle'],
    ['Umsatz', 'revenueSummary'],
    ['Wie viel Umsatz haben wir?', 'revenueSummary'],
    ['chiffre d’affaires', 'revenueSummary'],
    ['churn', 'subscriptionSummary'],
    ['Kündigungen', 'subscriptionSummary'],
    ['Abos', 'subscriptions'],
    ['Abozahlen', 'subscriptionSummary'],
    ['statistics', 'subscriptionSummary'],
    ['Statistiken', 'subscriptionSummary'],
    ['abonnés', 'subscriptions'],
    ['popular', 'hotAndTrending'],
    ['meistgelesene Artikel', 'hotAndTrending'],
    ['Rechnungen', 'invoices'],
    ['factures', 'invoices'],
    ['unbezahlte Rechnungen', 'invoices'],
    ['Veranstaltungen', 'events'],
    ['Kommentare', 'comments'],
    ['Schlagwörter', 'tags'],
    ['Autorinnen', 'authors'],
    ['Preise', 'memberPlans'],
    ['Volltextsuche', 'phrase'],
    ['Rollen', 'userRoles'],
    ['Umfragen', 'polls'],
    ['most read articles', 'hotAndTrending'],
    ['users', 'users'],
    ['createArticle', 'createArticle'],
    ['comment settings', 'updateSetting'],
    ['Einstellungen für Kommentare', 'updateSetting'],
    ['Farbe der Website', 'updateWebsiteSettings'],
    ['Primärfarbe', 'updateWebsiteSettings'],
    ['Hauptfarbe ändern', 'updateWebsiteSettings'],
    ['Hintergrundfarbe', 'updateWebsiteSettings'],
    ['couleurs du site', 'updateWebsiteSettings'],
    ['design', 'websiteSettings'],
    ['Schriften', 'updateWebsiteSettings'],
    ['Logo', 'updatePeerProfile'],
    ['theme', 'updateWebsiteSettings'],
    ['theme', 'tags'],
    ['Google Analytics', 'websiteSettings'],
    ['Tracking', 'websiteSettings'],
    ['Bounces', 'emailEvidence'],
    ['Zustellung der Mails', 'emailEvidence'],
    ['rebonds', 'emailEvidence'],
    ['We.Publish One', 'oneChannelStatus'],
    ['connection', 'oneChannelStatus'],
    ['Verbindung', 'oneChannelStatus'],
    ['connection', 'peers'],
    ['SEO', 'seoChecklist'],
    ['Druckausgaben', 'printIssues'],
    ['Zustellvorschläge', 'deliverySuggestions'],
    ['bannière', 'banners'],
    ['agenda import', 'importedEvents'],
    ['Podcast', 'audios'],
    ['Hörbeitrag', 'audios'],
    ['Mediathek Videos', 'videos'],
    ['Briefpapier', 'letterLayouts'],
    ['courrier postal', 'letterLayouts'],
    ['Abo-Ablauf', 'subscriptionFlows'],
    ['Exemplare', 'printIssues'],
    ['Auflage', 'printIssues'],
    ['numéro imprimé', 'printIssues'],
    ['Newsletter-Ausgabe', 'newsletterCampaigns'],
    ['Captcha', 'challenge'],
    ['Spamschutz Turnstile', 'challenge'],
    ['ProLitteris', 'articles'],
    ['Zählpixel', 'articles'],
    ['Kulturagenda', 'importedEvents'],
    ['Veranstaltungen übernehmen', 'importedEvents'],
    ['Artikel redigieren', 'startEditorialAgentRun'],
    ['Lektorat', 'startEditorialAgentRun'],
    ['proofread', 'startEditorialAgentRun'],
    ['relecture', 'startEditorialAgentRun'],
    ['Fachassistent', 'editorialAgent'],
    ['Hausregeln', 'editorialHouseRules'],
    ['Hausregeln', 'createEditorialAgentRule'],
  ])('finds for %j the operation %s among the first', (text, name) => {
    const lines = describeSchema(real, { search: text })
      .split('\n')
      .filter(line => line.startsWith('- '));

    expect(lines.slice(0, 12).map(line => line.match(/\w+/)?.[0])).toContain(
      name
    );
  });

  it('says that the votes of a poll answer leave out those counted elsewhere', () => {
    expect(describeSchema(real, { types: ['PollAnswer'] })).toContain(
      'externalVoteSources'
    );
    expect(describeSchema(real, { types: ['FullPoll'] })).toMatch(
      /votes of the answers[^]*?\n\s+externalVoteSources:/
    );
  });

  it('names the tracking services of the website settings', () => {
    const line = describeSchema(real, { search: 'analytics' })
      .split('\n')
      .find(line => line.startsWith('- websiteSettings'));

    expect(line).toMatch(/Google Analytics/);
  });

  it('says that deleting a tag takes it off everything that has it', () => {
    const line = describeSchema(real, { search: 'delete tag' })
      .split('\n')
      .find(line => line.startsWith('- deleteTag'));

    expect(line).toMatch(
      /removes it from every article, page, event, author and comment.*cannot be undone/
    );
  });

  it('says that updating a member plan keeps what is left out', () => {
    const line = describeSchema(real, { search: 'update member plan' })
      .split('\n')
      .find(line => line.startsWith('- updateMemberPlan'));

    expect(line).toMatch(
      /Left-out fields keep their value.*send only what should change/
    );
  });

  it('says that switching one person to letters does not change what the flows print', () => {
    expect(describeSchema(real, { fields: ['setUserDeliveryMode'] })).toMatch(
      /only the events whose flow event has sendAsLetter; the others stay mails\. sendAsLetter and the letter versions of templates count for everyone in letter mode/
    );
  });

  it('says that a revoked login link leaves the person without one', () => {
    expect(describeSchema(real, { fields: ['revokeUserLoginCode'] })).toMatch(
      /they then have no working one until a new one is issued in the editor/
    );
  });

  it('says why a counting pixel of an article fails', () => {
    expect(describeSchema(real, { search: 'ProLitteris' })).toMatch(
      /could not be made: error says why\.[\s"]+trackingPixels/
    );
  });

  it('stays small on the real schema', () => {
    expect(describeSchema(real).length).toBeLessThan(10_000);

    for (const search of ['article', 'invoice', 'user', 'subscription', 'e']) {
      expect(describeSchema(real, { search }).length).toBeLessThan(15_000);
    }

    for (const field of ['articles', 'createArticle', 'users', 'invoices']) {
      const text = describeSchema(real, { fields: [field] });

      expect(text.length).toBeLessThan(15_000);
      expect(text).toContain(field);
    }

    expect(describeSchema(real, { fields: ['createArticle'] })).toMatch(
      /Further types: .*Input/
    );
  });

  it('finds a field by its arguments, below fields of that name', () => {
    const people = buildSchema(`
      type Query {
        flair: String
        people(flair: String, take: Int): [Person!]!
      }
      type Mutation {
        updatePerson(input: PersonInput!): Person
        updateFlair(id: String!): Person
      }
      input PersonInput { flair: String }
      type Person { id: ID! }
    `);
    const lines = describeSchema(people, { search: 'flair' })
      .split('\n')
      .filter(line => line.startsWith('- '));

    expect(lines).toEqual([
      '- flair: String',
      '- people(flair: String, take: Int): [Person!]! Argument: flair.',
      '- updateFlair(id: String!): Person',
      '- updatePerson(input: PersonInput!): Person Argument: input.flair.',
    ]);
  });

  it.each([
    ['dangerous', 'ProLitteris'],
    ['dangerous', 'Zählpixel'],
    ['read', 'tracking pixel'],
  ])(
    'shows at the %s level for %j the pixels of the articles',
    (level, search) => {
      const schema =
        level === 'read' ? filterSchema(real, { writeEnabled: false }) : real;

      expect(describeSchema(schema, { search })).toContain(
        'trackingPixels: [TrackingPixel!]!'
      );
    }
  );

  it('finds updateUser by its argument flair', () => {
    expect(describeSchema(real, { search: 'flair' })).toMatch(
      /^- updateUser\(.*flair: String.*Argument: flair\.$/m
    );
  });

  it('describes only what fits into one answer and names the rest', () => {
    const fields = [
      'articles',
      'pages',
      'events',
      'authors',
      'tags',
      'invoices',
      'subscriptions',
      'memberPlans',
      'createArticle',
      'updateArticle',
      'createPage',
      'updatePage',
      'polls',
      'navigations',
      'images',
      'paymentMethods',
      'createEvent',
      'updateEvent',
      'createMemberPlan',
      'updateMemberPlan',
    ];
    const text = describeSchema(real, { fields }, [], () => false, 30_000);
    const rest = text
      .match(
        /\n# Not described here, the answer would be too long: (.+)\. Ask for them in another call\.$/
      )?.[1]
      .split(', ');

    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(30_000);
    expect(rest?.length).toBeGreaterThan(0);
    expect(fields.slice(-(rest?.length ?? 0))).toEqual(rest);
    expect(describeSchema(real, { fields: fields.slice(0, 2) })).not.toMatch(
      /Not described here/
    );
  });
});
