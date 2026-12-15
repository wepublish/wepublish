import { SlimArticleFragment } from '@wepublish/website/api';
import { generateFeed } from './feed-generator';
import {
  mockArticle,
  mockArticleRevision,
  mockArticleRevisionAuthor,
  mockAuthor,
  mockImage,
  mockPaywall,
  mockRichTextBlock,
  mockRichTextParagraph,
} from '@wepublish/mocks/website';
import type { Feed } from 'feed';
import { faker } from '@faker-js/faker';

const author = mockAuthor();

const generate = generateFeed({
  id: 'https://wepublish.ch',
  copyright: 'We.Publish',
  title: 'We.Publish Feed',
  categories: ['foo', 'bar'],
  author: {
    name: author.name,
    link: author.url,
  },
  updated: new Date('2023-01-01'),
});

faker.seed(1);

it('should setup the feed', async () => {
  const articles = [
    mockArticle({ id: '1' }),
    mockArticle({ id: '2' }),
  ] as SlimArticleFragment[];

  expect(await generate(articles)).toMatchSnapshot();
});

it('should generate the RSS feed', async () => {
  const articles = [
    mockArticle({ id: '1' }),
    mockArticle({ id: '2' }),
  ] as SlimArticleFragment[];

  expect((await generate(articles)).rss2()).toMatchSnapshot();
});

it('should generate the atom feed', async () => {
  const articles = [
    mockArticle({ id: '1' }),
    mockArticle({ id: '2' }),
  ] as SlimArticleFragment[];

  expect((await generate(articles)).atom1()).toMatchSnapshot();
});

it('should generate the json feed', async () => {
  const articles = [
    mockArticle({ id: '1' }),
    mockArticle({ id: '2' }),
  ] as SlimArticleFragment[];

  expect((await generate(articles)).json1()).toMatchSnapshot();
});

it('should generate the json feed for articles with no authors', async () => {
  const articles = [
    mockArticle({
      id: '1',
      latest: {
        __typename: 'ArticleRevision',
        id: '1',
        publishedAt: new Date('2023-01-01').toISOString(),
        createdAt: new Date('2023-01-01').toISOString(),
        blocks: [],
        authors: [],
        properties: [],
        image: undefined,
        lead: 'Test lead',
        title: 'Test title',
        preTitle: null,
        socialMediaDescription: null,
        socialMediaImage: null,
        socialMediaTitle: null,
        canonicalUrl: null,
      },
    }),
  ] as SlimArticleFragment[];

  expect(() => generate(articles).then(f => f.json1())).not.toThrow();
});

it('should escape ampersands in image URLs for RSS feed', async () => {
  const imageWithSignature = mockImage();
  imageWithSignature.url =
    'https://example.com/image.jpg?quality=52&sig=7Qm1DF&format=webp';

  const articles = [
    mockArticle({
      id: '1',
      latest: {
        __typename: 'ArticleRevision',
        id: '1',
        publishedAt: new Date('2023-01-01').toISOString(),
        createdAt: new Date('2023-01-01').toISOString(),
        blocks: [],
        authors: [mockArticleRevisionAuthor()],
        properties: [],
        image: imageWithSignature,
        lead: 'Test lead',
        title: 'Test title',
        preTitle: 'Test pretitle',
        socialMediaDescription: 'Test social media description',
        socialMediaImage: imageWithSignature,
        socialMediaTitle: 'Test social media title',
        canonicalUrl: 'https://example.com',
      },
    }),
  ] as SlimArticleFragment[];

  const rss = (await generate(articles)).rss2();

  expect(rss).toContain('&amp;sig=');
  expect(rss).toContain('&amp;format=');
});

describe('the item content', () => {
  const article = (lead: string | null) =>
    mockArticle({
      id: '1',
      paywall: mockPaywall({ active: false }),
      latest: mockArticleRevision({
        lead,
        blocks: [
          mockRichTextBlock({ richText: mockRichTextParagraph('First body') }),
          mockRichTextBlock({ richText: mockRichTextParagraph('Second body') }),
        ],
      }),
    });

  const contentOf = (feed: Feed) =>
    JSON.parse(feed.json1()).items[0].content_html;

  it('carries only the lead in every format, even when the body is loaded', async () => {
    const feed = await generate([article('Only the lead')]);

    expect(feed.rss2()).toContain(
      '<content:encoded><![CDATA[Only the lead]]></content:encoded>'
    );
    expect(feed.atom1()).toContain('Only the lead');
    expect(contentOf(feed)).toBe('Only the lead');

    for (const body of [feed.rss2(), feed.atom1(), feed.json1()]) {
      expect(body).not.toContain('First body');
      expect(body).not.toContain('Second body');
    }
  });

  it('does not fall back to the body when the article has no lead', async () => {
    const feed = await generate([article(null)]);

    expect(contentOf(feed)).toBeUndefined();
    expect(feed.rss2()).not.toContain('<content:encoded>');
  });
});
