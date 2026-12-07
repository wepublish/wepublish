import { testPlace } from './test-helpers';
import { fromPlace, toPlaceVariables, venueSchema } from './venue.schema';

const valid = {
  name: 'Nuithonie',
  about: '',
  address: 'Rue du Centre 7',
  zip: '1752',
  city: 'Villars-sur-Glâne',
  capacity: '',
  website: '',
  regionId: null,
  organization: { id: 'org-1', name: 'Equilibre' },
  enabled: true,
  private: false,
  wheelchairAccessible: false,
  wheelchairAccessibleParking: false,
  wheelchairAccessibleToilets: false,
  gintoEntry: null,
};

const issues = (values: object) => {
  const result = venueSchema.safeParse({ ...valid, ...values });

  return result.success ?
      []
    : result.error.issues.map(({ path, code }) => ({
        path: path.join('.'),
        code,
      }));
};

describe('venueSchema', () => {
  it('needs a name of at most 90 characters, an address, a postcode and a city', () => {
    expect(issues({ name: 'x'.repeat(90) })).toEqual([]);
    expect(issues({ name: 'x'.repeat(91) })).toEqual([
      { path: 'name', code: 'too_big' },
    ]);
    expect(issues({ name: ' ', address: '', zip: '', city: '' })).toEqual([
      { path: 'name', code: 'too_small' },
      { path: 'address', code: 'too_small' },
      { path: 'zip', code: 'too_small' },
      { path: 'city', code: 'too_small' },
    ]);
    expect(issues({ zip: '17520' })).toEqual([
      { path: 'zip', code: 'too_big' },
    ]);
  });

  it('takes a venue without an organisation', () => {
    expect(issues({ organization: null })).toEqual([]);
  });
});

describe('fromPlace', () => {
  it('fills the form from the editor view', () => {
    expect(fromPlace(testPlace())).toEqual({
      name: 'Nuithonie',
      about: 'A theatre',
      address: 'Rue du Centre 7',
      zip: '1752',
      city: 'Villars-sur-Glâne',
      capacity: '500 seats',
      website: 'https://nuithonie.ch',
      regionId: 'region-1',
      organization: { id: 'org-1', name: 'Equilibre' },
      enabled: true,
      private: false,
      wheelchairAccessible: true,
      wheelchairAccessibleParking: false,
      wheelchairAccessibleToilets: true,
      gintoEntry: null,
    });
  });

  it('keeps the link to an entry Ginto could not answer for, by its id', () => {
    expect(
      fromPlace(testPlace({ gintoEntryId: 'entry-42', gintoEntry: null }))
        .gintoEntry
    ).toEqual({ entryId: 'entry-42', name: 'entry-42' });
  });
});

describe('toPlaceVariables', () => {
  it('sends blanks as null and the organisation as its id', () => {
    expect(toPlaceVariables({ ...valid, capacity: ' ' })).toEqual({
      name: 'Nuithonie',
      about: null,
      address: 'Rue du Centre 7',
      zip: '1752',
      city: 'Villars-sur-Glâne',
      capacity: null,
      website: null,
      regionId: null,
      organizationId: 'org-1',
      enabled: true,
      private: false,
      wheelchairAccessible: false,
      wheelchairAccessibleParking: false,
      wheelchairAccessibleToilets: false,
      gintoEntryId: null,
    });
  });

  it('sends the linked Ginto entry as its id', () => {
    expect(
      toPlaceVariables({
        ...valid,
        gintoEntry: { entryId: 'entry-42', name: 'Nuithonie' },
      }).gintoEntryId
    ).toBe('entry-42');
  });
});
