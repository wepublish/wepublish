import { screen } from '@testing-library/react';
import {
  mockBreakBlock,
  mockImageBlock,
  mockQuoteBlock,
  mockRichTextBlock,
  mockTeaserSlotsBlock,
  mockTitleBlock,
  mockYouTubeVideoBlock,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { FullBlockFragment } from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { createElement } from 'react';

import theme from '../theme';
import { wepublishSiteTenant } from '../wepublish-site-tenant';
import { WepBlockStyles } from './block-styles/wep-block-styles';
import {
  articleColumn,
  blockSpace,
  isReadingText,
  isVideoOrItsTitle,
  pageColumn,
} from './wep-block-renderer';
import { blockSpaceStyle } from './wep-main-spacer';

const slots = (blockStyle: string | null) =>
  mockTeaserSlotsBlock({ blockStyle, teasers: [] });
const breakBlock = (blockStyle: string | null) =>
  mockBreakBlock({ blockStyle });

const hero = breakBlock(WepBlockStyles.Hero);
const heroLinks = slots(WepBlockStyles.HeroLinks);
const logoBand = slots(WepBlockStyles.LogoBand);
const latestNews = slots(WepBlockStyles.LatestNews);
const networkNews = slots(WepBlockStyles.NetworkNews);
const text = mockRichTextBlock();
const video = mockYouTubeVideoBlock();
const title = mockTitleBlock();
const image = mockImageBlock();
const quote = mockQuoteBlock();

describe('isVideoOrItsTitle', () => {
  it('is true for a video', () => {
    expect(isVideoOrItsTitle(mockYouTubeVideoBlock())).toBe(true);
  });

  it('is true for a text right before a video, its title', () => {
    expect(
      isVideoOrItsTitle(mockRichTextBlock(), mockYouTubeVideoBlock())
    ).toBe(true);
  });

  it('is false for a text before anything else', () => {
    expect(isVideoOrItsTitle(mockRichTextBlock(), mockQuoteBlock())).toBe(
      false
    );
    expect(isVideoOrItsTitle(mockRichTextBlock())).toBe(false);
  });
});

describe('isReadingText', () => {
  it('is true for a text', () => {
    expect(isReadingText(mockRichTextBlock(), mockQuoteBlock())).toBe(true);
    expect(isReadingText(mockRichTextBlock())).toBe(true);
  });

  it('is false for the title of a video', () => {
    expect(isReadingText(mockRichTextBlock(), mockYouTubeVideoBlock())).toBe(
      false
    );
  });

  it('is false for other blocks', () => {
    expect(isReadingText(mockQuoteBlock())).toBe(false);
  });
});

describe('pageColumn', () => {
  it.each<[string, string, FullBlockFragment, FullBlockFragment | undefined]>([
    ['a text to read', 'text', text, quote],
    ['the last text', 'text', text, undefined],
    ['the title of a video', 'full', text, video],
    ['a video', 'full', video, undefined],
    ['a title block', 'full', title, text],
    ['a plain break block', 'full', breakBlock(null), undefined],
    ['the hero', 'full', hero, undefined],
    ['a feature', 'full', breakBlock(WepBlockStyles.Feature), undefined],
    [
      'an attention catcher',
      'full',
      breakBlock(WepBlockStyles.AttentionCatcherRose),
      undefined,
    ],
    ...[
      WepBlockStyles.HeroLinks,
      WepBlockStyles.LogoBand,
      WepBlockStyles.TeaserCards,
      WepBlockStyles.LatestNews,
      WepBlockStyles.NetworkNews,
      WepBlockStyles.EventList,
      WepBlockStyles.MediaList,
      WepBlockStyles.Offers,
      WepBlockStyles.ArticleList,
      WepBlockStyles.People,
      WepBlockStyles.PeopleList,
    ].map(
      style =>
        [
          `teaser slots in the style ${style}`,
          'full',
          slots(style),
          undefined,
        ] as [string, string, FullBlockFragment, undefined]
    ),
    ['plain teaser slots', 'narrow', slots(null), undefined],
    [
      'teaser slots in another style',
      'narrow',
      slots(WepBlockStyles.TeaserNews),
      undefined,
    ],
    ['a quote', 'narrow', quote, undefined],
    ['an image', 'narrow', image, undefined],
  ])('puts %s in the %s column', (_, column, block, nextBlock) => {
    expect(pageColumn(block, nextBlock)).toBe(column);
  });
});

describe('articleColumn', () => {
  it.each<
    [
      string,
      string,
      FullBlockFragment,
      FullBlockFragment | undefined,
      FullBlockFragment | undefined,
    ]
  >([
    ['the image right after the title', 'intro', image, title, text],
    ['an image after a text', 'full', image, text, undefined],
    ['a text to read', 'text', text, image, quote],
    ['the title of a video', 'full', text, image, video],
    ['a quote', 'quote', quote, text, text],
    ['the title block', 'full', title, undefined, image],
    ['a video', 'full', video, text, undefined],
  ])('puts %s in the %s column', (_, column, block, prevBlock, nextBlock) => {
    expect(articleColumn(block, prevBlock, nextBlock)).toBe(column);
  });
});

describe('blockSpace', () => {
  it.each<[string, string | undefined, FullBlockFragment[], number]>([
    ['the first block', undefined, [hero, heroLinks], 0],
    ['the hero links after the hero', 'heroLinks', [hero, heroLinks], 1],
    [
      'the logo band after the hero links',
      'flush',
      [hero, heroLinks, logoBand],
      2,
    ],
    ['a video after its text', 'videoAfterText', [title, text, video], 2],
    [
      'a video after its text on the home page',
      'videoAfterText',
      [hero, text, video],
      2,
    ],
    [
      'the block after the logo band',
      'afterLogoBand',
      [hero, logoBand, latestNews],
      2,
    ],
    [
      'the network news after the latest news',
      'networkAfterNews',
      [hero, latestNews, networkNews],
      2,
    ],
    [
      'any other block of the home page',
      'homeBlock',
      [hero, latestNews, text],
      2,
    ],
    [
      'the network news without a hero',
      undefined,
      [title, latestNews, networkNews],
      2,
    ],
    ['a block of a page without hero', undefined, [title, text, quote], 2],
    ['a block outside of the list', undefined, [], 3],
  ])('gives %s the space %s', (_, space, blocks, index) => {
    expect(blockSpace(blocks, index)).toBe(space);
  });
});

describe('blockSpaceStyle', () => {
  const md = theme.breakpoints.up('md');
  const lg = theme.breakpoints.up('lg');

  it('leaves the gap between the blocks without a space', () => {
    expect(blockSpaceStyle(theme, undefined)).toEqual({});
  });

  it('replaces the gap between the blocks with the space of the theme', () => {
    expect(blockSpaceStyle(theme, 'homeBlock')).toEqual({
      marginTop: 'calc(60px - var(--block-gap))',
      [md]: { marginTop: 'calc(180px - var(--block-gap))' },
      [lg]: { marginTop: 'calc(250px - var(--block-gap))' },
    });
    expect(blockSpaceStyle(theme, 'heroLinks')).toEqual({
      marginTop: 'calc(40px - var(--block-gap))',
      [md]: { marginTop: 'calc(120px - var(--block-gap))' },
    });
  });

  it('sets the block after the logo band closer on wide screens', () => {
    expect(blockSpaceStyle(theme, 'afterLogoBand')).toEqual({
      marginTop: 'calc(60px - var(--block-gap))',
      [md]: { marginTop: 'calc(180px - var(--block-gap))' },
      [lg]: { marginTop: 'calc(180px - var(--block-gap))' },
    });
  });

  it('sets the network news and a video closer to the block above', () => {
    expect(blockSpaceStyle(theme, 'networkAfterNews')).toEqual({
      marginTop: 'calc(60px - var(--block-gap))',
      [md]: { marginTop: 'calc(120px - var(--block-gap))' },
    });
    expect(blockSpaceStyle(theme, 'videoAfterText')).toEqual({
      marginTop: 'calc(30px - var(--block-gap))',
      [md]: { marginTop: 'calc(60px - var(--block-gap))' },
    });
  });

  it('lets a flush block overlap the one above by a hairline', () => {
    expect(blockSpaceStyle(theme, 'flush')).toEqual({
      marginTop: 'calc(-1px - var(--block-gap))',
    });
  });
});

describe('WepBlockRenderer', () => {
  const Blocks = ({
    blocks,
    type,
  }: {
    blocks: FullBlockFragment[];
    type: 'Page' | 'Article';
  }) => {
    const {
      blocks: { Blocks },
    } = useWebsiteBuilder();

    return createElement(Blocks, { blocks, type });
  };

  const renderBlocks = (
    blocks: FullBlockFragment[],
    type: 'Page' | 'Article'
  ) =>
    renderWithProviders(createElement(Blocks, { blocks, type }), {
      tenant: wepublishSiteTenant,
    });

  const blockOf = (text: string) =>
    screen.getByText(text).closest('.MuiContainer-root') as HTMLElement;

  // The test screen (1024px) is md
  it('sets a text of a page in the column of the text, in the middle', () => {
    renderBlocks(
      [
        mockTitleBlock({ title: 'Über uns', lead: null, preTitle: null }),
        mockQuoteBlock({ quote: 'Gut.', author: null, image: null }),
      ],
      'Page'
    );

    const titleStyle = getComputedStyle(blockOf('Über uns'));
    const quoteStyle = getComputedStyle(blockOf('Gut.'));

    expect(titleStyle.maxWidth).toBe('none');
    expect(titleStyle.justifyContent).toBe('center');
    expect(titleStyle.gridTemplateColumns).toBe(
      `minmax(auto, ${theme.breakpoints.values.lg}px)`
    );
    expect(quoteStyle.gridTemplateColumns).toBe(
      `minmax(auto, calc(${theme.breakpoints.values.lg}px - 128px))`
    );
  });

  it('leaves no styles of its own in the blocks of an article but their column', () => {
    renderBlocks(
      [
        mockTitleBlock({ title: 'Über uns', lead: null, preTitle: null }),
        mockQuoteBlock({ quote: 'Gut.', author: null, image: null }),
      ],
      'Article'
    );

    const quote = screen.getByText('Gut.');
    const column = quote.closest('figure')?.parentElement as HTMLElement;

    expect(quote.closest('.MuiContainer-root')).toBeNull();
    expect(getComputedStyle(column).width).toBe(
      `calc(100% * ${theme.layout.columns.quote})`
    );
  });
});
