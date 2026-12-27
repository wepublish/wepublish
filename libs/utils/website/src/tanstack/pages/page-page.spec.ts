import { CombinedGraphQLErrors } from '@apollo/client';

import { contentCacheHeaders } from '../content-cache-control';
import { pageCacheResult } from './page-page';

const notFound = new CombinedGraphQLErrors({
  data: null,
  errors: [
    { message: 'Page with slug  was not found.', extensions: { status: 404 } },
  ],
});

describe('pageCacheResult', () => {
  it('keeps the page window for a home page the CMS lacks, as pages/index.tsx never answered notFound', () => {
    const { data, error } = pageCacheResult(
      { data: null, error: notFound },
      { slug: '' }
    );

    expect(contentCacheHeaders(data, error)).toMatchObject({
      'cache-control': 'public, max-age=59, s-maxage=59, stale-if-error=86400',
      'x-page-cache-revalidate': '60',
    });
  });

  it.each([{ slug: 'impressum' }, { id: 'abc' }])(
    'leaves the 404 of a page route alone (%o)',
    identifier => {
      const page = { data: null, error: notFound };

      expect(pageCacheResult(page, identifier)).toBe(page);
    }
  );

  it('leaves a home page the CMS has alone', () => {
    const page = { data: { page: { id: '1' } }, error: undefined };

    expect(pageCacheResult(page, { slug: '' })).toBe(page);
  });
});
