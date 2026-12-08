import { allowedCommands } from '@wepublish/ui/editor';
import type { i18n as I18n, TFunction } from 'i18next';

import { catalogs, lookup, routerPaths } from '../testing/routerPaths';
import { allCommands, editorCommands } from './commands';

// Redirects to a route that is reachable itself.
const NOT_A_DESTINATION = [
  /^\/login/,
  /^\/$/,
  /:/,
  /^\/systemmails$/,
  /^\/deliverysuggestions$/,
];

const commandPaths = () => {
  const paths: string[] = [];

  allCommands.forEach(({ perform }) =>
    perform({ navigate: to => paths.push(to), close: () => undefined })
  );

  return paths;
};

const reachable = new Set(commandPaths());

describe('editor command registry', () => {
  it('reaches every route the editor has, except the ones needing an id', () => {
    const missing = routerPaths().filter(
      path =>
        !NOT_A_DESTINATION.some(pattern => pattern.test(path)) &&
        !reachable.has(path)
    );

    expect(missing).toEqual([]);
  });

  it('points every command at a route the router actually serves', () => {
    const patterns = routerPaths().map(
      path =>
        new RegExp(
          `^${path.replace(/:[^/]+/g, '[^/]+').replace(/\//g, '\\/')}$`
        )
    );

    const dangling = commandPaths().filter(
      path => !patterns.some(pattern => pattern.test(path))
    );

    expect(dangling).toEqual([]);
  });

  it('hides the newsletter while its feature is off, as the sidebar does', () => {
    const t = ((key: string) => key) as TFunction;
    const i18n = { getFixedT: () => t } as unknown as I18n;
    const ids = (features: string[]) =>
      allowedCommands(
        editorCommands(t, i18n),
        undefined,
        new Set(features)
      ).map(({ id }) => id);

    expect(ids([])).not.toContain('newsletter');
    expect(ids(['newsletter-editor'])).toContain('newsletter');
  });

  it('hides the video and audio libraries while their feature is off', () => {
    const t = ((key: string) => key) as TFunction;
    const i18n = { getFixedT: () => t } as unknown as I18n;
    const ids = (features: string[]) =>
      allowedCommands(
        editorCommands(t, i18n),
        undefined,
        new Set(features)
      ).map(({ id }) => id);
    const media = ['videos', 'uploadVideo', 'audio', 'uploadAudio'];

    media.forEach(id => expect(ids([])).not.toContain(id));
    expect(ids(['video-audio-uploads'])).toEqual(expect.arrayContaining(media));
  });

  it('hides gift codes while their feature is off, as the sidebar does', () => {
    const t = ((key: string) => key) as TFunction;
    const i18n = { getFixedT: () => t } as unknown as I18n;
    const ids = (features: string[]) =>
      allowedCommands(
        editorCommands(t, i18n),
        undefined,
        new Set(features)
      ).map(({ id }) => id);
    const giftCommands = ['giftCodeOffers', 'giftCodes', 'createGiftCodeOffer'];

    expect(ids([]).filter(id => giftCommands.includes(id))).toEqual([]);
    expect(ids(['gift-codes'])).toEqual(expect.arrayContaining(giftCommands));
  });

  it('hides webhooks while their feature is off, as the sidebar does', () => {
    const t = ((key: string) => key) as TFunction;
    const i18n = { getFixedT: () => t } as unknown as I18n;
    const ids = (features: string[]) =>
      allowedCommands(
        editorCommands(t, i18n),
        undefined,
        new Set(features)
      ).map(({ id }) => id);
    const webhookCommands = [
      'webhooks',
      'webhookDeliveries',
      'webhookEvents',
      'createWebhookEndpoint',
    ];

    expect(ids([]).filter(id => webhookCommands.includes(id))).toEqual([]);
    expect(ids(['webhooks'])).toEqual(expect.arrayContaining(webhookCommands));
  });

  it('files gifts under their own section, below /gift-codes', () => {
    const giftNavigation = allCommands.filter(({ id }) =>
      ['giftCodeOffers', 'giftCodes'].includes(id)
    );
    const giftPaths = (
      allCommands.filter(({ id }) =>
        ['giftCodeOffers', 'giftCodes', 'createGiftCodeOffer'].includes(id)
      ) as typeof allCommands
    ).map(({ perform }) => {
      let path = '';
      perform({ navigate: to => (path = to), close: () => undefined });
      return path;
    });

    expect(giftNavigation.map(({ sectionKey }) => sectionKey)).toEqual([
      'navbar.gifts',
      'navbar.gifts',
    ]);
    expect(giftPaths).toEqual([
      '/gift-codes/offers',
      '/gift-codes',
      '/gift-codes/offers/create',
    ]);
  });

  it('leaves a command that acts rather than navigates out of the routes', () => {
    expect(commandPaths().length).toBeLessThanOrEqual(allCommands.length);
  });

  it.each([
    ['letterLayouts', 'paper-letters'],
    ['createLetterLayout', 'paper-letters'],
    ['deliverySuggestions', 'paper-letter-flow'],
  ])('offers %s only where %s is switched on', (id, feature) => {
    expect(allCommands.find(command => command.id === id)?.feature).toBe(
      feature
    );
  });

  it('lists the delivery channel right after the automated messages it delivers', () => {
    const ids = allCommands.map(({ id }) => id);

    expect(ids.indexOf('deliverySuggestions')).toBe(
      ids.indexOf('subscriptionSettings') + 1
    );
  });

  it('marks the three favourites, and nothing else', () => {
    expect(
      allCommands.filter(({ favourite }) => favourite).map(({ id }) => id)
    ).toEqual(['articles', 'pages', 'blockTemplates']);
  });

  it('gives every command an id of its own', () => {
    const ids = allCommands.map(({ id }) => id);

    expect(ids).toEqual([...new Set(ids)]);
  });

  it.each(['en', 'de', 'fr'] as const)(
    'has a title in %s for every command',
    language => {
      const untranslated = allCommands
        .filter(
          ({ titleKey }) =>
            typeof lookup(catalogs[language], titleKey) !== 'string'
        )
        .map(({ id, titleKey }) => `${id} -> ${titleKey}`);

      expect(untranslated).toEqual([]);
    }
  );

  it.each(['en', 'de', 'fr'] as const)(
    'has a section name in %s wherever one is claimed',
    language => {
      const untranslated = allCommands
        .filter(
          ({ sectionKey }) =>
            sectionKey &&
            typeof lookup(catalogs[language], sectionKey) !== 'string'
        )
        .map(({ id, sectionKey }) => `${id} -> ${sectionKey}`);

      expect(untranslated).toEqual([]);
    }
  );

  it.each(['en', 'de', 'fr'] as const)(
    'has the palette chrome translated in %s',
    language => {
      const missing = [
        'commandPalette.title',
        'commandPalette.placeholder',
        'commandPalette.empty',
        'commandPalette.groups.favourite',
        'commandPalette.groups.navigate',
        'commandPalette.groups.create',
        'commandPalette.groups.account',
        'commandPalette.hints.move',
        'commandPalette.hints.select',
        'commandPalette.hints.close',
      ].filter(key => typeof lookup(catalogs[language], key) !== 'string');

      expect(missing).toEqual([]);
    }
  );
});
