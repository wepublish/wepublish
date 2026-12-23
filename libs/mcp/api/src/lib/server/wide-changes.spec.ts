import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema, parse, validate } from 'graphql';
import { filterSchema } from '../graphql/schema-filter';
import { Lookup } from './mutation-arguments';
import {
  COUNTING_CONTENT,
  COUNTING_SETTINGS,
  refuseWideChange,
} from './wide-changes';

const schema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const FLOWS = [
  {
    id: 'f1',
    default: true,
    memberPlan: null,
    numberOfSubscriptions: 120,
    intervals: [
      { id: 'i1', event: 'INVOICE_CREATION', mailTemplate: { id: 't1' } },
      { id: 'i2', event: 'RENEWAL_SUCCESS', mailTemplate: null },
    ],
  },
  {
    id: 'f2',
    default: false,
    memberPlan: { name: 'Gönner' },
    numberOfSubscriptions: 7,
    intervals: [{ id: 'i3', event: 'SUBSCRIBE', mailTemplate: { id: 't1' } }],
  },
  {
    id: 'f3',
    default: false,
    memberPlan: null,
    numberOfSubscriptions: 0,
    intervals: [{ id: 'i4', event: 'SUBSCRIBE', mailTemplate: null }],
  },
];

const answers = {
  tag: { tag: 'Politik', type: 'Article' },
  tagged: 223,
  preview: { userCount: 50, userChoiceCount: 3, withoutAddressCount: 7 },
  suggestions: 12,
  systemMails: [
    { event: 'PASSWORD_RESET', mailTemplate: { id: 't1' } },
    { event: 'LOGIN_LINK', mailTemplate: { id: 't9' } },
  ],
};

const lookup = ({
  tag = answers.tag as typeof answers.tag | null,
  tagged = answers.tagged,
  errors = [] as { message: string }[],
} = {}) =>
  vi.fn<Lookup>(async source => ({
    data:
      source.includes('tag(id') ? tag && { tag }
      : /articles|pages|events|authors|comments/.test(source) ?
        Object.fromEntries(
          ['articles', 'pages', 'events', 'authors', 'comments'].map(name => [
            name,
            { totalCount: tagged },
          ])
        )
      : source.includes('deliveryModeAudiencePreview') ?
        { deliveryModeAudiencePreview: answers.preview }
      : source.includes('deliverySuggestions') ?
        { deliverySuggestions: { totalCount: answers.suggestions } }
      : { subscriptionFlows: FLOWS, systemMails: answers.systemMails },
    errors: tag ? errors : [{ message: 'Tag not found' }],
  }));

const refuse = (
  source: string,
  {
    variables = {},
    confirm,
    look = lookup(),
  }: {
    variables?: Record<string, unknown>;
    confirm?: number;
    look?: ReturnType<typeof lookup>;
  } = {}
) => refuseWideChange({ schema, source, variables, confirm, lookup: look });

const DELETE_TAG = 'mutation { deleteTag(id: "g1") { id } }';

