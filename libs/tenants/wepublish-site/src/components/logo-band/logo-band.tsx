import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  isFilledTeaser,
  selectTeaserImage,
  selectTeaserPreTitle,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderTeaserSlotsBlockProps,
  Button,
  Image,
  Link,
} from '@wepublish/website/builder';
import { RefObject, useRef } from 'react';

import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { fullBleedBackground, fullGridBleed } from '../page-columns';
import { useLogoBandScroll } from './use-logo-band-scroll';

// The box a logo fits in (Figma design, file "Website", frame "Logo band")
const logoBox = {
  xs: { width: 64, height: 28 },
  md: { width: 80, height: 35 },
};

export const isLogoBand = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.LogoBand)({ blockStyle });

export const LogoBandWrapper = styled('section')`
  // The dark colour over the full viewport width
  ${({ theme }) => fullBleedBackground(theme.palette.primary.dark)}
  display: grid;
  gap: ${({ theme }) => theme.spacing(3.75)};
  padding: ${({ theme }) => theme.spacing(3.75, 0)};
  color: ${({ theme }) => theme.palette.common.white};
`;

export const LogoBandHeader = styled('div')`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: ${({ theme }) => theme.spacing(2)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }

  // All 12 columns, as wide as the navbar
  ${({ theme }) => fullGridBleed(theme)}
`;

export const LogoBandTitle = styled('h2')`
  ${({ theme }) => theme.typography.caption as CSSObject}
  margin: 0;
`;

// Runs from the left to the right edge of the viewport and scrolls sideways
export const LogoBandViewport = styled('div')`
  margin-inline: calc(50% - 50vw);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  cursor: grab;
  user-select: none;

  &::-webkit-scrollbar {
    display: none;
  }

  // useLogoBandScroll sets the attribute while dragging, without a re-render
  &[data-dragging='true'] {
    cursor: grabbing;
  }
`;

export const LogoBandTrack = styled('div')`
  display: flex;
  width: max-content;
`;

export const LogoBandList = styled('ul', {
  shouldForwardProp: prop => prop !== 'isCopy',
})<{ isCopy: boolean }>`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(3.75)};
  margin: 0;
  padding: ${({ theme }) => theme.spacing(0, 3.75, 0, 0)};
  list-style: none;

  ${({ theme }) => theme.breakpoints.up('md')} {
    gap: ${({ theme }) => theme.spacing(6.25)};
    padding-right: ${({ theme }) => theme.spacing(6.25)};
  }

  // Only the moving band needs a second set of logos
  ${({ isCopy }) =>
    isCopy && {
      '@media (prefers-reduced-motion: reduce)': {
        display: 'none',
      },
    }}
`;

export const LogoBandLink = styled(Link)`
  display: flex;
  align-items: center;
  justify-content: center;
  width: ${logoBox.xs.width}px;
  height: ${logoBox.xs.height}px;
  cursor: inherit;
  -webkit-user-drag: none;

  ${({ theme }) => theme.breakpoints.up('md')} {
    width: ${logoBox.md.width}px;
    height: ${logoBox.md.height}px;
  }
`;

export const LogoBandImage = styled(Image)`
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
  // Every logo in white, whatever colour it was uploaded in
  filter: brightness(0) invert(1);
  pointer-events: none;
`;

const hostname = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const logoName = (teaser: FullTeaserFragment) => {
  const image = selectTeaserImage(teaser);

  return (
    selectTeaserTitle(teaser) ||
    image?.description ||
    image?.title ||
    hostname(selectTeaserUrl(teaser) ?? '')
  );
};

const LogoList = ({
  logos,
  isCopy,
  listRef,
}: {
  logos: FullTeaserFragment[];
  isCopy?: boolean;
  listRef?: RefObject<HTMLUListElement | null>;
}) => (
  <LogoBandList
    ref={listRef}
    isCopy={!!isCopy}
    aria-hidden={isCopy || undefined}
  >
    {logos.map((teaser, index) => {
      const image = selectTeaserImage(teaser);

      return (
        <li key={index}>
          <LogoBandLink
            underline="none"
            href={selectTeaserUrl(teaser) ?? undefined}
            target={selectTeaserTarget(teaser) ?? undefined}
            aria-label={logoName(teaser)}
            tabIndex={isCopy ? -1 : undefined}
            draggable={false}
          >
            {image && <LogoBandImage image={image} />}
          </LogoBandLink>
        </li>
      );
    })}
  </LogoBandList>
);

/**
 * The logos of the media in a band that runs endlessly. A teaser without
 * image is the button next to the title, with its pre-title as label.
 */
export const LogoBand = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => {
  const filledTeasers = teasers.filter(isFilledTeaser);
  const logos = filledTeasers.filter(teaser => selectTeaserImage(teaser));
  const callToAction = filledTeasers.find(teaser => !selectTeaserImage(teaser));
  const callToActionLabel = callToAction && selectTeaserPreTitle(callToAction);
  const callToActionUrl = callToAction && selectTeaserUrl(callToAction);
  const viewportRef = useRef<HTMLDivElement>(null);
  const firstListRef = useRef<HTMLUListElement>(null);
  const scrollHandlers = useLogoBandScroll(viewportRef, firstListRef);

  return (
    <LogoBandWrapper className={className}>
      {logos.length > 0 && (
        <LogoBandViewport
          ref={viewportRef}
          {...scrollHandlers}
        >
          <LogoBandTrack>
            <LogoList
              logos={logos}
              listRef={firstListRef}
            />
            <LogoList
              logos={logos}
              isCopy
            />
          </LogoBandTrack>
        </LogoBandViewport>
      )}

      {(title || callToActionLabel) && (
        <LogoBandHeader>
          {title && <LogoBandTitle>{title}</LogoBandTitle>}

          {callToActionLabel && callToActionUrl && (
            <Button
              variant="tertiary"
              color="inherit"
              disableRipple
              LinkComponent={Link}
              href={callToActionUrl}
              target={selectTeaserTarget(callToAction) ?? undefined}
            >
              {callToActionLabel}
            </Button>
          )}
        </LogoBandHeader>
      )}
    </LogoBandWrapper>
  );
};
