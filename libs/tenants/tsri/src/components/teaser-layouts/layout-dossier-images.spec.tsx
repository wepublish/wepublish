import { screen } from '@testing-library/react';
import {
  mockCustomTeaser,
  mockImage,
  mockTeaserSlotsBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';

import { tsriTenant } from '../../tsri-tenant';
import { TsriBlockRenderer } from '../tsri-block-renderer';
import { TsriLayoutType } from './tsri-layout';

const picture = (description: string, contentUrl: string | null = null) =>
  mockCustomTeaser({
    title: null,
    lead: null,
    preTitle: null,
    contentUrl,
    image: mockImage({ description }),
  });

const renderBlock = () =>
  renderWithProviders(
    <TsriBlockRenderer
      block={mockTeaserSlotsBlock({
        blockStyle: TsriLayoutType.DossierImages,
        title: 'Tsüri Community',
        teasers: [
          mockCustomTeaser({
            title: null,
            lead: 'Tsüri ist mehr als ein Stadtmagazin.',
            preTitle: 'Zusammengestellt von Simon Jacoby',
            image: null,
          }),
          picture('Team', '/team'),
          picture('Redaktion'),
          picture('Fussball'),
        ],
      })}
      index={0}
      count={1}
    />,
    { tenant: tsriTenant }
  );

describe('TeaserSlots with the DossierImages block style', () => {
  it('shows the title, the text teaser and the pictures on their own', () => {
    renderBlock();

    expect(
      screen.getByRole('heading', { name: 'Tsüri Community' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('Tsüri ist mehr als ein Stadtmagazin.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Zusammengestellt von Simon Jacoby')
    ).toBeInTheDocument();

    for (const picture of ['Team', 'Redaktion', 'Fussball']) {
      expect(screen.getByRole('img', { name: picture })).toBeInTheDocument();
    }

    // no empty title boxes next to the pictures
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Team' })).toHaveAttribute(
      'href',
      '/team'
    );
  });
});