describe('a change that reaches many', () => {
  it('is refused without confirm, with the number to tell the person and how to go on', async () => {
    const look = lookup();
    const refusal = await refuse(DELETE_TAG, { look });

    expect(refusal).toMatch(
      /^Nothing was changed\. Deleting the tag «Politik» takes it off 223 articles\./
    );
    expect(refusal).toMatch(
      /Tell the person this number and wait for their yes, then call this tool again with the same query and confirm: 223/
    );
    expect(look).toHaveBeenCalledWith(expect.stringContaining('tag(id'), {
      id: 'g1',
    });
  });

  it('goes through with confirm set to that number', async () => {
    expect(await refuse(DELETE_TAG, { confirm: 223 })).toBeUndefined();
  });

  it('is refused with another number, saying which one is right', async () => {
    expect(await refuse(DELETE_TAG, { confirm: 22 })).toMatch(
      /^Nothing was changed: confirm is 22, but deleting the tag «Politik» takes it off 223 articles\..*confirm: 223/
    );
  });

  it('needs no confirm when it reaches nobody', async () => {
    expect(
      await refuse(DELETE_TAG, { look: lookup({ tagged: 0 }) })
    ).toBeUndefined();
  });

  it('is left to the mutation when the tag does not exist', async () => {
    expect(
      await refuse(DELETE_TAG, { look: lookup({ tag: null }) })
    ).toBeUndefined();
  });

  it.each([
    ['Page', 'pages'],
    ['Event', 'events'],
    ['Author', 'authors'],
    ['Comment', 'comments'],
  ])('counts what has a tag of type %s', async (type, plural) => {
    const look = lookup({ tag: { tag: 'Sport', type }, tagged: 1 });

    expect(await refuse(DELETE_TAG, { look })).toMatch(
      new RegExp(`takes it off 1 ${plural.slice(0, -1)}\\.`)
    );
    expect(look).toHaveBeenCalledWith(expect.stringContaining(`${plural}(`), {
      tags: ['g1'],
    });
  });

  it('is counted the same from variables, an alias, a fragment or an id with its kind', async () => {
    for (const [source, variables] of [
      ['mutation($id: String!) { deleteTag(id: $id) { id } }', { id: 'g1' }],
      ['mutation { gone: deleteTag(id: "g1") { id } }', {}],
      [
        'mutation { ...Gone } fragment Gone on Mutation { deleteTag(id: "g1") { id } }',
        {},
      ],
      [
        'mutation($id: String!) { deleteTag(id: $id) { id } }',
        { id: 'tag:01a29e35-7bae-768b-8b3e-4c58864ee5d5' },
      ],
      [
        'mutation { ... on Mutation { ... { deleteTag(id: "g1") { id } } } }',
        {},
      ],
      ['mutation($id: String = "g1") { deleteTag(id: $id) { id } }', {}],
      [
        'mutation($go: Boolean!) { deleteTag(id: "g1") @include(if: $go) { id } }',
        { go: true },
      ],
    ] as const) {
      expect(await refuse(source, { variables })).toMatch(/confirm: 223/);
    }
  });

  it('adds up several changes in one call', async () => {
    expect(
      await refuse(
        'mutation { a: deleteTag(id: "g1") { id } b: deleteTag(id: "g2") { id } }'
      )
    ).toMatch(
      /takes it off 223 articles.*takes it off 223 articles.*confirm: 446/
    );
  });

  it('counts what runs when another change in the same call fails on its arguments', async () => {
    const source =
      'mutation($none: String = "g2") { deleteTag(id: "g1") { id } b: deleteTag(id: $none) { id } }';

    expect(validate(schema, parse(source))).toEqual([]);
    expect(await refuse(source, { variables: { none: null } })).toMatch(
      /^Nothing was changed\. Deleting the tag «Politik» takes it off 223 articles\..*confirm: 223/
    );
  });

  it.each([
    [
      'updateSubscriptionInterval(id: "i2", sendAsLetter: true)',
      'the default flow',
      120,
    ],
    ['deleteSubscriptionInterval(id: "i3")', 'the flow of «Gönner»', 7],
    [
      'createSubscriptionInterval(subscriptionFlowId: "f1", event: RENEWAL_FAILED)',
      'the default flow',
      120,
    ],
    [
      'updateSubscriptionFlow(id: "f2", autoRenewal: [true])',
      'the flow of «Gönner»',
      7,
    ],
    [
      'setSubscriptionFlowActive(id: "f2", active: false)',
      'the flow of «Gönner»',
      7,
    ],
    ['deleteSubscriptionFlow(id: "f2")', 'the flow of «Gönner»', 7],
  ])(
    'counts the subscriptions of a flow for %s',
    async (field, flow, count) => {
      expect(await refuse(`mutation { ${field} { id } }`)).toMatch(
        new RegExp(
          `^Nothing was changed\\. This changes the mails and letters of ${flow}, which ${count} subscriptions get\\..*confirm: ${count}`
        )
      );
    }
  );

  it('needs no confirm for a flow nobody is in', async () => {
    expect(
      await refuse('mutation { deleteSubscriptionInterval(id: "i4") { id } }')
    ).toBeUndefined();
  });

  it.each([
    'updateMailTemplate(id: "t1", input: { name: "Neue Rechnung", variants: [] }) { id }',
    'deleteMailTemplate(id: "t1")',
    'deleteMailTemplateVariant(templateId: "t1", channel: letter)',
  ])('counts the automatic mails that use a template for %s', async field => {
    expect(await refuse(`mutation { ${field} }`)).toMatch(
      /^Nothing was changed\. The template is used by 3 automatic mails: INVOICE_CREATION of the default flow \(120 subscriptions\), SUBSCRIBE of the flow of «Gönner» \(7 subscriptions\), the system mail PASSWORD_RESET\..*confirm: 3/
    );
  });

  it('needs no confirm for a template no automatic mail uses', async () => {
    expect(
      await refuse('mutation { deleteMailTemplate(id: "t5") }')
    ).toBeUndefined();
  });

  it('counts the people an audience switch moves', async () => {
    const look = lookup();

    expect(
      await refuse(
        'mutation { setDeliveryModeForAudience(audience: { base: hasSubscription }, channel: letter) { changed } }',
        { look }
      )
    ).toMatch(
      /^Nothing was changed\. This switches 40 people to letters; 3 who chose their channel themselves and 7 without a postal address are left as they are\..*confirm: 40/
    );
    expect(look).toHaveBeenCalledWith(
      expect.stringContaining('deliveryModeAudiencePreview'),
      { audience: { base: 'hasSubscription' }, channel: 'letter' }
    );
  });

  it('counts the suggestions that are applied at once', async () => {
    const look = lookup();

    expect(
      await refuse(
        'mutation { confirmAllDeliverySuggestions(kind: toLetter) { confirmed } }',
        { look }
      )
    ).toMatch(
      /^Nothing was changed\. This applies 12 delivery suggestions, each switching one person\..*confirm: 12/
    );
    expect(look).toHaveBeenCalledWith(
      expect.stringContaining('deliverySuggestions'),
      { kind: 'toLetter' }
    );
  });

  it('leaves alone what reaches one person or nobody else', async () => {
    const look = lookup();

    for (const field of [
      'createTag(tag: "Neu", type: Article) { id }',
      'setUserDeliveryMode(userId: "u1", channel: letter) { channel }',
      'updateTag(id: "g1", tag: "Inland") { id }',
    ]) {
      expect(await refuse(`mutation { ${field} }`, { look })).toBeUndefined();
    }

    expect(look).not.toHaveBeenCalled();
  });

  it('is refused when what it reaches cannot be counted', async () => {
    expect(
      await refuse('mutation { deleteSubscriptionFlow(id: "f2") { id } }', {
        look: lookup({ errors: [{ message: 'Database down' }] }),
      })
    ).toBe(
      'Nothing was changed: what this reaches could not be counted. Database down'
    );
  });

  describe.each([true, false])('with personal data %s', personalData => {
    it.each(COUNTING_CONTENT)(
      'can count at the level for writing with %s',
      document => {
        expect(
          validate(
            filterSchema(schema, { writeEnabled: true, personalData }),
            parse(document)
          ).map(({ message }) => message)
        ).toEqual([]);
      }
    );

    it.each(COUNTING_SETTINGS)(
      'can count at the level for dangerous actions with %s',
      document => {
        expect(
          validate(
            filterSchema(schema, {
              writeEnabled: true,
              dangerous: true,
              personalData,
            }),
            parse(document)
          ).map(({ message }) => message)
        ).toEqual([]);
      }
    );
  });
});
