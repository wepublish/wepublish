import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { hasBlockStyle, isBreakBlock } from '@wepublish/block-content/website';
import { RichtextJSONDocument, toPlaintext } from '@wepublish/richtext';
import {
  FullBlockFragment,
  FullBreakBlockFragment,
} from '@wepublish/website/api';
import {
  BuilderBreakBlockProps,
  Button,
  Image,
  Link,
} from '@wepublish/website/builder';
import { allPass } from 'ramda';

import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { BreakContent, BreakTitle } from '../break-blocks/break-content';
import { contentMaxWidth, fullGridBleed } from '../page-columns';

export const isFeature = (
  block: Partial<Pick<FullBlockFragment, '__typename'>>
): block is FullBreakBlockFragment =>
  allPass([hasBlockStyle(WepBlockStyles.Feature), isBreakBlock])(block);

const tagPattern = /#(\S+)/g;

/**
 * Splits the text from the editor into paragraphs and tags: every word with
 * a # in front is a tag, the rest stays text.
 */
export const splitTags = (
  richText: RichtextJSONDocument | null | undefined
) => {
  const paragraphs = (richText?.content ?? []).map(
    node => toPlaintext([node]) ?? ''
  );

  return {
    tags: paragraphs.flatMap(paragraph =>
      Array.from(paragraph.matchAll(tagPattern), ([, tag]) => tag)
    ),
    paragraphs: paragraphs
      .map(paragraph => paragraph.replace(tagPattern, '').trim())
      .filter(Boolean),
  };
};

type ImageSide = 'left' | 'right' | 'none';

export const FeatureWrapper = styled('section', {
  shouldForwardProp: prop => prop !== 'imageSide',
})<{ imageSide: ImageSide }>(({ theme, imageSide }) => [
  {
    display: 'grid',
    gap: theme.spacing(5),
    alignItems: 'center',
    [theme.breakpoints.up('md')]: {
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
      gap: theme.spacing(3.75),
    },
  },
  imageSide === 'none' ?
    // Without image: one column in the middle of the page
    {
      [theme.breakpoints.up('md')]: {
        gridTemplateColumns: 'minmax(0, 1fr)',
        width: '100%',
        maxWidth: `calc(min(100%, ${contentMaxWidth(theme)}) * ${theme.layout.columns.text})`,
        marginInline: 'auto',
      },
    }
    // With image: all 12 columns, as wide as the navbar
  : fullGridBleed(theme),
]);

export const FeatureImage = styled(Image, {
  shouldForwardProp: prop => prop !== 'imageRight',
})<{ imageRight: boolean }>`
  width: 100%;
  height: auto;

  ${({ theme, imageRight }) =>
    imageRight && {
      [theme.breakpoints.up('md')]: {
        order: 1,
      },
    }}
`;

export const FeatureText = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: ${({ theme }) => theme.spacing(3.75, 0, 0)};
`;

export const FeatureTags = styled('ul')`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(1.875, 1.25)};
  margin: ${({ theme }) => theme.spacing(3.75, 0, 0)};
  padding: 0;
  list-style: none;
`;

export const FeatureTag = styled('li')`
  ${({ theme }) => theme.typography.caption as CSSObject}
  padding: ${({ theme }) => theme.spacing(0.625, 1.875)};
  border-radius: ${({ theme }) => theme.layout.radius.pill}px;
  background-color: ${({ theme }) => theme.palette.primary.light};
`;

export const FeatureButton = styled(Button)`
  margin-top: ${({ theme }) => theme.spacing(7.5)};
`;

/**
 * An image next to a title, the tags and a button. The tags are the words
 * with a # in front in the text of the block.
 */
export const Feature = ({
  imageRight,
  className,
  text,
  richText,
  image,
  hideButton,
  linkText,
  linkURL,
  linkTarget,
}: BuilderBreakBlockProps & {
  /** Features in a row alternate: the image left, then right */
  imageRight?: boolean;
}) => {
  const { tags, paragraphs } = splitTags(richText);
  const imageSide: ImageSide =
    !image ? 'none'
    : imageRight ? 'right'
    : 'left';

  return (
    <FeatureWrapper
      className={className}
      imageSide={imageSide}
      // A plain attribute for the tests, the styles use imageSide
      data-image={imageSide}
    >
      {image && (
        <FeatureImage
          image={image}
          imageRight={imageSide === 'right'}
        />
      )}

      <BreakContent>
        {text && <BreakTitle level="h2">{text}</BreakTitle>}

        {paragraphs.map((paragraph, index) => (
          <FeatureText key={index}>{paragraph}</FeatureText>
        ))}

        {tags.length > 0 && (
          <FeatureTags>
            {tags.map((tag, index) => (
              <FeatureTag key={index}>{tag}</FeatureTag>
            ))}
          </FeatureTags>
        )}

        {!hideButton && linkURL && linkText && (
          <FeatureButton
            variant="primary"
            disableRipple
            LinkComponent={Link}
            href={linkURL}
            target={linkTarget ?? undefined}
          >
            {linkText}
          </FeatureButton>
        )}
      </BreakContent>
    </FeatureWrapper>
  );
};
