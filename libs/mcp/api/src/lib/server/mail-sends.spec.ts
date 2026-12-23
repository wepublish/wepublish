import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema, parse, validate } from 'graphql';
import { filterSchema } from '../graphql/schema-filter';
import { COUNTING, Lookup, refuseMailSend } from './mail-sends';

const schema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const preview = { count: 10, userCount: 9, withoutAddressCount: 3 };

const lookup = ({
  job = null as Record<string, unknown> | null,
  errors = [] as { message: string }[],
} = {}) =>
  vi.fn<Lookup>(async source => ({
    data:
      source.includes('mailSendRecipientPreview') ?
        { mailSendRecipientPreview: preview }
      : { mailSendJob: job },
    errors,
  }));

const FIELD =
  'createMailSendJob(input: { mailTemplateId: "t1", audience: { base: hasSubscription, subscriptionState: active } }) { id }';
const SEND = `mutation { ${FIELD} }`;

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
) => refuseMailSend({ schema, source, variables, confirm, lookup: look });

describe('mails to many people', () => {
  it('are refused without confirm, with the number to tell the person and how to send them', async () => {
    const look = lookup();
    const refusal = await refuse(SEND, { look });

    expect(refusal).toMatch(
      /^Nothing was sent\. This sends 10 mails to 9 people\./
    );
    expect(refusal).toMatch(
      /Tell the person this number and wait for their yes, then call this tool again with the same query and confirm: 10/
    );
    expect(look).toHaveBeenCalledWith(
      expect.stringContaining('mailSendRecipientPreview'),
      { audience: { base: 'hasSubscription', subscriptionState: 'active' } }
    );
  });

  it('go out with confirm set to that number', async () => {
    expect(await refuse(SEND, { confirm: 10 })).toBeUndefined();
  });

  it('are refused with another number, saying which one is right', async () => {
    expect(await refuse(SEND, { confirm: 9 })).toMatch(
      /^Nothing was sent: confirm is 9, but this sends 10 mails to 9 people\..*confirm: 10/
    );
  });

  it('say that a newsletter does not go out this way', async () => {
    expect(await refuse(SEND)).toMatch(
      /newsletter .*Mailchimp.*publishNewsletterCampaign/i
    );
  });

  it('are counted the same from variables, an alias or a fragment', async () => {
    for (const [source, variables] of [
      [
        'mutation($input: MailSendJobInput!) { createMailSendJob(input: $input) { id } }',
        {
          input: {
            mailTemplateId: 't1',
            audience: { base: 'hasSubscription', subscriptionState: 'active' },
          },
        },
      ],
      [`mutation { renameMe: ${FIELD} }`, {}],
      [`mutation { ...Send } fragment Send on Mutation { ${FIELD} }`, {}],
      [`mutation { ... on Mutation { ${FIELD} } }`, {}],
    ] as const) {
      const look = lookup();

      expect(await refuse(source, { variables, look })).toMatch(
        /This sends 10 mails to 9 people/
      );
      expect(look.mock.calls[0][1]).toEqual({
        audience: { base: 'hasSubscription', subscriptionState: 'active' },
      });
    }
  });

  it('are counted when a variable takes the type ID, which runs as a String here', async () => {
    const look = lookup();

    expect(
      await refuse(
        'mutation($t: ID!) { createMailSendJob(input: { mailTemplateId: $t, audience: { base: hasSubscription, subscriptionState: active } }) { id } }',
        { variables: { t: 't1' }, look }
      )
    ).toMatch(/^Nothing was sent\. This sends 10 mails to 9 people\./);
    expect(
      await refuse('mutation($id: ID!) { resumeMailSendJob(id: $id) { id } }', {
        variables: { id: 'j1' },
        look: lookup({
          job: {
            channel: 'mail',
            totalCount: 5,
            sentCount: 0,
            failedCount: 0,
            sendingCount: 0,
          },
        }),
      })
    ).toMatch(/^Nothing was sent\. This sends 5 mails\./);
  });

  it('add up when one mutation sends twice', async () => {
    expect(await refuse(`mutation { a: ${FIELD} b: ${FIELD} }`)).toMatch(
      /This sends 20 mails to 18 people.*confirm: 20/
    );
  });

  it('count letters without the people who have no postal address', async () => {
    const look = lookup();
    const refusal = await refuse(
      'mutation { createMailSendJob(input: { mailTemplateId: "t1", channel: letter, audience: { base: allUsers } }) { id } }',
      { look }
    );

    expect(refusal).toMatch(
      /This sends 7 letters to 7 people\. 3 people without a postal address get none\./
    );
    expect(refusal).toContain('confirm: 7');
    expect(look.mock.calls[0][1]).toEqual({
      audience: { base: 'allUsers' },
      channel: 'letter',
    });
  });

  it('count what a resumed send still sends', async () => {
    const job = {
      channel: 'mail',
      totalCount: 50,
      sentCount: 30,
      failedCount: 5,
      sendingCount: 2,
    };
    const look = lookup({ job });

    expect(
      await refuse('mutation { resumeMailSendJob(id: "j1") { id } }', { look })
    ).toMatch(/This sends 13 mails\..*confirm: 13/);
    expect(look.mock.calls[0][1]).toEqual({ id: 'j1' });
    expect(
      await refuse(
        'mutation { resumeMailSendJob(id: "j1", retryUnfinished: true) { id } }',
        { look: lookup({ job }) }
      )
    ).toMatch(/This sends 20 mails\..*confirm: 20/);
    expect(
      await refuse('mutation { resumeMailSendJob(id: "j1") { id } }', {
        look: lookup({ job }),
        confirm: 13,
      })
    ).toBeUndefined();
  });

  it('let one mail to one person through, but not several in one call', async () => {
    const one =
      'mutation { sendMailTemplateToUser(templateId: "t1", userId: "u1") { id } }';
    const look = lookup();

    expect(await refuse(one, { look })).toBeUndefined();
    expect(look).not.toHaveBeenCalled();
    expect(
      await refuse(
        'mutation { a: sendMailTemplateToUser(templateId: "t1", userId: "u1") { id } b: sendMailTemplateToUser(templateId: "t1", userId: "u2") { id } }'
      )
    ).toMatch(/This sends 2 mails to 2 people.*confirm: 2/);
  });

  it('leave other mutations and broken documents to the executor', async () => {
    const look = lookup();

    for (const source of [
      'mutation { cancelMailSendJob(id: "j1") { id } }',
      'mutation { createMailSendJob(',
      'mutation { createMailSendJob(input: { audience: { base: allUsers } }) { id } }',
      'mutation($input: MailSendJobInput!) { createMailSendJob(input: $input) { id } }',
      'query { mailSendJobs { totalCount } }',
    ]) {
      expect(await refuse(source, { look })).toBeUndefined();
    }

    expect(look).not.toHaveBeenCalled();
  });

  it('are counted when another send in the same call fails on its arguments', async () => {
    const source = `mutation($none: String = "j1") { ${FIELD} b: resumeMailSendJob(id: $none) { id } }`;

    expect(validate(schema, parse(source))).toEqual([]);
    expect(await refuse(source, { variables: { none: null } })).toMatch(
      /^Nothing was sent\. This sends 10 mails to 9 people\..*confirm: 10/
    );
  });

  it('are refused when the recipients cannot be counted', async () => {
    expect(
      await refuse(SEND, {
        look: lookup({ errors: [{ message: 'Forbidden: no permission' }] }),
      })
    ).toBe(
      'Nothing was sent: the recipients could not be counted. Forbidden: no permission'
    );
  });

  it('are not how a newsletter goes out, says the API as well', () => {
    expect(
      schema.getMutationType()?.getFields()['createMailSendJob'].description
    ).toMatch(
      /^Start a background job that begins at once to send a mail template to We\.Publish accounts: every recipient of the audience\. Not for a newsletter: it goes to its subscribers from Mailchimp \(publishNewsletterCampaign saves it there as a draft\)\./
    );
  });

  describe.each([true, false])('with personal data %s', personalData => {
    const dangerous = filterSchema(schema, {
      writeEnabled: true,
      dangerous: true,
      personalData,
    });

    it.each(COUNTING)('can count with %s', document => {
      expect(
        validate(dangerous, parse(document)).map(({ message }) => message)
      ).toEqual([]);
    });
  });
});
