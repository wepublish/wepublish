import { CatchUpScheduler, NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import {
  WebsiteLayoutSignal,
  WebsitePathsSignal,
} from '@wepublish/website-revalidation/api';
import { PublicContentCacheInvalidator } from './public-content-cache-invalidator';
import {
  PUBLIC_COMMENTS_NAMESPACE,
  PUBLIC_CONTENT_NAMESPACE,
} from './public-content-namespaces';

describe('PublicContentCacheInvalidator resets in a row', () => {
  let log: { namespace: string; silent: boolean; at: number }[];
  let catchUp: CatchUpScheduler;
  let invalidator: PublicContentCacheInvalidator;

  const resetsOf = (namespace: string) =>
    log.filter(entry => entry.namespace === namespace);
  const timesOf = (namespace: string) =>
    resetsOf(namespace).map(({ at }) => at);
  const silenceOf = (namespace: string) =>
    resetsOf(namespace).map(({ silent }) => silent);

  beforeEach(() => {
    vi.useFakeTimers();
    const start = Date.now();
    log = [];
    const reset = async (
      namespace: string,
      { silent = false }: { silent?: boolean } = {}
    ) => {
      log.push({ namespace, silent, at: Date.now() - start });
    };
    catchUp = new CatchUpScheduler();
    invalidator = new PublicContentCacheInvalidator(
      { reset } as unknown as NamespaceResets,
      { changed: vi.fn() } as unknown as WebsitePathsSignal,
      { changed: vi.fn() } as unknown as WebsiteLayoutSignal,
      catchUp
    );
  });

  afterEach(async () => {
    await invalidator.onModuleDestroy();
    catchUp.onModuleDestroy();
    vi.useRealTimers();
  });

  it('resets the anonymous answers at once and again once other replicas caught up', async () => {
    await invalidator.invalidate('articles');

    expect(resetsOf(PUBLIC_CONTENT_NAMESPACE)).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(3000);

    expect(timesOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([0, 3000]);
    expect(resetsOf('content:articles')).toHaveLength(1);
  });

  it('resets each namespace at most twice for 50 comments a moderator removes within a second', async () => {
    for (let index = 0; index < 50; index++) {
      await invalidator.invalidateComments(true, {
        id: `${index}`,
        slug: null,
      });
      await vi.advanceTimersByTimeAsync(20);
    }

    await vi.advanceTimersByTimeAsync(60_000);

    expect(resetsOf(PUBLIC_COMMENTS_NAMESPACE)).toHaveLength(2);
    expect(resetsOf(PUBLIC_CONTENT_NAMESPACE)).toHaveLength(2);
    expect(timesOf(PUBLIC_COMMENTS_NAMESPACE)).toEqual([0, 2000]);
    expect(timesOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([0, 3980]);
    expect(silenceOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([false, false]);
  });

  it('keeps resetting while writes go on: never closer than 2 s, each write within 5 s, the last one after other replicas caught up', async () => {
    const writes = Array.from({ length: 40 }, (_, index) => index * 500);

    for (let count = writes.length; count > 0; count--) {
      await invalidator.invalidate('articles');
      await vi.advanceTimersByTimeAsync(500);
    }

    await vi.advanceTimersByTimeAsync(60_000);

    const times = timesOf(PUBLIC_CONTENT_NAMESPACE);
    const gaps = times.slice(1).map((time, index) => time - times[index]);

    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2000);
    expect(
      writes.filter(
        write => !times.some(time => time >= write && time <= write + 5000)
      )
    ).toEqual([]);
    expect(times[times.length - 1]).toBeGreaterThanOrEqual(
      writes[writes.length - 1] + 3000
    );
    expect(times.length).toBeLessThanOrEqual(12);
    expect(resetsOf('content:articles')).toHaveLength(40);
  });

  it('resets again after other replicas caught up within 5 s of each write, before the website rebuilds its page again after 6 s', async () => {
    const writes = Array.from({ length: 40 }, (_, index) => index * 500);

    for (let count = writes.length; count > 0; count--) {
      await invalidator.invalidate('articles');
      await vi.advanceTimersByTimeAsync(500);
    }

    await vi.advanceTimersByTimeAsync(60_000);

    const times = timesOf(PUBLIC_CONTENT_NAMESPACE);

    expect(
      writes.filter(
        write =>
          !times.some(time => time >= write + 3000 && time <= write + 5000)
      )
    ).toEqual([]);
  });

  it('tells the websites with the merged reset when one of the merged writes would have', async () => {
    await invalidator.invalidateReaderComments(true);
    await invalidator.invalidate();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(silenceOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([true, false]);
  });

  it('stays silent when every merged write was silent', async () => {
    await invalidator.invalidateReaderComments(true);
    await invalidator.invalidateArticleAnswers({ id: '1', slug: 'one' });
    await vi.advanceTimersByTimeAsync(60_000);

    expect(silenceOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([true, true]);
  });

  it('resets at once again after two quiet seconds', async () => {
    await invalidator.invalidateComments();
    await vi.advanceTimersByTimeAsync(2000);
    await invalidator.invalidateComments();

    expect(timesOf(PUBLIC_COMMENTS_NAMESPACE)).toEqual([0, 2000]);
  });

  it('never holds back drafts or navigations, which the editor reads', async () => {
    await invalidator.invalidateDraft('articles');
    await invalidator.invalidateDraft('articles');
    await invalidator.invalidateNavigations();
    await invalidator.invalidateNavigations();

    expect(resetsOf('content:articles')).toHaveLength(2);
    expect(resetsOf('navigations')).toHaveLength(2);
  });

  it('resets what it still holds back when the API stops', async () => {
    await invalidator.invalidate();
    await vi.advanceTimersByTimeAsync(500);
    await invalidator.invalidateReaderComments(true);

    await invalidator.onModuleDestroy();
    catchUp.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(timesOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([0, 500]);
    expect(silenceOf(PUBLIC_CONTENT_NAMESPACE)).toEqual([false, false]);
    expect(timesOf(PUBLIC_COMMENTS_NAMESPACE)).toEqual([500]);
  });
});
