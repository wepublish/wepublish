import { mockPage } from '@wepublish/mocks/website';
import { PageDocument } from '@wepublish/website/api';

import { Route as Mitmachen } from '../routes/mitmachen';

// The Head shim drops the SEO components' JSON-LD; a route with its own loader has to put it into <head>.
describe('/mitmachen', () => {
  it('puts the JSON-LD of the CMS page into <head>', () => {
    const readQuery = vi.fn().mockReturnValue({ page: mockPage() });
    const head = (
      Mitmachen.options as { head?: (ctx: object) => { scripts?: object[] } }
    ).head;

    expect(
      head?.({ match: { context: { apolloClient: { readQuery } } } })?.scripts
    ).toEqual([expect.objectContaining({ type: 'application/ld+json' })]);
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: 'mitmachen' },
    });
  });
});
