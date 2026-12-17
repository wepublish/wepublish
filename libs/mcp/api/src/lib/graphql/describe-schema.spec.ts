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
    ['Umsatz', 'revenue'],
    ['Wie viel Umsatz haben wir?', 'revenue'],
    ['chiffre d’affaires', 'revenue'],
    ['churn', 'newDeactivations'],
    ['Kündigungen', 'newDeactivations'],
    ['Abos', 'subscriptions'],
    ['Abozahlen', 'dailySubscriptionStats'],
    ['statistics', 'dailySubscriptionStats'],
    ['Statistiken', 'dailySubscriptionStats'],
    ['abonnés', 'activeSubscribers'],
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
  ])('finds for %j the operation %s among the first', (text, name) => {
    const lines = describeSchema(real, { search: text })
      .split('\n')
      .filter(line => line.startsWith('- '));

    expect(lines.slice(0, 12).map(line => line.match(/\w+/)?.[0])).toContain(
      name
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
});
