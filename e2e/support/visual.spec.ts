import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  articlePaths,
  internalPaths,
  navigationLinkPath,
  normalisePath,
  screenshotName,
  stylePath,
  urlsFile,
} from './visual';

const base = 'https://tsri.ch';

describe('normalisePath', () => {
  it('keeps the path of a same-origin link without hash, query and trailing slash', () => {
    expect(normalisePath('/ueber-uns/', base)).toBe('/ueber-uns');
    expect(normalisePath('https://tsri.ch/zeitung?utm=x#top', base)).toBe('/zeitung');
    expect(normalisePath('/', base)).toBe('/');
    expect(normalisePath('https://tsri.ch', base)).toBe('/');
  });

  it('drops other origins and non-http schemes', () => {
    expect(normalisePath('https://instagram.com/tsri', base)).toBeUndefined();
    expect(normalisePath('mailto:hallo@tsri.ch', base)).toBeUndefined();
    expect(normalisePath('tel:+41440000000', base)).toBeUndefined();
    expect(normalisePath('javascript:void(0)', base)).toBeUndefined();
    expect(normalisePath('', base)).toBeUndefined();
  });

  it('drops api routes, feeds and account pages', () => {
    expect(normalisePath('/api/sitemap', base)).toBeUndefined();
    expect(normalisePath('/api/rss-feed', base)).toBeUndefined();
    expect(normalisePath('/rss', base)).toBeUndefined();
    expect(normalisePath('/atom.xml', base)).toBeUndefined();
    expect(normalisePath('/feed.json', base)).toBeUndefined();
    expect(normalisePath('/sitemap.xml', base)).toBeUndefined();
    expect(normalisePath('/login', base)).toBeUndefined();
    expect(normalisePath('/signup', base)).toBeUndefined();
    expect(normalisePath('/profile/subscriptions', base)).toBeUndefined();
  });

  it('keeps the subscribe page when it is linked', () => {
    expect(normalisePath('/mitmachen', base)).toBe('/mitmachen');
  });
});

describe('internalPaths', () => {
  it('normalises, dedupes and keeps the order', () => {
    expect(
      internalPaths(
        ['/b', '/a/', 'https://tsri.ch/b#x', 'mailto:x@y.z', '/a?p=1', '/c'],
        base
      )
    ).toEqual(['/b', '/a', '/c']);
  });
});

describe('articlePaths', () => {
  it('takes the first distinct article paths, not tag or id routes', () => {
    const paths = [
      '/a/one',
      '/a/tag/zuerich',
      '/a/id/123',
      '/a/one',
      '/zeitung',
      '/a/two',
      '/a/three',
    ];

    expect(articlePaths(paths, 2)).toEqual(['/a/one', '/a/two']);
    expect(articlePaths(paths, 10)).toEqual(['/a/one', '/a/two', '/a/three']);
  });
});

describe('navigationLinkPath', () => {
  it('takes the path of an article or page link whatever its origin', () => {
    expect(
      navigationLinkPath(
        { __typename: 'ArticleNavigationLink', article: { url: 'https://tsri.ch/a/story' } },
        'http://localhost:4299'
      )
    ).toBe('/a/story');
    expect(
      navigationLinkPath(
        { __typename: 'PageNavigationLink', page: { url: 'https://tsri.ch/zeitung/' } },
        'http://localhost:4299'
      )
    ).toBe('/zeitung');
  });

  it('takes a relative article or page url as a path on the site', () => {
    expect(
      navigationLinkPath({ __typename: 'PageNavigationLink', page: { url: '/ueber-uns' } }, base)
    ).toBe('/ueber-uns');
  });

  it('keeps an external link only on the same origin', () => {
    expect(
      navigationLinkPath(
        { __typename: 'ExternalNavigationLink', url: 'https://tsri.ch/newsletter' },
        base
      )
    ).toBe('/newsletter');
    expect(
      navigationLinkPath(
        { __typename: 'ExternalNavigationLink', url: 'https://shop.tsri.ch' },
        base
      )
    ).toBeUndefined();
  });

  it('is empty for a link to a deleted article or page', () => {
    expect(
      navigationLinkPath({ __typename: 'ArticleNavigationLink', article: null }, base)
    ).toBeUndefined();
  });
});

describe('screenshotName', () => {
  it('nests app and width and turns the path with its query into a safe slug', () => {
    expect(screenshotName('tsri', 375, '/')).toEqual(['tsri', '375', 'home.png']);
    expect(screenshotName('tsri', 1200, '/a/my-story')).toEqual(['tsri', '1200', 'a--my-story.png']);
    expect(screenshotName('hauptstadt', 600, '/a/my-story?articleId=abc')).toEqual([
      'hauptstadt',
      '600',
      'a--my-story--articleId-abc.png',
    ]);
    expect(screenshotName('tsri', 375, '/über uns')).toEqual(['tsri', '375', '-ber-uns.png']);
  });
});

describe('urlsFile', () => {
  it('is the committed url list of the app', () => {
    expect(urlsFile('tsri')).toMatch(/e2e\/visual\/urls\/tsri\.json$/);
  });
});

describe('stylePath', () => {
  it('is undefined without a style', () => {
    expect(stylePath(undefined)).toBeUndefined();
  });

  it('writes the style to a css file, since toHaveScreenshot only reads files', () => {
    const files = stylePath('a { color: red; }');

    expect(files).toHaveLength(1);
    expect(files![0]).toMatch(/\.css$/);
    expect(readFileSync(files![0], 'utf8')).toBe('a { color: red; }');
  });

  it('reuses the file for the same style', () => {
    expect(stylePath('b {}')).toEqual(stylePath('b {}'));
  });
});
