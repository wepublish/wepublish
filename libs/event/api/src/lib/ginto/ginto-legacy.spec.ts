import {
  GINTO_RATING_LEGACY_IDS,
  GintoEntryNode,
  pictogramsFor,
  toGintoEntry,
  toLegacyPictograms,
} from './ginto-legacy';

const entry = (overrides: Partial<GintoEntryNode> = {}): GintoEntryNode => ({
  entryId: 'f9e71950-b99d-417b-b9ec-1ebf623d7113',
  name: 'Musée de la main',
  position: {
    street: 'Rue du Bugnon',
    housenumber: '21',
    postcode: '1011',
    city: 'Lausanne',
  },
  accessibilityInfo: {
    defaultRatings: [
      { key: 'completely_wheelchair_accessible' },
      { key: 'toilet_completely_wheelchair_accessible' },
      { key: 'walking_disability_accessible' },
    ],
  },
  publication: { linkUrl: 'https://www.ginto.guide/entries/f9e71950' },
  ...overrides,
});

describe('GINTO_RATING_LEGACY_IDS', () => {
  it('keeps the legacy ZUERST pictogram ids of the public API', () => {
    expect(GINTO_RATING_LEGACY_IDS).toEqual({
      completely_wheelchair_accessible: 1,
      toilet_completely_wheelchair_accessible: 2,
      parking_completely_wheelchair_accessible: 3,
      inductive_hearing_aid_available: 5,
      sign_language_available: 6,
      partially_wheelchair_accessible: 8,
      toilet_partially_wheelchair_accessible: 9,
      parking_partially_wheelchair_accessible: 10,
      not_wheelchair_accessible: 15,
      toilet_not_wheelchair_accessible: 16,
      parking_not_wheelchair_accessible: 17,
    });
  });
});

describe('toGintoEntry', () => {
  const catalogue = [
    { Id: 2, Name: 'WC rollstuhlgängig' },
    { Id: 1, Name: 'Rollstuhlgängig' },
    { Id: 8, Name: 'Eingeschränkt rollstuhlgängig' },
  ] as any;

  it('keeps the address, the link and the legacy pictograms of the mapped ratings', () => {
    expect(toGintoEntry(entry(), catalogue)).toEqual({
      entryId: 'f9e71950-b99d-417b-b9ec-1ebf623d7113',
      name: 'Musée de la main',
      address: 'Rue du Bugnon 21',
      zip: '1011',
      city: 'Lausanne',
      detailUrl: 'https://www.ginto.guide/entries/f9e71950',
      pictograms: [
        { Id: 1, Name: 'Rollstuhlgängig' },
        { Id: 2, Name: 'WC rollstuhlgängig' },
      ],
    });
  });

  it('copes with an entry without position, publication or ratings', () => {
    expect(toGintoEntry({ entryId: 'bare', name: 'Bare' }, catalogue)).toEqual({
      entryId: 'bare',
      name: 'Bare',
      address: null,
      zip: null,
      city: null,
      detailUrl: null,
      pictograms: [],
    });
  });
});

describe('toLegacyPictograms', () => {
  it('maps the ratings onto the legacy pictogram shape and skips unmapped ones', () => {
    expect(
      toLegacyPictograms([
        {
          key: 'partially_wheelchair_accessible',
          iconUrl: 'https://static.ginto.guide/ratings/partially.svg?v=2',
          descriptionDE: 'Eingeschränkt rollstuhlgängig',
          descriptionFR: 'Partiellement accessible en fauteuil roulant',
          descriptionIT: 'Parzialmente accessibile in sedia a rotelle',
          descriptionEN: 'Partially wheelchair-accessible',
        },
        { key: 'walking_disability_accessible', iconUrl: null },
      ])
    ).toEqual([
      {
        Id: 8,
        Name: 'Eingeschränkt rollstuhlgängig',
        NameFr: 'Partiellement accessible en fauteuil roulant',
        NameIt: 'Parzialmente accessibile in sedia a rotelle',
        NameEn: 'Partially wheelchair-accessible',
        LinkToPictogram: 'https://static.ginto.guide/ratings/partially.svg?v=2',
        LinkToPictogramSvg:
          'https://static.ginto.guide/ratings/partially.svg?v=2',
        PictogramFileName: 'partially.svg',
      },
    ]);
  });
});

describe('pictogramsFor', () => {
  it('picks the pictograms of the ids, ordered by id', () => {
    const catalogue = [
      { Id: 8, Name: 'Eingeschränkt' },
      { Id: 1, Name: 'Rollstuhlgängig' },
      { Id: 2, Name: 'WC' },
    ] as any;

    expect(pictogramsFor([2, 1], catalogue)).toEqual([
      { Id: 1, Name: 'Rollstuhlgängig' },
      { Id: 2, Name: 'WC' },
    ]);
  });
});
