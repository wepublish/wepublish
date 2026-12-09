import { Theme } from '@emotion/react';
import styled from '@emotion/styled';
import { isBreakBlock } from '@wepublish/block-content/website';
import {
  FullBlockFragment,
  FullBreakBlockFragment,
} from '@wepublish/website/api';
import {
  BuilderBreakBlockProps,
  Button,
  Image,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';

import { WepBlockStyles } from '../block-styles/wep-block-styles';
import {
  BreakContent,
  BreakText,
  breakTextMaxWidth,
  BreakTitle,
} from './break-content';

// Sizes of the Figma design (file "Website", component "Attention Catcher")
const imageMaxWidth = 451;
const imageMaxHeight = { xs: 260, md: 420 };

/** One block style per colour of We.Publish; the editor picks the colour with the style */
const colours: Record<string, (theme: Theme) => string> = {
  [WepBlockStyles.AttentionCatcher]: theme => theme.palette.primary.main,
  [WepBlockStyles.AttentionCatcherMint]: theme => theme.palette.primary.light,
  [WepBlockStyles.AttentionCatcherRose]: theme => theme.palette.rose.main,
  [WepBlockStyles.AttentionCatcherBlue]: theme => theme.palette.blue.main,
};

export const isAttentionCatcher = (
  block: Partial<Pick<FullBlockFragment, '__typename'>>
): block is FullBreakBlockFragment =>
  isBreakBlock(block) && !!block.blockStyle && block.blockStyle in colours;

export const AttentionCatcherWrapper = styled('section', {
  shouldForwardProp: prop => prop !== 'colour' && prop !== 'hasImage',
})<{ colour: (theme: Theme) => string; hasImage: boolean }>`
  display: grid;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(4)};
  padding: ${({ theme }) => theme.spacing(4, 3)};
  border-radius: ${({ theme }) => theme.layout.radius.card}px;
  background-color: ${({ theme, colour }) => colour(theme)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: ${({ hasImage }) =>
      hasImage ?
        `minmax(0, ${imageMaxWidth}px) minmax(0, 1fr)`
      : `minmax(0, ${breakTextMaxWidth}px)`};
    gap: ${({ theme }) => theme.spacing(6.25)};
    padding: ${({ theme }) => theme.spacing(6.875)};
  }
`;

// Rounded like a photo needs it; on an illustration with a transparent background the corners don't show
export const AttentionCatcherImage = styled(Image)`
  width: 100%;
  height: auto;
  max-height: ${imageMaxHeight.xs}px;
  object-fit: contain;
  border-radius: ${({ theme }) => theme.layout.radius.card}px;

  ${({ theme }) => theme.breakpoints.up('md')} {
    max-height: ${imageMaxHeight.md}px;
  }
`;

export const AttentionCatcherButton = styled(Button)`
  margin-top: ${({ theme }) => theme.spacing(7.5)};
`;

/**
 * A coloured box with an optional image (illustration or photo) next to the
 * title, the text and a button. The block style sets the colour.
 */
export const AttentionCatcher = ({
  className,
  blockStyle,
  text,
  richText,
  image,
  hideButton,
  linkText,
  linkURL,
  linkTarget,
}: BuilderBreakBlockProps) => {
  const {
    blocks: { RichText },
  } = useWebsiteBuilder();
  const hasText = !!richText?.content?.length;

  return (
    <AttentionCatcherWrapper
      className={className}
      colour={
        colours[blockStyle ?? ''] ?? colours[WepBlockStyles.AttentionCatcher]
      }
      hasImage={!!image}
    >
      {image && <AttentionCatcherImage image={image} />}

      <BreakContent>
        {text && <BreakTitle level="h2">{text}</BreakTitle>}

        {hasText && (
          <BreakText space={2.5}>
            <RichText richText={richText} />
          </BreakText>
        )}

        {!hideButton && linkURL && linkText && (
          <AttentionCatcherButton
            variant="primary"
            disableRipple
            LinkComponent={Link}
            href={linkURL}
            target={linkTarget ?? undefined}
          >
            {linkText}
          </AttentionCatcherButton>
        )}
      </BreakContent>
    </AttentionCatcherWrapper>
  );
};
