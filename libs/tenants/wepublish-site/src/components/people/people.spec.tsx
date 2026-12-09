import { screen, within } from '@testing-library/react';
import {
  mockCustomTeaser,
  mockImage,
  mockTeaserSlotsBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { FullTeaserFragment } from '@wepublish/website/api';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { WepBaseTeaserSlots } from '../teaser-layouts/wep-base-teaser-slots';
import { isMailto, selectPersonLinks, selectPersonMail } from './people';

const ramona = mockCustomTeaser({
  title: 'Ramona Sprenger',
  preTitle: 'Co-Geschäftsführerin',
  lead: 'Ramona leitet We.Publish.\nSie wohnt in Bern.',
  contentUrl: 'https://wepublish.ch/author/ramona-sprenger',
  openInNewTab: false,
  image: mockImage({ title: 'Porträt Ramona Sprenger' }),
  properties: [
    { key: 'LinkedIn', value: 'https://linkedin.com/in/rs' },
    { key: 'Ort', value: 'Bern' },
    { key: 'E-Mail', value: 'mailto:ramona@wepublish.ch' },
  ] as Extract<
    FullTeaserFragment,
    { __typename: 'CustomTeaser' }
  >['properties'],
});

const karl = mockCustomTeaser({
  title: 'Karl Merkli',
  preTitle: 'Senior Developer',
  lead: null,
  contentUrl: null,
  image: null,
  properties: [],
});

const renderPeople = (blockStyle: string | null) =>
  renderWithProviders(
    <WepBaseTeaserSlots
      {...mockTeaserSlotsBlock({
        blockStyle,
        title: 'Stiftungsrat',
        teasers: [ramona, karl],
      })}
    />,
    { tenant: wepublishSiteTenant, router: { locale: 'de' } }
  );

const person = (name: string) => screen.getByRole('article', { name });

describe('people', () => {
  describe.each([WepBlockStyles.People, WepBlockStyles.PeopleList])(
    'with the block style %s',
    blockStyle => {
      it('shows the title of the block and one article per person', () => {
        renderPeople(blockStyle);

        expect(
          screen.getByRole('heading', { level: 2, name: 'Stiftungsrat' })
        ).toBeInTheDocument();
        expect(
          screen.getAllByRole('article').map(article => article.textContent)
        ).toEqual([
          expect.stringContaining('Ramona Sprenger'),
          expect.stringContaining('Karl Merkli'),
        ]);
      });

      it('shows the portrait, the linked name and the job title', () => {
        renderPeople(blockStyle);

        const ramonaArticle = person('Ramona Sprenger');

        expect(
          within(ramonaArticle).getByRole('img', {
            name: 'Porträt Ramona Sprenger',
          })
        ).toBeInTheDocument();
        expect(
          within(ramonaArticle).getByRole('heading', {
            level: 3,
            name: 'Ramona Sprenger',
          })
        ).toBeInTheDocument();
        expect(
          within(ramonaArticle).getByRole('link', { name: 'Ramona Sprenger' })
        ).toHaveAttribute(
          'href',
          'https://wepublish.ch/author/ramona-sprenger'
        );
        expect(
          within(ramonaArticle).getByText('Co-Geschäftsführerin')
        ).toBeInTheDocument();
      });

      it('shows a person without portrait', () => {
        renderPeople(blockStyle);

        expect(
          within(person('Karl Merkli')).queryByRole('img')
        ).not.toBeInTheDocument();
      });

      it('shows the name without link when the person has no address', () => {
        renderPeople(blockStyle);

        expect(
          within(person('Karl Merkli')).getByRole('heading', {
            name: 'Karl Merkli',
          })
        ).toBeInTheDocument();
        expect(
          within(person('Karl Merkli')).queryByRole('link')
        ).not.toBeInTheDocument();
      });
    }
  );

  describe('as grid', () => {
    it('shows only the e-mail address as button, without lead and other links', () => {
      renderPeople(WepBlockStyles.People);

      const ramonaArticle = person('Ramona Sprenger');

      expect(
        within(ramonaArticle).getByRole('link', {
          name: 'ramona@wepublish.ch',
        })
      ).toHaveAttribute('href', 'mailto:ramona@wepublish.ch');
      expect(
        within(ramonaArticle).queryByRole('link', { name: 'LinkedIn' })
      ).not.toBeInTheDocument();
      expect(
        within(ramonaArticle).queryByText(/Ramona leitet We.Publish/)
      ).not.toBeInTheDocument();
    });

    it('cuts a long e-mail address off with an ellipsis', () => {
      renderPeople(WepBlockStyles.People);

      const label = screen.getByText('ramona@wepublish.ch');

      expect(label.tagName).toBe('SPAN');
      expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
      expect(getComputedStyle(label).overflow).toBe('hidden');
    });
  });

  describe('as list', () => {
    it('shows the lead and every link labelled by its key', () => {
      renderPeople(WepBlockStyles.PeopleList);

      const ramonaArticle = person('Ramona Sprenger');

      expect(
        within(ramonaArticle).getByText(/Ramona leitet We.Publish/)
      ).toHaveTextContent('Ramona leitet We.Publish. Sie wohnt in Bern.', {
        normalizeWhitespace: true,
      });
      expect(
        within(ramonaArticle).getByRole('link', { name: 'LinkedIn' })
      ).toHaveAttribute('href', 'https://linkedin.com/in/rs');
      expect(
        within(ramonaArticle).getByRole('link', { name: 'E-Mail' })
      ).toHaveAttribute('href', 'mailto:ramona@wepublish.ch');
    });

    it('shows no button for a property that is no link', () => {
      renderPeople(WepBlockStyles.PeopleList);

      expect(
        within(person('Ramona Sprenger')).queryByRole('link', { name: 'Ort' })
      ).not.toBeInTheDocument();
    });

    it('keeps the line breaks of the lead', () => {
      renderPeople(WepBlockStyles.PeopleList);

      expect(
        getComputedStyle(screen.getByText(/Ramona leitet We.Publish/))
          .whiteSpace
      ).toBe('pre-line');
    });

    it('opens external links in a new tab, e-mail links not', () => {
      renderPeople(WepBlockStyles.PeopleList);

      const ramonaArticle = person('Ramona Sprenger');

      expect(
        within(ramonaArticle).getByRole('link', { name: 'LinkedIn' })
      ).toHaveAttribute('target', '_blank');
      expect(
        within(ramonaArticle).getByRole('link', { name: 'E-Mail' })
      ).not.toHaveAttribute('target');
    });

    // The test viewport is 1024px wide: the md sizes of the design
    it('puts the portrait next to the text only when there is one', () => {
      renderPeople(WepBlockStyles.PeopleList);

      expect(
        getComputedStyle(person('Ramona Sprenger')).gridTemplateColumns
      ).toContain('361fr');
      expect(
        getComputedStyle(person('Karl Merkli')).gridTemplateColumns
      ).not.toContain('361fr');
    });
  });

  it('falls back to the default teaser slots without a people block style', () => {
    renderPeople(null);

    expect(
      screen.queryByRole('heading', { level: 2, name: 'Stiftungsrat' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Stiftungsrat' })
    ).toBeInTheDocument();
  });
});

describe('person links', () => {
  it('recognises e-mail links', () => {
    expect(isMailto('mailto:a@b.ch')).toBe(true);
    expect(isMailto('https://b.ch')).toBe(false);
  });

  it('takes the links from the properties of a custom teaser', () => {
    expect(selectPersonLinks(ramona)).toEqual([
      { label: 'LinkedIn', url: 'https://linkedin.com/in/rs' },
      { label: 'E-Mail', url: 'mailto:ramona@wepublish.ch' },
    ]);
    expect(selectPersonMail(ramona)).toBe('mailto:ramona@wepublish.ch');
  });

  it('leaves out properties without key or value', () => {
    expect(
      selectPersonLinks(
        mockCustomTeaser({
          properties: [
            { key: '', value: 'https://a.ch' },
            { key: 'Website', value: '' },
          ] as Extract<
            FullTeaserFragment,
            { __typename: 'CustomTeaser' }
          >['properties'],
        })
      )
    ).toEqual([]);
    expect(selectPersonMail(karl)).toBeUndefined();
  });

  // The website query does not fetch the "public" flag of a property, so only
  // properties that are links become link buttons
  it('leaves out properties whose value is no link', () => {
    expect(
      selectPersonLinks(
        mockCustomTeaser({
          properties: [
            { key: 'Ort', value: 'Bern' },
            { key: 'Telefon', value: '+41 31 123 45 67' },
            { key: 'Skript', value: 'javascript:alert(1)' },
            { key: 'Fremd', value: '//example.com' },
            { key: 'Profil', value: '/author/ramona-sprenger' },
            { key: 'Website', value: 'http://wepublish.ch' },
          ] as Extract<
            FullTeaserFragment,
            { __typename: 'CustomTeaser' }
          >['properties'],
        })
      )
    ).toEqual([
      { label: 'Profil', url: '/author/ramona-sprenger' },
      { label: 'Website', url: 'http://wepublish.ch' },
    ]);
  });
});
