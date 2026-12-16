import { BexioCountries } from './bexio-countries';

// shaped like bexio's `GET /2.0/country`: the short name is its own
// abbreviation, an iso code only by coincidence
const list = [
  { id: 1, name: 'Schweiz', name_short: 'CH', iso_3166_alpha2: 'CH' },
  { id: 2, name: 'Deutschland', name_short: 'D', iso_3166_alpha2: 'DE' },
  { id: 3, name: 'Österreich', name_short: 'A', iso_3166_alpha2: 'AT' },
  { id: 15, name: 'USA', name_short: 'USA', iso_3166_alpha2: 'US' },
  { id: 25, name: 'Niederlande', name_short: 'NL', iso_3166_alpha2: 'NL' },
];

describe('BexioCountries', () => {
  it('answers by iso code, however the country is written', async () => {
    const countries = await BexioCountries.load(async () => list, 1);

    expect(countries.idFor('Deutschland')).toBe(2);
    expect(countries.idFor('de')).toBe(2);
    expect(countries.idFor('Österreich')).toBe(3);
    expect(countries.idFor('US')).toBe(15);
    expect(countries.idFor('CH')).toBe(1);
    expect(countries.idFor('Switzerland')).toBe(1);
  });

  it("answers by bexio's own name for a country written out that has no iso code here", async () => {
    const countries = await BexioCountries.load(async () => list, 1);

    expect(countries.idFor('Niederlande')).toBe(25);
    expect(countries.idFor(' usa ')).toBe(15);
  });

  it('reads a two-letter short name as iso code only where no country has that iso code', async () => {
    const countries = BexioCountries.of(
      [
        // listed first, its short name is another country's iso code
        { id: 7, name: 'Erfunden', name_short: 'DE' },
        { id: 2, name: 'Deutschland', name_short: 'D', iso_3166_alpha2: 'DE' },
        { id: 9, name: 'Ohne Code', name_short: 'OC' },
      ],
      1
    );

    expect(countries.idFor('DE')).toBe(2);
    expect(countries.idFor('OC')).toBe(9);
  });

  it('falls back to the configured country for an unknown or missing one', async () => {
    const countries = await BexioCountries.load(async () => list, 1);

    expect(countries.idFor('Narnia')).toBe(1);
    expect(countries.idFor(null)).toBe(1);
    expect(countries.idFor('  ')).toBe(1);
  });

  it('falls back for everything when bexio answers nothing usable', async () => {
    const countries = await BexioCountries.load(
      async () => ({ error: 'nope' }) as never,
      22
    );

    expect(countries.idFor('DE')).toBe(22);
  });
});
