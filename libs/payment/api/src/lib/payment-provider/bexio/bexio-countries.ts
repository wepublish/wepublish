import { normalizeCountry } from '@wepublish/utils/api';

/** A row of bexio's `GET /2.0/country`. */
export interface BexioCountry {
  id: number;
  name: string;
  /** bexio's own abbreviation («D», «USA»): an iso code only by coincidence */
  name_short?: string;
  iso_3166_alpha2?: string;
}

const isIso = (code: string | undefined): code is string =>
  !!code && /^[a-zA-Z]{2}$/.test(code);

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * bexio's country ids by iso code, so a reader's address gets the country it
 * names. A country written out that has no iso code here is looked up under
 * bexio's own name for it. An unknown or missing country gets the
 * integration's configured one.
 */
export class BexioCountries {
  private constructor(
    private readonly byIso: Map<string, number>,
    private readonly byName: Map<string, number>,
    readonly fallback: number
  ) {}

  static async load(
    fetchList: () => Promise<BexioCountry[]>,
    fallback: number
  ): Promise<BexioCountries> {
    const list = await fetchList();

    return BexioCountries.of(Array.isArray(list) ? list : [], fallback);
  }

  static of(list: BexioCountry[], fallback: number): BexioCountries {
    const byIso = new Map<string, number>();
    const byName = new Map<string, number>();
    const add = (map: Map<string, number>, key: string, id: number) => {
      if (key && !map.has(key)) {
        map.set(key, id);
      }
    };

    for (const country of list) {
      if (isIso(country.iso_3166_alpha2)) {
        add(byIso, country.iso_3166_alpha2.toUpperCase(), country.id);
      }

      add(byName, nameKey(country.name ?? ''), country.id);
    }

    // a country bexio lists without an iso code: its short name stands in,
    // where no other country has that iso code
    for (const country of list) {
      if (!isIso(country.iso_3166_alpha2) && isIso(country.name_short)) {
        add(byIso, country.name_short.toUpperCase(), country.id);
      }
    }

    return new BexioCountries(byIso, byName, fallback);
  }

  idFor(country: string | null | undefined): number {
    const iso = normalizeCountry(country);

    return (
      (iso && this.byIso.get(iso)) ||
      this.byName.get(nameKey(country ?? '')) ||
      this.fallback
    );
  }
}
