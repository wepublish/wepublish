import { IntlMessageFormat } from 'intl-messageformat';
import de from './de.json';
import fr from './fr.json';

type Catalog = { [key: string]: string | Catalog };

function keysOf(catalog: Catalog, prefix = ''): string[] {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'string' ?
      [`${prefix}${key}`]
    : keysOf(value, `${prefix}${key}.`)
  );
}

function valuesOf(catalog: Catalog): string[] {
  return Object.values(catalog).flatMap(value =>
    typeof value === 'string' ? [value] : valuesOf(value)
  );
}

describe('website translation catalogs', () => {
  it.each([
    ['de', de],
    ['fr', fr],
  ])('%s explains form errors without technical terms', (_, catalog) => {
    expect(
      valuesOf(catalog.zod.errors as Catalog).filter(message =>
        /string|array|enum|literal|diskriminator|schnittmenge|objekt|funktion|chaîne|tableau|énumération|littéral|discriminateur|intersection|objet|fonction|{expected}|{received}/i.test(
          message
        )
      )
    ).toEqual([]);
  });

  it.each([
    ['de', de],
    ['fr', fr],
  ])('%s form errors are valid messages', (locale, catalog) => {
    for (const message of valuesOf(catalog.zod.errors as Catalog)) {
      expect(() => new IntlMessageFormat(message, locale)).not.toThrow();
    }
  });

  it('asks to fill in an empty field and names a longer minimum', () => {
    const message = new IntlMessageFormat(
      de.zod.errors.too_small.string.inclusive,
      'de'
    );

    expect(message.format({ minimum: 1 })).toBe('Bitte ausfüllen');
    expect(message.format({ minimum: 8 })).toBe(
      'Bitte gib mindestens 8 Zeichen ein'
    );
  });

  it('fr has every key de has', () => {
    const frKeys = new Set(keysOf(fr as Catalog));

    expect(keysOf(de as Catalog).filter(key => !frKeys.has(key))).toEqual([]);
  });

  it('de has every key fr has', () => {
    const deKeys = new Set(keysOf(de as Catalog));

    expect(keysOf(fr as Catalog).filter(key => !deKeys.has(key))).toEqual([]);
  });
});
