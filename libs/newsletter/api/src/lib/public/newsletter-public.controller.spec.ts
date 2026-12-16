import { URLAdapter } from '@wepublish/nest-modules';
import { NewsletterTrackingService } from '../tracking/newsletter-tracking.service';
import { NewsletterPublicController } from './newsletter-public.controller';
import { NewsletterHitService } from './newsletter-hit.service';
import { NewsletterUnsubscribeService } from './newsletter-unsubscribe.service';

const setup = (result: { listName: string } | null = { listName: 'Post' }) => {
  const unsubscribe = { unsubscribe: vi.fn(async () => result) };
  const hits = {
    clickTarget: vi.fn(async () => 'https://example.ch/a/eins'),
  };
  const tracking = {
    logger: { warn: vi.fn() },
    open: vi.fn(async () => undefined),
    click: vi.fn(async () => undefined),
    safely: NewsletterTrackingService.prototype.safely,
  };
  const controller = new NewsletterPublicController(
    unsubscribe as unknown as NewsletterUnsubscribeService,
    hits as unknown as NewsletterHitService,
    tracking as unknown as NewsletterTrackingService,
    new URLAdapter('https://example.ch/')
  );
  const res = {
    status: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    redirect: vi.fn(),
  };

  return { controller, unsubscribe, hits, tracking, res };
};

const REQ = {
  method: 'GET',
  headers: { 'user-agent': 'Thunderbird/128.0', 'x-forwarded-for': '85.1.2.3' },
  socket: { remoteAddress: '10.0.0.1' },
};
const HIT = { method: 'GET', ip: '85.1.2.3', userAgent: 'Thunderbird/128.0' };

describe('NewsletterPublicController', () => {
  it('unsubscribes on the one-click POST and answers 200 with no page', async () => {
    const { controller, unsubscribe, res } = setup();

    await controller.oneClick('token-1', res as never);

    expect(unsubscribe.unsubscribe).toHaveBeenCalledWith('token-1');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.send).toHaveBeenCalledWith();
  });

  it('answers 404 to a one-click POST with a broken token', async () => {
    const { controller, res } = setup(null);

    await controller.oneClick('kaputt', res as never);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('never unsubscribes on a GET, and sends the browser to the website page', async () => {
    const { controller, unsubscribe, res } = setup();

    controller.unsubscribePage('a/b', res as never);

    expect(unsubscribe.unsubscribe).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      303,
      'https://example.ch/newsletter/unsubscribe/a%2Fb'
    );
  });

  it('answers the test mails’ one-click POST and changes nothing', () => {
    const { controller, unsubscribe, res } = setup();

    controller.testOneClick(res as never);

    expect(unsubscribe.unsubscribe).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('sends a browser that opens the test link to the website test page', () => {
    const { controller, res } = setup();

    controller.testUnsubscribePage(res as never);

    expect(res.redirect).toHaveBeenCalledWith(
      303,
      'https://example.ch/newsletter/unsubscribe/test'
    );
  });

  it('records a click, then redirects it to its stored link, uncached', async () => {
    const { controller, hits, tracking, res } = setup();

    await controller.click('click-token', REQ as never, res as never);

    expect(tracking.click).toHaveBeenCalledWith('click-token', HIT);
    expect(hits.clickTarget).toHaveBeenCalledWith('click-token');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.redirect).toHaveBeenCalledWith(302, 'https://example.ch/a/eins');
  });

  it('redirects and answers the pixel even when a hit cannot be recorded', async () => {
    const { controller, tracking, res } = setup();
    tracking.click.mockRejectedValue(new Error('database down'));
    tracking.open.mockRejectedValue(new Error('database down'));

    await controller.click('click-token', REQ as never, res as never);
    await controller.open('open-token', REQ as never, res as never);

    expect(res.redirect).toHaveBeenCalledWith(302, 'https://example.ch/a/eins');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(tracking.logger.warn).toHaveBeenCalledTimes(2);
  });

  it('records the open, then answers a transparent 43-byte GIF that no one caches', async () => {
    const { controller, tracking, res } = setup();

    await controller.open(
      'open-token',
      { ...REQ, method: 'HEAD' } as never,
      res as never
    );

    expect(tracking.open).toHaveBeenCalledWith('open-token', {
      ...HIT,
      method: 'HEAD',
    });
    const gif = res.send.mock.calls[0][0] as Buffer;
    expect(gif).toHaveLength(43);
    expect(gif.subarray(0, 6).toString('latin1')).toBe('GIF89a');
    expect(res.set).toHaveBeenCalledWith('Content-Type', 'image/gif');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store, private');
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
