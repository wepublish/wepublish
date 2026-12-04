/** The languages of the site, the first one is shown without a language in the address */
export const siteLanguages = ['de', 'fr', 'en'];

/** The language of a page from its locale: one of the site, otherwise German */
export const languageOf = (locale: string | undefined) =>
  locale && siteLanguages.includes(locale) ? locale : siteLanguages[0];
