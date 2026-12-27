import {
  GOOGLE_FONTS,
  googleFontFaces,
  googleFontFamily,
  similarGoogleFonts,
} from './google-fonts';

describe('google fonts', () => {
  it('lists every family with its variants as Google names them', () => {
    expect(Object.keys(GOOGLE_FONTS).length).toBeGreaterThan(1500);
    expect(GOOGLE_FONTS['Lobster']).toEqual(['regular']);
  });

  it.each([
    ['Playfair Display', 'Playfair Display'],
    ['playfair display', 'Playfair Display'],
    ['PlayfairDisplay', 'Playfair Display'],
    ['playfair-display', 'Playfair Display'],
    ['Robotoo', undefined],
    ['', undefined],
  ])('finds the family of %j', (name, family) => {
    expect(googleFontFamily(name)).toBe(family);
  });

  it('says which weights and styles a family has', () => {
    expect(googleFontFaces('Lobster')).toEqual({
      weights: [400],
      normal: true,
      italic: false,
    });
    expect(googleFontFaces('Playfair Display')).toEqual({
      weights: [400, 500, 600, 700, 800, 900],
      normal: true,
      italic: true,
    });
    expect(googleFontFaces('Robotoo')).toBeUndefined();
  });

  it('suggests families close to a misspelt name', () => {
    expect(similarGoogleFonts('Robotoo')).toContain('Roboto');
    expect(similarGoogleFonts('Playfare Display')).toEqual([
      'Playfair Display',
    ]);
    expect(similarGoogleFonts('Montserat')).toContain('Montserrat');
    expect(similarGoogleFonts('Qwxyzvb Plkmn')).toEqual([]);
  });

  it('suggests the family in a name that adds a weight or more', () => {
    expect(similarGoogleFonts('Lato Bold')).toContain('Lato');
    expect(similarGoogleFonts('Merriweather Sans Bold')).toContain(
      'Merriweather Sans'
    );
  });

  it('suggests at most three', () => {
    expect(similarGoogleFonts('Noto Sans').length).toBeLessThanOrEqual(3);
  });
});
