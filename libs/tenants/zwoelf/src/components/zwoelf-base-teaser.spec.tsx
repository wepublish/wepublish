import { screen } from '@testing-library/react';
import { TeaserPreTitleWrapper } from '@wepublish/block-content/website';
import {
  mockArticle,
  mockArticleRevision,
  mockArticleTeaser,
  mockFlexAlignment,
  renderWithProviders,
} from '@wepublish/mocks/website';

import { zwoelfTenant } from '../zwoelf-tenant';
import { ZwoelfBaseTeaser } from './zwoelf-base-teaser';

const publishedAt = '2024-03-15T12:00:00.000Z';

describe('ZwoelfBaseTeaser', () => {
  it('hides when the article was published', () => {
    renderWithProviders(
      <ZwoelfBaseTeaser
        teaser={mockArticleTeaser({
          title: 'Das Magazin für Fussballkultur',
          article: mockArticle({
            publishedAt,
            latest: mockArticleRevision({ publishedAt, blocks: [] }),
          }),
        })}
        alignment={mockFlexAlignment()}
        index={0}
        blockStyle={null}
      />,
      { tenant: zwoelfTenant }
    );

    const date = screen.getByText(
      zwoelfTenant.builder.date?.format?.(new Date(publishedAt), false) ?? ''
    );

    expect(
      screen.getByRole('heading', { name: 'Das Magazin für Fussballkultur' })
    ).toBeVisible();
    expect(date).not.toBeVisible();
  });

  // The look of the site: every teaser carries the accent line with its tab,
  // also one without a pre-title — the shared teaser draws a black line there.
  it('draws the accent line on a teaser without a pre-title', () => {
    const { container } = renderWithProviders(
      <ZwoelfBaseTeaser
        teaser={mockArticleTeaser({
          title: 'ZWÖLF #117',
          preTitle: null,
          article: mockArticle({
            tags: [],
            latest: mockArticleRevision({ preTitle: null, blocks: [] }),
          }),
        })}
        alignment={mockFlexAlignment()}
        index={0}
        blockStyle={null}
      />,
      { tenant: zwoelfTenant }
    );

    const line = container.querySelector(`${TeaserPreTitleWrapper}`);

    expect(line).toBeInTheDocument();
    expect(line?.firstElementChild).toBeEmptyDOMElement();
  });

  it('keeps the pre-title of a teaser that has one', () => {
    renderWithProviders(
      <ZwoelfBaseTeaser
        teaser={mockArticleTeaser({ title: 'Titel', preTitle: 'Interview' })}
        alignment={mockFlexAlignment()}
        index={0}
        blockStyle={null}
      />,
      { tenant: zwoelfTenant }
    );

    expect(screen.getByText('Interview')).toBeVisible();
  });
});
