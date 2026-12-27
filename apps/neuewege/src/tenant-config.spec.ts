import { neuewegeConfig } from './tenant-config';

describe('neuewegeConfig', () => {
  it('titles the site as production does', () => {
    expect(neuewegeConfig.builder.meta?.siteTitle).toBe('Neue Wege');
  });

  it('labels Payrexx by how readers pay', () => {
    expect(neuewegeConfig.translations).toEqual({
      lng: 'de',
      overrides: {
        de: {
          paymentMethodLabels: {
            payrexx: 'Karte oder TWINT',
            'payrexx-subscription': 'Karte oder TWINT',
          },
        },
      },
    });
  });
});
