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

import {
  BreakContent,
  BreakText,
  breakTextMaxWidth,
  BreakTitle,
} from './break-content';

/** A break block without block style (styled ones are e.g. the hero or the attention catcher) */
export const isPlainBreakBlock = (block: Partial<FullBlockFragment>) =>
  isBreakBlock(block) && !(block as FullBreakBlockFragment).blockStyle;

export const WepBreakBlockWrapper = styled('section', {
  shouldForwardProp: prop => prop !== 'hasImage',
})<{ hasImage: boolean }>`
  display: grid;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(4)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: ${({ hasImage }) =>
      hasImage ?
        'minmax(0, 1fr) minmax(0, 1fr)'
      : `minmax(0, ${breakTextMaxWidth}px)`};
    gap: ${({ theme }) => theme.spacing(3.75)};
  }
`;

export const WepBreakBlockImage = styled(Image)`
  width: 100%;
  aspect-ratio: 622 / 400;
  object-fit: cover;
`;

export const WepBreakBlockButton = styled(Button)`
  margin-top: ${({ theme }) => theme.spacing(6.25)};
`;

/**
 * A break block without style: an optional image next to the title, the text
 * and a button (e.g. "Als Stiftung fördern wir Medienvielfalt").
 */
export const WepBreakBlock = ({
  className,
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
    <WepBreakBlockWrapper
      className={className}
      hasImage={!!image}
    >
      {image && <WepBreakBlockImage image={image} />}

      <BreakContent>
        {text && <BreakTitle level="h3">{text}</BreakTitle>}

        {hasText && (
          <BreakText space={3.75}>
            <RichText richText={richText} />
          </BreakText>
        )}

        {!hideButton && linkURL && linkText && (
          <WepBreakBlockButton
            variant="primary"
            disableRipple
            LinkComponent={Link}
            href={linkURL}
            target={linkTarget ?? undefined}
          >
            {linkText}
          </WepBreakBlockButton>
        )}
      </BreakContent>
    </WepBreakBlockWrapper>
  );
};
