import { css } from '@emotion/react';
import styled from '@emotion/styled';
import { GlobalStyles, Theme, Typography } from '@mui/material';
import { hasBlockStyle, isBreakBlock } from '@wepublish/block-content/website';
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

import heroIllustration from '../../assets/hero-illustration.webp';
import { staticImageSrc } from '../../assets/static-image';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { fullBleedBackground } from '../page-columns';

// The widest the illustration gets (Figma design, file "Website", frame "Hero")
const illustrationMaxWidth = 482;

export const isHero = (
  block: Partial<Pick<FullBlockFragment, '__typename'>>
): block is FullBreakBlockFragment =>
  allPass([hasBlockStyle(WepBlockStyles.Hero), isBreakBlock])(block);

export const HeroWrapper = styled('section')`
  ${({ theme }) => fullBleedBackground(theme.palette.primary.main, '100vmax')}
  display: grid;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(5)};
  padding-top: ${({ theme }) => theme.spacing(2)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    // The image sits right next to the heading and takes the remaining space
    grid-template-columns: max-content minmax(0, ${illustrationMaxWidth}px);
    justify-content: start;
    column-gap: ${({ theme }) => theme.spacing(6)};
    padding-top: ${({ theme }) => theme.spacing(6)};
  }
`;

export const HeroContent = styled('div')`
  display: grid;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing(5)};
`;

// Breaks "Das Ökosystem / unabhängiger Medien." at every font size
export const HeroTitle = styled(Typography)`
  max-width: 11.5em;
`;

const illustrationStyles = css`
  width: 100%;
  max-width: ${illustrationMaxWidth}px;
  height: auto;
`;

export const HeroIllustration = styled('img')`
  ${illustrationStyles}
`;

export const HeroImage = styled(Image)`
  ${illustrationStyles}
  object-fit: contain;
`;

// The navbar above the hero takes its colour (also its language list)
const navbarSurface = (
  <GlobalStyles
    styles={(theme: Theme) => ({
      ':root': { '--navbar-surface': theme.palette.primary.main },
    })}
  />
);

export const Hero = ({
  className,
  text,
  image,
  hideButton,
  linkText,
  linkURL,
  linkTarget,
}: BuilderBreakBlockProps) => (
  <HeroWrapper className={className}>
    {navbarSurface}

    <HeroContent>
      {text && <HeroTitle variant="h1">{text}</HeroTitle>}

      {!hideButton && linkURL && linkText && (
        <Button
          variant="primary"
          disableRipple
          LinkComponent={Link}
          href={linkURL}
          target={linkTarget ?? undefined}
        >
          {linkText}
        </Button>
      )}
    </HeroContent>

    {image ?
      <HeroImage image={image} />
    : <HeroIllustration
        src={staticImageSrc(heroIllustration)}
        alt=""
      />
    }
  </HeroWrapper>
);
