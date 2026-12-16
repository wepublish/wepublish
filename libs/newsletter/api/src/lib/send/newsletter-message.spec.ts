import { NewsletterTokens } from '../tokens/newsletter-token';
import { compileCampaignHtml, plainTemplate } from './compile-campaign';
import { MergeScopeSnapshot } from './merge-scope';
import { buildNewsletterMail } from './newsletter-message';
import { snapshotTemplates } from './newsletter-snapshot.service';

const CAMPAIGN_ID = '0190f5a2-b3c4-4d5e-8f6a-000000000001';
const DELIVERY_ID = '0190f5a2-b3c4-4d5e-8f6a-000000000101';
const LIST_ID = '0190f5a2-b3c4-4d5e-8f6a-7b8c9d0e1f2a';
const tokens = new NewsletterTokens(
  new Map([[1, Buffer.from('k'.repeat(32))]])
);

const scope: MergeScopeSnapshot = {
  definitions: [
    { tag: 'FNAME', expression: 'user.firstName', fallback: 'Leserin' },
  ],
  sender: {
    fromName: 'Redaktion «Bund»',
    fromAddress: 'news@example.ch',
    replyToAddress: 'leserdienst@example.ch',
    organisationName: 'Verlag AG',
    postalAddress: 'Hauptgasse 1\n3000 Bern',
    phone: null,
  },
  list: {
    id: LIST_ID,
    name: 'Morgenpost',
    slug: 'morgenpost',
    description: null,
  },
  lists: [{ id: LIST_ID, interest: null }],
  websiteUrl: 'https://example.ch',
  trackingBaseUrl: 'https://nl.example.ch',
};

const compiled = (trackOpens: boolean, trackClicks: boolean) => {
  const issue = compileCampaignHtml(
    '<html><body><p>Hallo *|FNAME|*</p><a href="https://example.ch/a/eins">Eins</a><a href="*|UNSUB|*">Abmelden</a></body></html>',
    {
      websiteUrl: 'https://example.ch',
      utmCampaign: null,
      trackOpens,
      trackClicks,
    }
  );

  return {
    templates: snapshotTemplates({
      subject: 'Neu für *|FNAME|*',
      html: issue.html,
      text: plainTemplate(issue.html),
    }),
    links: new Map(issue.links.map(link => [link.position, link.url])),
  };
};

const base = (trackOpens = true, trackClicks = true) => ({
  ...compiled(trackOpens, trackClicks),
  scope,
  campaignId: CAMPAIGN_ID,
  email: 'jana@example.ch',
  values: { FNAME: 'Jana' },
  listIds: new Set([LIST_ID]),
  tokens,
  medium: 'bund',
  trackOpens,
  trackClicks,
  now: new Date('2026-12-15T10:00:00Z'),
});

/** The header block, unfolded, with the names lowercased. */
const headersOf = (raw: Buffer) =>
  raw
    .toString('utf8')
    .split('\r\n\r\n')[0]
    .replace(/\r\n\s+/g, ' ')
    .replace(/^([\w-]+):/gm, name => name.toLowerCase());

const header = (line: string) =>
  line.replace(/^([\w-]+):/, name => name.toLowerCase());

describe('buildNewsletterMail', () => {
  it('builds a personal mail with the headers of §6.4', async () => {
    const mail = await buildNewsletterMail({
      ...base(),
      delivery: { id: DELIVERY_ID },
    });
    const headers = headersOf(mail.raw);
    const unsubscribe = tokens.sign({ kind: 'unsubscribe', id: DELIVERY_ID });

    expect(mail.envelope).toEqual({
      from: 'news@example.ch',
      to: 'jana@example.ch',
    });
    expect(mail.messageId).toBe(`<${DELIVERY_ID}@example.ch>`);
    expect(mail.subject).toBe('Neu für Jana');
    expect(headers).toContain(
      header(`Message-ID: <${DELIVERY_ID}@example.ch>`)
    );
    expect(headers).toContain(header('Reply-To: leserdienst@example.ch'));
    expect(headers).toContain(
      header(`List-Unsubscribe: <https://nl.example.ch/nl/u/${unsubscribe}>`)
    );
    expect(headers).toContain(
      header('List-Unsubscribe-Post: List-Unsubscribe=One-Click')
    );
    expect(headers).toContain(
      header('List-Id: Morgenpost <morgenpost.example.ch>')
    );
    expect(headers).toContain(
      header(`Feedback-ID: ${CAMPAIGN_ID}:morgenpost:bund:wepublish`)
    );
    expect(headers).toContain(header(`X-Mailin-custom: ${DELIVERY_ID}`));

    expect(mail.html).toContain('Hallo Jana');
    expect(mail.html).toContain(
      `href="https://example.ch/newsletter/unsubscribe/${unsubscribe}"`
    );
    expect(mail.html).toMatch(
      /href="https:\/\/nl\.example\.ch\/nl\/c\/[\w-]{40}"/
    );
    expect(mail.html).toMatch(
      /<img src="https:\/\/nl\.example\.ch\/nl\/o\/[\w-]{40}"/
    );
    expect(mail.html).toContain('aria-hidden="true"');
    expect(mail.text).toMatch(
      /Eins \[https:\/\/nl\.example\.ch\/nl\/c\/[\w-]{40}\]/
    );
  });

  it('links the stored URLs, with neither pixel nor honeypot, when nothing is tracked', async () => {
    const mail = await buildNewsletterMail({
      ...base(false, false),
      delivery: { id: DELIVERY_ID },
    });

    expect(mail.html).toContain('href="https://example.ch/a/eins"');
    expect(mail.html).not.toContain('/nl/o/');
    expect(mail.html).not.toContain('/nl/c/');
    expect(mail.text).toContain('Eins [https://example.ch/a/eins]');
  });

  it('builds a test mail: test unsubscribe, untracked links, «[Test]», no Feedback-ID', async () => {
    const mail = await buildNewsletterMail({ ...base(), delivery: null });
    const headers = headersOf(mail.raw);

    expect(mail.subject).toBe('[Test] Neu für Jana');
    expect(headers).toContain(
      header('List-Unsubscribe: <https://nl.example.ch/nl/test-unsubscribe>')
    );
    expect(headers).not.toContain('feedback-id');
    expect(headers).not.toContain('x-mailin-custom');
    expect(mail.html).toContain(
      'href="https://example.ch/newsletter/unsubscribe/test"'
    );
    expect(mail.html).toContain('href="https://example.ch/a/eins"');
    expect(mail.html).not.toContain('/nl/o/');
    expect(mail.messageId).toMatch(/^<test-[\w-]+@example\.ch>$/);
  });

  it('keeps a header-breaking value out of the subject', async () => {
    const mail = await buildNewsletterMail({
      ...base(),
      values: { FNAME: 'Jana\r\nBcc: alle@example.ch' },
      delivery: { id: DELIVERY_ID },
    });

    expect(mail.subject).toBe('Neu für JanaBcc: alle@example.ch');
    expect(headersOf(mail.raw)).not.toMatch(/^bcc:/m);
  });
});
