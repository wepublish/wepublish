import {
  editorLink,
  markdownLink,
  Reference,
  referenceOf,
  websiteLink,
} from './links';

const urls = {
  editorURL: 'https://editor.example.ch',
  websiteURL: 'https://example.ch',
};

const id = 'clx4k2p1c0000qzrmn831i7rn';
const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('referenceOf', () => {
  it.each<[string, Reference]>([
    [`article:${id}`, { type: 'article', id }],
    [` Article : ${id} `, { type: 'article', id }],
    [`artikel:${id}`, { type: 'article', id }],
    [`seite:${id}`, { type: 'page', id }],
    [`event:${id}`, { type: 'event', id }],
    [`author:${id}`, { type: 'author', id }],
    [`tag:${id}`, { type: 'tag', id }],
    [id, { id }],
    [uuid, { id: uuid }],
    ['mein-artikel', { slug: 'mein-artikel' }],
    [
      'tag:Veranstaltungskalender',
      { type: 'tag', name: 'Veranstaltungskalender' },
    ],
    ['Datenschutzerklaerung', { slug: 'Datenschutzerklaerung' }],
    ['article:mein-artikel', { type: 'article', slug: 'mein-artikel' }],
    ['/a/mein-artikel', { type: 'article', slug: 'mein-artikel' }],
    [
      'https://example.ch/a/mein-artikel',
      { type: 'article', slug: 'mein-artikel' },
    ],
    [
      'https://example.ch/a/Z%C3%BCri/?utm_source=x#c1',
      { type: 'article', slug: 'Züri' },
    ],
    [`https://example.ch/a/id/${id}`, { type: 'article', id }],
    [
      `https://example.ch/a/mein-artikel?articleId=${id}&preview`,
      { type: 'article', id },
    ],
    [
      `https://example.ch/archive/mein-artikel?articleId=${id}`,
      { type: 'article', id },
    ],
    ['https://example.ch/a/tag/Z%C3%BCrich', { type: 'tag', name: 'Zürich' }],
    ['https://example.ch/author/anna', { type: 'author', slug: 'anna' }],
    [`https://example.ch/event/${id}`, { type: 'event', id }],
    [`https://example.ch/id/${id}`, { type: 'page', id }],
    ['https://example.ch/ueber-uns', { type: 'page', slug: 'ueber-uns' }],
    ['https://example.ch/', { type: 'page', slug: '' }],
    [`https://editor.example.ch/articles/edit/${id}`, { type: 'article', id }],
    [`https://editor.example.ch/pages/edit/${id}?tab=1`, { type: 'page', id }],
    [`https://editor.example.ch/events/edit/${id}`, { type: 'event', id }],
    [`https://editor.example.ch/authors/edit/${id}`, { type: 'author', id }],
    [`https://editor.example.ch/articles/tags/edit/${id}`, { type: 'tag', id }],
    [`/articles/edit/${id}`, { type: 'article', id }],
  ])('reads %s', (text, expected) => {
    expect(referenceOf(text, urls)).toEqual(expected);
  });

  it.each([
    '',
    'https://elsewhere.example/a/mein-artikel',
    'https://example.ch/a/%E0%A4%A',
    'https://editor.example.ch/subscriptions/edit/1',
    'javascript:alert(1)',
    'subscription:1',
  ])('does not read "%s"', text => {
    expect(referenceOf(text, urls)).toBeUndefined();
  });

  it('reads a link of any site if the address of the website is not known', () => {
    expect(
      referenceOf('https://example.ch/a/x', { editorURL: urls.editorURL })
    ).toEqual({ type: 'article', slug: 'x' });
  });
});

describe('links', () => {
  it.each([
    ['article', `https://editor.example.ch/articles/edit/${id}`],
    ['page', `https://editor.example.ch/pages/edit/${id}`],
    ['event', `https://editor.example.ch/events/edit/${id}`],
    ['author', `https://editor.example.ch/authors/edit/${id}`],
  ] as const)('leads to the editor for %s', (type, expected) => {
    expect(editorLink(type, id, urls)).toBe(expected);
  });

  it.each([
    ['https://example.ch/a/x', 'https://example.ch/a/x'],
    ['/a/x', 'https://example.ch/a/x'],
    ['', undefined],
    [null, undefined],
  ])('completes %s', (url, expected) => {
    expect(websiteLink(url, urls)).toBe(expected);
  });

  it('keeps a relative link if the address of the website is not known', () => {
    expect(websiteLink('/a/x', { editorURL: urls.editorURL })).toBe('/a/x');
  });
});

describe('markdownLink', () => {
  it.each([
    ['Budget', 'https://example.ch/a/b', '[Budget](https://example.ch/a/b)'],
    [
      'Die [neue]\n Zeit',
      'https://example.ch/a_(b)',
      '[Die \\[neue\\] Zeit](https://example.ch/a_%28b%29)',
    ],
    ['Budget', undefined, 'Budget'],
    ['Budget', 'javascript:alert(1)', 'Budget'],
  ])('%j and %s become %s', (title, url, link) => {
    expect(markdownLink(title, url)).toBe(link);
  });
});
