import { CSSObject, Theme } from '@emotion/react';
import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import {
  hasBlockStyle,
  isFilledTeaser,
  selectTeaserPreTitle,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderTeaserSlotsBlockProps,
  Button,
  Link,
} from '@wepublish/website/builder';

import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { fullBleedBackground } from '../page-columns';

export const isHeroLinks = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.HeroLinks)({ blockStyle });

/**
 * The colour of the hero, also over the space between the hero and its links
 * (1px more against a hairline seam)
 */
const heroLinksBackground = (theme: Theme) =>
  theme.breakpoints.keys.reduce<CSSObject>((style, key) => {
    const factor = theme.layout.space.heroLinks[key];

    if (factor === undefined) {
      return style;
    }

    const background = fullBleedBackground(
      theme.palette.primary.main,
      `calc(${theme.spacing(factor)} + 1px)`
    );

    return key === 'xs' ?
        { ...style, ...background }
      : { ...style, [theme.breakpoints.up(key)]: background };
  }, {});

export const HeroLinksWrapper = styled('section')`
  ${({ theme }) => heroLinksBackground(theme)}
  padding-bottom: ${({ theme }) => theme.spacing(8)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    padding-bottom: ${({ theme }) => theme.spacing(16)};
  }
`;

// Below each other: the titles in one column, the buttons right aligned in a
// second one, at least 30px (20px on phones) away from the longest title
export const HeroLinkList = styled('div')`
  display: grid;
  grid-template-columns: max-content max-content;
  justify-content: start;
  column-gap: ${({ theme }) => theme.spacing(2.5)};
  row-gap: ${({ theme }) => theme.spacing(4)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    column-gap: ${({ theme }) => theme.spacing(3.75)};
  }

  ${({ theme }) => theme.breakpoints.up('md')} {
    display: flex;
    flex-direction: row;
    gap: ${({ theme }) => theme.spacing(6.25)};
  }
`;

export const HeroLinkWrapper = styled('article', {
  shouldForwardProp: prop => prop !== 'withDivider',
})<{ withDivider: boolean }>`
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: end;

  // Title above the button, so that the three links fit next to each other
  ${({ theme }) => theme.breakpoints.up('md')} {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: flex-start;
    gap: ${({ theme }) => theme.spacing(1.875)};
  }

  ${({ theme, withDivider }) =>
    withDivider && {
      [theme.breakpoints.up('md')]: {
        borderLeft: `${theme.layout.borderWidth.thin}px solid ${theme.palette.common.black}`,
        paddingLeft: theme.spacing(6.25),
      },
    }}

  ${({ theme }) => theme.breakpoints.up('lg')} {
    flex-direction: row;
    align-items: flex-end;
    gap: ${({ theme }) => theme.spacing(3.75)};
  }
`;

export const HeroLinkTitle = styled('h2')`
  margin: 0;
  // As wide as the longest word: "Gründen &" / "Transformieren"
  width: min-content;
  word-break: normal;
`;

export const HeroLinkButton = styled(Button)`
  flex-shrink: 0;
  // Right aligned in the column of the buttons on small screens
  justify-self: end;
`;

export const HeroLink = ({
  teaser,
  withDivider,
}: {
  teaser: FullTeaserFragment;
  /** A line on its left, next to the link before it */
  withDivider: boolean;
}) => {
  const title = selectTeaserTitle(teaser);
  const label = selectTeaserPreTitle(teaser);
  const href = selectTeaserUrl(teaser);
  const target = selectTeaserTarget(teaser) ?? undefined;

  return (
    <HeroLinkWrapper withDivider={withDivider}>
      {title && (
        <Typography
          variant="h4"
          component={HeroLinkTitle}
        >
          {title}
        </Typography>
      )}

      {href && label && (
        <HeroLinkButton
          variant="tertiary"
          disableRipple
          LinkComponent={Link}
          href={href}
          target={target}
        >
          {label}
        </HeroLinkButton>
      )}
    </HeroLinkWrapper>
  );
};

/** The links right below the hero, e.g. "We.Start", on its colour */
export const HeroLinks = ({
  className,
  teasers,
}: BuilderTeaserSlotsBlockProps) => (
  <HeroLinksWrapper className={className}>
    <HeroLinkList>
      {teasers.filter(isFilledTeaser).map((teaser, index) => (
        <HeroLink
          key={index}
          teaser={teaser}
          withDivider={index > 0}
        />
      ))}
    </HeroLinkList>
  </HeroLinksWrapper>
);
