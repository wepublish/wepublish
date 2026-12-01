import styled from '@emotion/styled';
import {
  hasBlockStyle,
  selectTeaserImage,
  selectTeaserTarget,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import {
  BuilderTeaserProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { allPass } from 'ramda';

import { TeaserImage, TeaserWrapper } from './tsri-teaser';
import { TsriTeaserType } from './tsri-teaser-type';

export const isTeaserImageOnly = allPass([
  ({ blockStyle }: BuilderTeaserProps) =>
    hasBlockStyle(TsriTeaserType.ImageOnly)({ blockStyle }),
]);

export const TeaserImageOnlyWrapper = styled(TeaserWrapper)`
  aspect-ratio: 2.06;
  width: 100%;
  border-radius: 1cqw;
  cursor: default;

  a {
    display: contents;
  }

  img {
    display: block;
  }
`;

export const TeaserImageOnly = ({
  teaser,
  alignment,
  className,
}: BuilderTeaserProps) => {
  const {
    elements: { Link },
  } = useWebsiteBuilder();
  const image = teaser && selectTeaserImage(teaser);
  const href = teaser && selectTeaserUrl(teaser);
  const target = (teaser && selectTeaserTarget(teaser)) ?? undefined;

  if (!image) {
    return null;
  }

  const picture = <TeaserImage image={image} />;

  return (
    <TeaserImageOnlyWrapper
      {...alignment}
      className={className}
    >
      {href ?
        <Link
          href={href}
          target={target}
        >
          {picture}
        </Link>
      : picture}
    </TeaserImageOnlyWrapper>
  );
};
