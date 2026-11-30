import { screen, within } from '@testing-library/react';
import {
  applyTenantTranslations,
  mockArticle,
  mockArticleRevision,
  mockAuthor,
  mockAuthorLink,
  mockImage,
  renderWithProviders,
  resetTranslations,
} from '@wepublish/mocks/website';
import { FullAuthorFragment } from '@wepublish/website/api';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepAuthorPage } from './author-page';

const author = mockAuthor({
  name: 'Stephan Agnolazza',
  jobTitle: 'Senior Advisor, Vaduz',
  image: mockImage({ title: 'Porträt Stephan Agnolazza' }),
  bio: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'In Zeiten von Sparrunden.' }],
      },
    ],
  } as FullAuthorFragment['bio'],
  links: [
    mockAuthorLink({ title: 'LinkedIn', url: 'https://linkedin.com/in/sa' }),
    mockAuthorLink({
      title: 'stephanagnolazza.com',
      url: 'https://stephanagnolazza.com',
    }),
    mockAuthorLink({ title: 'E-Mail', url: 'mailto:sa@wepublish.ch' }),
  ],
});

const articles = (count: number, locale: string) =>
  Array.from({ length: count }, (_, index) =>
    mockArticle({
      slug: `beitrag-${index + 1}-${locale}`,
      url: `https://wepublish.ch/a/beitrag-${index + 1}-${locale}`,
      latest: mockArticleRevision({
        blocks: [],
        title: `Beitrag ${index + 1} (${locale})`,
      }),
    })
  );

// The API returns one page of the articles in the current language and how many there are
const renderAuthorPage = ({
  page,
  authorArticles = articles(9, 'de'),
  articleCount = 11,
}: {
  page?: number;
  authorArticles?: ReturnType<typeof articles>;
  articleCount?: number;
} = {}) =>
  renderWithProviders(
    <WepAuthorPage
      author={author}
      articles={authorArticles}
      articleCount={articleCount}
      page={page}
      onPageChange={() => undefined}
    />,
    { tenant: wepublishSiteTenant, router: { locale: 'de' } }
  );

describe('author page', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  it('opens with the job title above the name', () => {
    renderAuthorPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Stephan Agnolazza' })
    ).toBeInTheDocument();
    expect(screen.getByText('Senior Advisor, Vaduz')).toBeInTheDocument();
  });

  it('shows the portrait and the bio', () => {
    renderAuthorPage();

    expect(screen.getByText('In Zeiten von Sparrunden.')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Porträt Stephan Agnolazza' })
    ).toBeInTheDocument();
  });

  it('shows every link as a button with its title', () => {
    renderAuthorPage();

    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
      'href',
      'https://linkedin.com/in/sa'
    );
    expect(
      screen.getByRole('link', { name: 'stephanagnolazza.com' })
    ).toHaveAttribute('href', 'https://stephanagnolazza.com');
  });

  it('opens the links in a new tab, an e-mail link not', () => {
    renderAuthorPage();

    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
      'target',
      '_blank'
    );
    expect(screen.getByRole('link', { name: 'E-Mail' })).toHaveAttribute(
      'href',
      'mailto:sa@wepublish.ch'
    );
    expect(screen.getByRole('link', { name: 'E-Mail' })).not.toHaveAttribute(
      'target'
    );
  });

  it('shows the links as buttons that cut a long label off', () => {
    renderAuthorPage();

    const link = screen.getByRole('link', { name: 'stephanagnolazza.com' });
    const label = within(link).getByText('stephanagnolazza.com');

    expect(link).toHaveClass('MuiButton-tertiary');
    expect(label.tagName).toBe('SPAN');
    expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
  });

  // The test viewport is 1024px wide: the md sizes of the design
  it('sets the titles of the articles in the size of H3', () => {
    renderAuthorPage();

    expect(
      getComputedStyle(
        screen.getByRole('heading', { level: 3, name: 'Beitrag 1 (de)' })
      ).fontSize
    ).toBe('26px');
  });

  it('lists the articles of the page below a title', () => {
    renderAuthorPage();

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Beiträge von Stephan Agnolazza',
      })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(9);
  });

  it('shows the rest on the next page', () => {
    renderAuthorPage({ page: 2, authorArticles: articles(11, 'de').slice(9) });

    expect(
      screen.getAllByRole('article').map(article => article.textContent)
    ).toEqual([
      expect.stringContaining('Beitrag 10 (de)'),
      expect.stringContaining('Beitrag 11 (de)'),
    ]);
    expect(
      screen.getByRole('navigation', { name: /pagination/i })
    ).toBeInTheDocument();
  });

  it('shows no pages for up to nine articles', () => {
    renderAuthorPage({ articleCount: 9 });

    expect(
      screen.queryByRole('navigation', { name: /pagination/i })
    ).not.toBeInTheDocument();
  });

  it('leaves out the articles without any in the current language', () => {
    renderAuthorPage({ authorArticles: [], articleCount: 0 });

    expect(
      screen.queryByRole('heading', { name: /Beiträge von/ })
    ).not.toBeInTheDocument();
  });
});
