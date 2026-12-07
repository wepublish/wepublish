import { render, screen } from '@testing-library/react';

import { renderWith } from '../event-list/test-helpers';
import { pictogramLabels, ProInfirmisSummary } from './pro-infirmis-summary';

vi.mock('react-i18next', async () =>
  (await import('../event-list/test-translate')).i18nMock()
);

const PICTOGRAM = {
  Id: 1,
  Name: 'Rollstuhlgängig',
  NameFr: 'Accessible en fauteuil roulant',
  NameEn: 'Fully wheelchair accessible',
};

describe('pictogramLabels', () => {
  it('reads the label in the language of the editor, German otherwise', () => {
    expect(pictogramLabels([PICTOGRAM], 'fr')).toEqual([
      'Accessible en fauteuil roulant',
    ]);
    expect(pictogramLabels([PICTOGRAM], 'en')).toEqual([
      'Fully wheelchair accessible',
    ]);
    expect(pictogramLabels([PICTOGRAM], 'de')).toEqual(['Rollstuhlgängig']);
    expect(pictogramLabels([{ Name: 'WC' }], 'fr')).toEqual(['WC']);
  });

  it('gives nothing for data that is not a list of pictograms', () => {
    expect(pictogramLabels(null, 'de')).toEqual([]);
    expect(pictogramLabels({ Name: 'WC' }, 'de')).toEqual([]);
    expect(pictogramLabels([42, null], 'de')).toEqual([]);
  });
});

describe('ProInfirmisSummary', () => {
  it('says when no Ginto entry is linked', () => {
    render(
      renderWith(
        <ProInfirmisSummary
          entryId={null}
          entry={null}
        />
      )
    );

    expect(
      screen.getByText('agenda.venues.proInfirmis.none')
    ).toBeInTheDocument();
  });

  it('shows the data read from Ginto with a link to the entry', () => {
    render(
      renderWith(
        <ProInfirmisSummary
          entryId="entry-1"
          entry={{
            detailUrl: 'https://www.ginto.guide/entries/entry-1',
            pictograms: [PICTOGRAM],
          }}
        />
      )
    );

    expect(screen.getByText('Fully wheelchair accessible')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /agenda.venues.proInfirmis.open/ })
    ).toHaveAttribute('href', 'https://www.ginto.guide/entries/entry-1');
    expect(
      screen.getByText('agenda.venues.proInfirmis.readOnly')
    ).toBeInTheDocument();
  });

  it('says when the linked entry cannot be read from Ginto', () => {
    render(
      renderWith(
        <ProInfirmisSummary
          entryId="entry-1"
          entry={null}
        />
      )
    );

    expect(
      screen.getByText('agenda.venues.proInfirmis.unavailable')
    ).toBeInTheDocument();
  });
});
