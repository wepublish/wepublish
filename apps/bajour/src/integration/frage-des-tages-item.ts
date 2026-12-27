import { isFrageDesTages } from '@wepublish/tenant/bajour';
import { FullTeaserListBlockFragment, PageQuery } from '@wepublish/website/api';

// The article or page the home page's "Frage des Tages" teaser shows; its top comments are server-rendered.
export const frageDesTagesItemId = (
  page: PageQuery['page'] | null | undefined
): string | undefined => {
  const fdtTeaser = page?.latest.blocks.find(block =>
    isFrageDesTages(block)
  ) as FullTeaserListBlockFragment | undefined;

  const teaser = fdtTeaser?.teasers[0];

  switch (teaser?.__typename) {
    case 'ArticleTeaser':
      return teaser.article?.id;
    case 'PageTeaser':
      return teaser.page?.id;
  }

  return undefined;
};
