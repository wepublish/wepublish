import {
  mockArticle,
  mockArticleTeaser,
  mockCustomTeaser,
  mockPage,
  mockPageRevision,
  mockPageTeaser,
  mockTeaserGridBlock,
  mockTeaserListBlock,
} from '@wepublish/mocks/website';
import { FullBlockFragment, PageQuery } from '@wepublish/website/api';

import { frageDesTagesItemId } from './frage-des-tages-item';

const homeWith = (blocks: FullBlockFragment[]) =>
  mockPage({
    latest: mockPageRevision({ blocks }),
  }) as unknown as PageQuery['page'];

const fdtArticle = mockArticle({ id: 'fdt-article' });
const fdtPage = mockPage({
  id: 'fdt-page',
  latest: mockPageRevision({ blocks: [] }),
});

describe('frageDesTagesItemId', () => {
  it('is the article of the first teaser in the FrageDesTages block', () => {
    expect(
      frageDesTagesItemId(
        homeWith([
          mockTeaserListBlock({
            teasers: [mockArticleTeaser({ article: mockArticle() })],
          }),
          mockTeaserListBlock({
            blockStyle: 'FrageDesTages',
            teasers: [
              mockArticleTeaser({ article: fdtArticle }),
              mockArticleTeaser(),
            ],
          }),
        ])
      )
    ).toBe('fdt-article');
  });

  it('is the page of a page teaser, in a grid too', () => {
    expect(
      frageDesTagesItemId(
        homeWith([
          mockTeaserGridBlock({
            blockStyle: 'FrageDesTages',
            teasers: [mockPageTeaser({ page: fdtPage })],
          }),
        ])
      )
    ).toBe('fdt-page');
  });

  it('is nothing without a FrageDesTages block, teaser or linked content', () => {
    expect(frageDesTagesItemId(undefined)).toBeUndefined();
    expect(
      frageDesTagesItemId(homeWith([mockTeaserListBlock()]))
    ).toBeUndefined();
    expect(
      frageDesTagesItemId(
        homeWith([
          mockTeaserListBlock({ blockStyle: 'FrageDesTages', teasers: [] }),
        ])
      )
    ).toBeUndefined();
    expect(
      frageDesTagesItemId(
        homeWith([
          mockTeaserListBlock({
            blockStyle: 'FrageDesTages',
            teasers: [mockCustomTeaser()],
          }),
        ])
      )
    ).toBeUndefined();
  });
});
