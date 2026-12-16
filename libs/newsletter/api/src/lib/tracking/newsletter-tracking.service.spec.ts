import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { givenCampaign, givenDelivery, givenUser } from '../send/send.fixtures';
import {
  HONEYPOT_POSITION,
  NewsletterTokens,
} from '../tokens/newsletter-token';
import { NewsletterTrackingService } from './newsletter-tracking.service';

const MINUTE = 60_000;
const READER = {
  method: 'GET',
  ip: '85.1.2.3',
  userAgent: 'Mozilla/5.0 (Macintosh) Thunderbird/128.0',
};

describe('NewsletterTrackingService (database)', () => {
  let db: TestDatabase;
  let tokens: NewsletterTokens;
  let queues: { addEvidence: ReturnType<typeof vi.fn> };
  let recorder: { recordUserSignals: ReturnType<typeof vi.fn> };
  let service: NewsletterTrackingService;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    tokens = new NewsletterTokens(new Map([[1, Buffer.from('k'.repeat(32))]]));
    queues = { addEvidence: vi.fn(async () => undefined) };
    recorder = { recordUserSignals: vi.fn(async () => undefined) };
    service = new NewsletterTrackingService(
      db.prisma,
      queues as unknown as NewsletterQueues,
      tokens,
      recorder as never
    );
  });

  const sentDelivery = async (
    sentAgoMs = 10 * MINUTE,
    data: Parameters<typeof givenDelivery>[3] = {},
    campaign: Parameters<typeof givenCampaign>[1] = {}
  ) => {
    const { id: campaignId } = await givenCampaign(db.prisma, {
      sendStatus: 'sending',
      ...campaign,
    });
    const user = await givenUser(db.prisma);

    return givenDelivery(db.prisma, campaignId, user.id, {
      email: user.email.toLowerCase(),
      state: 'sent',
      sentAt: new Date(Date.now() - sentAgoMs),
      ...data,
    });
  };

  const open = (id: string, request = READER) =>
    service.open(tokens.sign({ kind: 'open', id }), request);
  const click = (id: string, link: number, request = READER) =>
    service.click(tokens.sign({ kind: 'click', id, link }), request);

  const deliveryOf = (id: string) =>
    db.prisma.newsletterDelivery.findUniqueOrThrow({ where: { id } });
  const eventsOf = (deliveryId: string) =>
    db.prisma.newsletterEvent.findMany({
      where: { deliveryId },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });

  it('records a human open with a shortened address, and derives the counters', async () => {
    const delivery = await sentDelivery();

    await open(delivery.id);
    await open(delivery.id);

    expect(await eventsOf(delivery.id)).toEqual([
      expect.objectContaining({
        type: 'open',
        verdict: 'likelyHuman',
        reasons: [],
        ipPrefix: '85.1.2.0/24',
        userAgent: READER.userAgent,
      }),
      expect.objectContaining({ type: 'open', verdict: 'likelyHuman' }),
    ]);
    const row = await deliveryOf(delivery.id);
    expect(row).toMatchObject({
      openCount: 2,
      clickCount: 0,
      firstClickAt: null,
    });
    expect(row.firstOpenAt).toBeInstanceOf(Date);
    expect(row.firstHumanOpenAt).toEqual(row.firstOpenAt);
    expect(queues.addEvidence).not.toHaveBeenCalled();
  });

  it('counts a machine open as an open, but not as a human one', async () => {
    const delivery = await sentDelivery(5_000);

    await open(delivery.id);

    const row = await deliveryOf(delivery.id);
    expect(row.firstOpenAt).toBeInstanceOf(Date);
    expect(row).toMatchObject({ firstHumanOpenAt: null, openCount: 0 });
    expect((await eventsOf(delivery.id))[0]).toMatchObject({
      verdict: 'scanner',
      reasons: ['too-soon'],
    });
  });

  it('counts a human click, the open it implies, and queues the delayed evidence', async () => {
    const delivery = await sentDelivery();

    await click(delivery.id, 1);

    const row = await deliveryOf(delivery.id);
    expect(row).toMatchObject({ clickCount: 1, openCount: 0 });
    expect(row.firstClickAt).toBeInstanceOf(Date);
    expect(row.firstHumanOpenAt).toEqual(row.firstClickAt);
    expect(row.firstOpenAt).toEqual(row.firstClickAt);
    expect(queues.addEvidence).toHaveBeenCalledWith(delivery.id);
  });

  it('a HEAD request is recorded as a scanner and queues no evidence', async () => {
    const delivery = await sentDelivery();

    await click(delivery.id, 1, { ...READER, method: 'HEAD' });

    expect(await deliveryOf(delivery.id)).toMatchObject({
      clickCount: 0,
      firstClickAt: null,
    });
    expect(queues.addEvidence).not.toHaveBeenCalled();
  });

  it('the honeypot turns the hits of the minute before into scanner ones and takes their counts back', async () => {
    const delivery = await sentDelivery();

    await open(delivery.id);
    await click(delivery.id, 1);
    await click(delivery.id, HONEYPOT_POSITION);
    await click(delivery.id, 2);

    const events = await eventsOf(delivery.id);
    expect(events.map(event => [event.verdict, event.reasons])).toEqual([
      ['scanner', ['honeypot-burst']],
      ['scanner', ['honeypot-burst']],
      ['scanner', ['honeypot']],
      ['scanner', ['honeypot-burst']],
    ]);
    expect(events[2].linkPosition).toBe(HONEYPOT_POSITION);
    expect(await deliveryOf(delivery.id)).toMatchObject({
      openCount: 0,
      clickCount: 0,
      firstHumanOpenAt: null,
      firstClickAt: null,
    });
  });

  it('three different links arriving together are a scanner: the hits wait for each other', async () => {
    const delivery = await sentDelivery();

    await Promise.all([1, 2, 3].map(link => click(delivery.id, link)));

    const events = await eventsOf(delivery.id);
    expect(events).toHaveLength(3);
    expect(events.every(event => event.verdict === 'scanner')).toBe(true);
    expect(await deliveryOf(delivery.id)).toMatchObject({
      clickCount: 0,
      firstClickAt: null,
    });
  });

  it('a hit on a row whose send went unanswered shows the mail arrived', async () => {
    const delivery = await sentDelivery(10 * MINUTE, { state: 'unknown' });

    await open(delivery.id);

    expect((await deliveryOf(delivery.id)).state).toBe('sent');
  });

  it('records nothing after the roll-up, nor for a bad token or the wrong kind', async () => {
    const rolledUp = await sentDelivery(
      10 * MINUTE,
      {},
      { rolledUpAt: new Date() }
    );
    const other = await sentDelivery();

    await open(rolledUp.id);
    await service.open('not-a-token', READER);
    await service.open(
      tokens.sign({ kind: 'click', id: other.id, link: 1 }),
      READER
    );
    await service.click(tokens.sign({ kind: 'open', id: other.id }), READER);
    await service.open(
      tokens.sign({ kind: 'open', id: '01a27708-0000-7000-8000-000000000000' }),
      READER
    );

    expect(await eventsOf(rolledUp.id)).toEqual([]);
    expect(await eventsOf(other.id)).toEqual([]);
    expect((await deliveryOf(rolledUp.id)).openCount).toBe(0);
  });

  it('records the clicked evidence only while a human click remains', async () => {
    const human = await sentDelivery();
    const scanned = await sentDelivery();
    await click(human.id, 1);
    await click(scanned.id, 1);
    await click(scanned.id, HONEYPOT_POSITION);

    await expect(service.recordClickEvidence(human.id)).resolves.toBe(true);
    await expect(service.recordClickEvidence(scanned.id)).resolves.toBe(false);

    const row = await deliveryOf(human.id);
    expect(recorder.recordUserSignals).toHaveBeenCalledTimes(1);
    expect(recorder.recordUserSignals).toHaveBeenCalledWith({
      userId: human.userId,
      email: human.email,
      signals: [
        {
          type: 'clicked',
          providerEventId: `newsletter:${human.id}:clicked`,
          occurredAt: row.firstClickAt,
        },
      ],
      source: 'newsletter',
    });
  });
});
