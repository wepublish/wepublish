import { Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import type { IncomingMessage } from 'node:http';
import { Public } from '@wepublish/authentication/api';
import { URLAdapter } from '@wepublish/nest-modules';
import { newsletterPages } from '../send/merge-scope';
import { hitRequestOf } from '../tracking/hit-request';
import { NewsletterTrackingService } from '../tracking/newsletter-tracking.service';
import { NewsletterHitService } from './newsletter-hit.service';
import { NewsletterUnsubscribeService } from './newsletter-unsubscribe.service';

/** A transparent 1×1 GIF, 43 bytes. */
const PIXEL = Buffer.from(
  'R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==',
  'base64'
);

/**
 * The newsletter's public endpoints that no reader looks at (P5, §6.5). The
 * pages readers do see live on the tenant website.
 *
 * Status and headers go on the raw response: the API runs on
 * `@nestjs/platform-node`, which has no `req.res` (gotchas-api).
 */
@Controller('nl')
export class NewsletterPublicController {
  constructor(
    private unsubscribe: NewsletterUnsubscribeService,
    private hits: NewsletterHitService,
    private tracking: NewsletterTrackingService,
    private urls: URLAdapter
  ) {}

  private pages() {
    return newsletterPages(this.urls.getWebsiteUrl());
  }

  /** The RFC 8058 one-click target named in `List-Unsubscribe`. */
  @Public()
  @Post('u/:token')
  async oneClick(@Param('token') token: string, @Res() res: NodeResponse) {
    const result = await this.unsubscribe.unsubscribe(token);

    res
      .status(result ? 200 : 404)
      .set('Cache-Control', 'no-store')
      .send();
  }

  /**
   * A mail client that opens the header's URL in a browser lands on the
   * website's page. A GET never unsubscribes: mail scanners open every link.
   */
  @Public()
  @Get('u/:token')
  unsubscribePage(@Param('token') token: string, @Res() res: NodeResponse) {
    res.redirect(303, this.pages().unsubscribe(encodeURIComponent(token)));
  }

  /** The one-click target of test mails (P4): changes nothing. */
  @Public()
  @Post('test-unsubscribe')
  testOneClick(@Res() res: NodeResponse) {
    res.status(200).set('Cache-Control', 'no-store').send();
  }

  @Public()
  @Get('test-unsubscribe')
  testUnsubscribePage(@Res() res: NodeResponse) {
    res.redirect(303, this.pages().testUnsubscribe);
  }

  /**
   * The click redirect: only to a stored link, else to the website. A GET
   * route answers HEAD too (platform-node), which the classifier needs to see.
   */
  @Public()
  @Get('c/:token')
  async click(
    @Param('token') token: string,
    @Req() req: IncomingMessage,
    @Res() res: NodeResponse
  ) {
    const [target] = await Promise.all([
      this.hits.clickTarget(token),
      this.tracking.safely(() => this.tracking.click(token, hitRequestOf(req))),
    ]);

    res.set('Cache-Control', 'no-store');
    res.redirect(302, target);
  }

  /** The pixel. */
  @Public()
  @Get('o/:token')
  async open(
    @Param('token') token: string,
    @Req() req: IncomingMessage,
    @Res() res: NodeResponse
  ) {
    await this.tracking.safely(() =>
      this.tracking.open(token, hitRequestOf(req))
    );

    res
      .status(200)
      .set('Content-Type', 'image/gif')
      .set('Cache-Control', 'no-store, private')
      .send(PIXEL);
  }
}
