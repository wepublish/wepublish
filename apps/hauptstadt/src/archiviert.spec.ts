import {
  articleRedirect,
  tagArticleFilter,
  tagPageRule,
  tagPageRuleTags,
} from './archiviert';

const tags = (...names: string[]) => names.map(tag => ({ tag }));

describe('articleRedirect', () => {
  it('sends every nachtleben article to /ausgang-in-bern for good, archived or not', () => {
    expect(
      articleRedirect('default', {
        slug: 'ausgang-in-bern',
        tags: tags('Nachtleben', 'Kultur'),
      })
    ).toEqual({ href: '/ausgang-in-bern', statusCode: 308 });
    expect(
      articleRedirect('default', {
        slug: 'ausgang-in-bern-261202',
        tags: tags('archiviert', 'Nachtleben'),
      })
    ).toEqual({ href: '/ausgang-in-bern', statusCode: 308 });
  });

  it('sends other archived articles to /archive', () => {
    expect(
      articleRedirect('default', { slug: 'alt', tags: tags('Archiviert') })
    ).toEqual({ href: '/archive/alt', statusCode: 307 });
  });

  it('keeps an archived article without a slug where it is', () => {
    expect(
      articleRedirect('default', { slug: null, tags: tags('archiviert') })
    ).toBeNull();
  });

  it('leaves every other article on /a', () => {
    expect(
      articleRedirect('default', { slug: 'neu', tags: tags('Gesellschaft') })
    ).toBeNull();
    expect(articleRedirect('default', undefined)).toBeNull();
  });

  it('serves only archived articles under /archive', () => {
    expect(
      articleRedirect('archive', {
        slug: 'ausgang-in-bern-261202',
        tags: tags('archiviert', 'Nachtleben'),
      })
    ).toBeNull();
    expect(
      articleRedirect('archive', { slug: 'neu', tags: tags('Nachtleben') })
    ).toEqual({ href: '/a/neu', statusCode: 307 });
    expect(articleRedirect('archive', null)).toBeNull();
  });
});

describe('tag page rules', () => {
  const ids = { archiviert: 'archived-id' };

  it('hides the archive tag, whatever its case', () => {
    expect(tagPageRule('archiviert').hidden).toBe(true);
    expect(tagPageRule('Archiviert').hidden).toBe(true);
  });

  it('keeps archived articles off the kultur page', () => {
    const rule = tagPageRule('Kultur');

    expect(tagPageRuleTags(rule)).toEqual(['archiviert']);
    expect(tagArticleFilter('kultur-id', rule, ids)).toEqual({
      tags: ['kultur-id'],
      tagsNotIn: ['archived-id'],
    });
  });

  it('lists only archived articles on the nachtleben page', () => {
    expect(
      tagArticleFilter('nachtleben-id', tagPageRule('nachtleben'), ids)
    ).toEqual({
      allTagsIn: ['nachtleben-id', 'archived-id'],
    });
  });

  it('falls back to the plain tag filter when a rule tag does not exist', () => {
    expect(tagArticleFilter('kultur-id', tagPageRule('kultur'), {})).toEqual({
      tags: ['kultur-id'],
    });
  });

  it('filters every other tag by itself', () => {
    const rule = tagPageRule('politik');

    expect(rule).toEqual({});
    expect(tagPageRuleTags(rule)).toEqual([]);
    expect(tagArticleFilter('politik-id', rule, ids)).toEqual({
      tags: ['politik-id'],
    });
  });
});
