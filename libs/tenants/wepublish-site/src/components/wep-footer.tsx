import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import { forceHideBanner } from '@wepublish/banner/website';
import { navigationLinkToUrl } from '@wepublish/navigation/website';
import { FullNavigationFragment } from '@wepublish/website/api';
import {
  BuilderFooterProps,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useId } from 'react';
import { useIntersectionObserver } from 'usehooks-ts';

import { staticImageSrc } from '../assets/static-image';
import logo from '../assets/wepublish-logo-alt.svg';
import { pageInlinePadding } from './page-columns';
import { LanguageSwitch } from './wep-navbar';

type NavigationLink = NonNullable<FullNavigationFragment['links']>[number];

// Figma "Footer": the logo is 180px wide on phones, 237px from md
const logoWidth = 180;
const logoWidthMd = 237;

// Figma "Footer": the icons of the icon links are 32px
const iconSize = 32;

export const FooterWrapper = styled('footer')`
  background-color: ${({ theme }) => theme.palette.primary.dark};
  color: ${({ theme }) => theme.palette.common.white};
  padding: ${({ theme }) => theme.spacing(6, 2, 10)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    padding-inline: ${({ theme }) => theme.spacing(3)};
  }

  ${({ theme }) => theme.breakpoints.up('md')} {
    padding: ${({ theme }) => theme.spacing(7.5, 3, 15)};
  }

  // As wide as the navbar
  ${({ theme }) => theme.breakpoints.up('lg')} {
    padding-inline: ${({ theme }) => pageInlinePadding(theme)};
  }
`;

export const FooterInner = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(6)};

  ${({ theme }) => theme.breakpoints.up('lg')} {
    // The groups start a quarter of the way in, as in the design
    grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
  }
`;

export const FooterBrand = styled('div')`
  display: grid;
  align-content: start;
  gap: ${({ theme }) => theme.spacing(5)};
`;

export const FooterLogo = styled('img')`
  width: ${logoWidth}px;
  height: auto;

  ${({ theme }) => theme.breakpoints.up('md')} {
    width: ${logoWidthMd}px;
  }
`;

export const FooterAddress = styled('address')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  font-style: normal;
`;

// Two groups below each other per column, the language switch in the last column
export const FooterGroups = styled('div')`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, max-content));
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(5, 3)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-rows: repeat(2, auto);
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: max-content;
  }
`;

export const FooterGroup = styled('section')`
  display: grid;
  align-content: start;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing(1.25)};
`;

export const FooterGroupTitle = styled('h2')`
  ${({ theme }) => theme.typography.caption as CSSObject}
  margin: 0;
  color: ${({ theme }) => theme.palette.meta.main};
`;

export const FooterLink = styled(Link)`
  ${({ theme }) => theme.typography.body1 as CSSObject}
`;

export const FooterIcons = styled('div')`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1.875)};
`;

// A flex box, so the icon has no line box below it and a label without an
// icon reads like the other footer links
export const FooterIconLink = styled(Link)`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  display: flex;
  align-items: center;
`;

// The language switch of the navbar, on the dark background of the footer
export const FooterLanguageSwitch = styled(LanguageSwitch)`
  grid-column: 1 / -1;
  justify-self: start;
  align-self: start;

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-column: auto;
    grid-row: 1 / 2;
  }
`;

const FooterLinkGroup = ({
  navigation,
  iconLinks = [],
}: {
  navigation: FullNavigationFragment;
  iconLinks?: NavigationLink[];
}) => {
  const { TextToIcon } = useWebsiteBuilder();
  const titleId = useId();

  return (
    <FooterGroup aria-labelledby={titleId}>
      <FooterGroupTitle id={titleId}>{navigation.name}</FooterGroupTitle>

      {iconLinks.length > 0 && (
        <FooterIcons>
          {iconLinks.map((link, index) => (
            // The icon is chosen by the label ("LinkedIn", "E-Mail", "GitHub", …),
            // a label without an icon is shown as text
            <FooterIconLink
              key={index}
              href={navigationLinkToUrl(link)}
              color="inherit"
              underline="none"
              aria-label={link.label}
            >
              <TextToIcon
                title={link.label}
                size={iconSize}
              />
            </FooterIconLink>
          ))}
        </FooterIcons>
      )}

      {navigation.links.map((link, index) => (
        <FooterLink
          key={index}
          href={navigationLinkToUrl(link)}
          color="inherit"
          underline="none"
        >
          {link.label}
        </FooterLink>
      ))}
    </FooterGroup>
  );
};

/**
 * One group per navigation (`slug` first, then `categorySlugs`), titled with
 * the name of the navigation. The links of the `iconSlug` navigation are shown
 * as icons in the last group.
 */
export function WepFooter({
  className,
  categorySlugs,
  slug,
  iconSlug,
  data,
  hideBannerOnIntersecting,
}: BuilderFooterProps) {
  const { isIntersecting, ref } = useIntersectionObserver({
    initialIsIntersecting: false,
    threshold: 0.9,
  });

  const navigationByKey = (key: string) =>
    data?.navigations?.find(navigation => navigation.key === key);

  const groups = [slug, ...categorySlugs.flat()]
    .map(navigationByKey)
    .filter((navigation): navigation is FullNavigationFragment => !!navigation);
  const iconLinks = (iconSlug && navigationByKey(iconSlug)?.links) || [];

  return (
    <FooterWrapper
      className={className}
      ref={ref}
    >
      <FooterInner>
        <FooterBrand>
          <FooterLogo
            src={staticImageSrc(logo)}
            alt="WePublish Logo"
          />

          <FooterAddress>
            We.Publish Foundation
            <br />
            Friedensgasse 52
            <br />
            4056 Basel
          </FooterAddress>
        </FooterBrand>

        <FooterGroups>
          {groups.map((navigation, index) => (
            <FooterLinkGroup
              key={navigation.id}
              navigation={navigation}
              iconLinks={index === groups.length - 1 ? iconLinks : undefined}
            />
          ))}

          <FooterLanguageSwitch surface="dark" />
        </FooterGroups>
      </FooterInner>

      {isIntersecting && hideBannerOnIntersecting && forceHideBanner}
    </FooterWrapper>
  );
}
