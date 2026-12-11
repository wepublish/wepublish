import styled from '@emotion/styled';
import {
  BlockRenderer,
  isBreakBlock,
  isImageBlock,
  isQuoteBlock,
  isRichTextBlock,
  isTeaserSlotsBlock,
  isTitleBlock,
  isYouTubeVideoBlock,
} from '@wepublish/block-content/website';
import { ImageContext } from '@wepublish/image/website';
import { FullBlockFragment } from '@wepublish/website/api';
import {
  BuilderBlockRendererProps,
  BuilderBlocksProps,
  BuilderBreakBlockProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { cond } from 'ramda';
import { createContext, JSX, memo, useContext, useMemo } from 'react';

import { WepBlockStyles } from './block-styles/wep-block-styles';
import {
  AttentionCatcher,
  isAttentionCatcher,
} from './break-blocks/attention-catcher';
import { Feature, isFeature } from './feature/feature';
import { Hero, isHero } from './hero/hero';
import { isHeroLinks } from './hero/hero-links';
import { isLatestNews } from './latest-news/latest-news';
import { isLogoBand } from './logo-band/logo-band';
import { isNetworkNews } from './network-news/network-news';
import { BlockSpace, MainSpacer, PageColumn } from './wep-main-spacer';

/** All blocks of the page and the position of the one being rendered, e.g. to know that a text is the title of a video */
const BlockPositionContext = createContext<{
  blocks: FullBlockFragment[];
  index: number;
}>({ blocks: [], index: 0 });

const isFeatureWithImage = (block: FullBlockFragment) =>
  isFeature(block) && !!block.image;

/**
 * How many features with image come right before the one at `index`: features
 * in a row alternate their image, any other block (also a feature without image)
 * starts from the left again.
 */
export const featuresBefore = (blocks: FullBlockFragment[], index: number) => {
  let count = 0;

  while (
    index - count - 1 >= 0 &&
    isFeatureWithImage(blocks[index - count - 1])
  ) {
    count++;
  }

  return count;
};

/** A video and the text right before it (its title) are as wide as the hero */
export const isVideoOrItsTitle = (
  block: FullBlockFragment,
  nextBlock?: FullBlockFragment
) =>
  isYouTubeVideoBlock(block) ||
  (isRichTextBlock(block) && !!nextBlock && isYouTubeVideoBlock(nextBlock));

/** A text to read (not the title of a video) gets the narrowest column, so that its lines stay short */
export const isReadingText = (
  block: FullBlockFragment,
  nextBlock?: FullBlockFragment
) => isRichTextBlock(block) && !isVideoOrItsTitle(block, nextBlock);

/** Teaser slots styles that are as wide as the hero */
const wideBlockStyles = new Set<string>([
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
]);

/**
 * The column of a block of a page: a text to read in the column of the text,
 * the blocks of the design as wide as the hero, anything else a little narrower
 */
export const pageColumn = (
  block: FullBlockFragment,
  nextBlock?: FullBlockFragment
): PageColumn => {
  if (isReadingText(block, nextBlock)) {
    return 'text';
  }

  if (
    isBreakBlock(block) ||
    isTitleBlock(block) ||
    isVideoOrItsTitle(block, nextBlock) ||
    (isTeaserSlotsBlock(block) &&
      !!block.blockStyle &&
      wideBlockStyles.has(block.blockStyle))
  ) {
    return 'full';
  }

  return 'narrow';
};

/**
 * The column of a block of an article (columns of the design): the image of
 * the intro, the text, a quote, anything else as wide as the hero. The title
 * block sizes itself.
 */
export type ArticleColumn = 'intro' | 'text' | 'quote' | 'full';

export const articleColumn = (
  block: FullBlockFragment,
  prevBlock?: FullBlockFragment,
  nextBlock?: FullBlockFragment
): ArticleColumn => {
  if (isImageBlock(block) && !!prevBlock && isTitleBlock(prevBlock)) {
    return 'intro';
  }

  if (isReadingText(block, nextBlock)) {
    return 'text';
  }

  if (isQuoteBlock(block)) {
    return 'quote';
  }

  return 'full';
};

/**
 * The room above the block at `index` of a page, when it is not the gap
 * between the blocks: closer to the block it belongs to, or more room between
 * the blocks of the home page (the page with the hero)
 */
export const blockSpace = (
  blocks: FullBlockFragment[],
  index: number
): BlockSpace | undefined => {
  const block = blocks[index];
  const prevBlock = blocks[index - 1];

  if (!block || !prevBlock) {
    return undefined;
  }

  if (isHeroLinks(block) && isHero(prevBlock)) {
    return 'heroLinks';
  }

  if (isLogoBand(block) && isHeroLinks(prevBlock)) {
    return 'flush';
  }

  if (isYouTubeVideoBlock(block) && isRichTextBlock(prevBlock)) {
    return 'videoAfterText';
  }

  if (!blocks.some(isHero)) {
    return undefined;
  }

  if (isLogoBand(prevBlock)) {
    return 'afterLogoBand';
  }

  if (isNetworkNews(block) && isLatestNews(prevBlock)) {
    return 'networkAfterNews';
  }

  return 'homeBlock';
};

/** From md, a block of an article in its column (centred, the intro on the left) */
export const BlockColumn = styled('div', {
  shouldForwardProp: prop => prop !== 'column',
})<{ column: ArticleColumn }>(({ theme, column }) =>
  column === 'full' ?
    {}
  : {
      [theme.breakpoints.up('md')]: {
        width: `calc(100% * ${theme.layout.columns[column]})`,
        justifySelf: column === 'intro' ? 'start' : 'center',
      },
    }
);

export const WepBlockRenderer = (props: BuilderBlockRendererProps) => {
  const { blocks, index } = useContext(BlockPositionContext);
  const prevBlock = blocks[index - 1];
  const nextBlock = blocks[index + 1];

  const extraBlockMap = useMemo(
    () =>
      cond([
        [isHero, (block: BuilderBreakBlockProps) => <Hero {...block} />],
        [
          isFeature,
          (block: BuilderBreakBlockProps) => (
            <Feature
              {...block}
              imageRight={featuresBefore(blocks, index) % 2 === 1}
            />
          ),
        ],
        [
          isAttentionCatcher,
          (block: BuilderBreakBlockProps) => <AttentionCatcher {...block} />,
        ],
      ]) as (block: FullBlockFragment) => JSX.Element | undefined,
    [blocks, index]
  );

  const content = extraBlockMap(props.block) ?? <BlockRenderer {...props} />;
  // A block nested in another one (e.g. of a block template) is not one of `blocks`
  const isNested = !!props.level;

  if (props.type === 'Page') {
    return (
      <MainSpacer
        maxWidth="lg"
        column={pageColumn(props.block, nextBlock)}
        space={isNested ? undefined : blockSpace(blocks, index)}
      >
        {content}
      </MainSpacer>
    );
  }

  if (isNested) {
    return content;
  }

  return (
    <BlockColumn column={articleColumn(props.block, prevBlock, nextBlock)}>
      {content}
    </BlockColumn>
  );
};

export const WepBlocks = memo(function WepBlocks({
  blocks,
  type,
}: BuilderBlocksProps) {
  const {
    blocks: { Renderer },
  } = useWebsiteBuilder();

  return (
    <>
      {blocks.map((block, index) => (
        <ImageContext.Provider
          key={index}
          value={
            // Above the fold images should be loaded with a high priority
            3 > index ?
              {
                fetchPriority: 'high',
                loading: 'eager',
              }
            : {}
          }
        >
          <BlockPositionContext.Provider value={{ blocks, index }}>
            <Renderer
              block={block}
              index={index}
              count={blocks.length}
              type={type}
            />
          </BlockPositionContext.Provider>
        </ImageContext.Provider>
      ))}
    </>
  );
});
