import { CSSObject, Theme } from '@emotion/react';
import styled from '@emotion/styled';
import { ClickAwayListener, Container, GlobalStyles } from '@mui/material';
import { Breakpoint } from '@mui/material/styles';
import { navigationLinkToUrl } from '@wepublish/navigation/website';
import { BuilderNavbarProps, Button, Link } from '@wepublish/website/builder';
import { useRouter } from 'next/router';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose, MdKeyboardArrowDown, MdMenu } from 'react-icons/md';

import { staticImageSrc } from '../assets/static-image';
import logo from '../assets/wepublish-logo.svg';
import { pageInlinePadding } from './page-columns';

// Below this breakpoint the links move into a menu behind a button
const desktop = 'lg';

// Large screens get a higher bar with more room between its parts
const wide = 'xxl';

// Figma "Navbar": the logo is 140px wide on phones, 186px on desktop
const logoWidth = 140;
const logoWidthDesktop = 186;

/**
 * A responsive typography variant as it applies from `breakpoint` up, without
 * nesting its media queries in the one of the breakpoint
 */
const typographyFrom = (
  theme: Theme,
  style: CSSObject,
  breakpoint: Breakpoint
): CSSObject => {
  const { keys, up } = theme.breakpoints;
  const base = Object.fromEntries(
    Object.entries(style).filter(([key]) => !key.startsWith('@media'))
  );

  return keys
    .slice(0, keys.indexOf(breakpoint) + 1)
    .reduce<CSSObject>(
      (flat, key) => ({ ...flat, ...(style[up(key)] as CSSObject) }),
      base
    );
};

/** Closes (`setOpen(false)`) when the reader presses escape */
const useCloseOnEscape = (setOpen: (open: boolean) => void) => {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) =>
      event.key === 'Escape' && setOpen(false);

    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [setOpen]);
};

// The open menu is the surface below the language list (see LanguageSwitchList)
export const NavbarWrapper = styled('nav', {
  shouldForwardProp: prop => prop !== 'isMenuOpen',
})<{ isMenuOpen?: boolean }>(({ theme, isMenuOpen }) => ({
  position: 'relative',
  zIndex: 10,
  color: theme.palette.common.black,
  ...(isMenuOpen && { '--navbar-surface': theme.palette.primary.main }),
}));

export const NavbarBar = styled(Container)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(2)};
  padding-top: ${({ theme }) => theme.spacing(2.5)};
  padding-bottom: ${({ theme }) => theme.spacing(2.5)};

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    gap: ${({ theme }) => theme.spacing(6.25)};
    padding-top: ${({ theme }) => theme.spacing(6.375)};
    // All 12 columns, as wide as the bottom row of the logo band
    max-width: none;
    padding-inline: ${({ theme }) => pageInlinePadding(theme)};
  }

  ${({ theme }) => theme.breakpoints.up(wide)} {
    gap: ${({ theme }) => theme.spacing(10)};
    padding-top: ${({ theme }) => theme.spacing(8.75)};
    padding-bottom: ${({ theme }) => theme.spacing(5)};
  }
`;

const aboveMenu: CSSObject = {
  position: 'relative',
  zIndex: 1,
};

export const NavbarHomeLink = styled(Link)`
  ${aboveMenu}
  display: block;
  // On the smallest phones the logo gets narrower instead of pushing the buttons out
  min-width: 0;
  line-height: 0;
  margin-right: auto;
`;

export const NavbarLogo = styled('img')`
  width: ${logoWidth}px;
  max-width: 100%;
  height: auto;

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    width: ${logoWidthDesktop}px;
  }
`;

export const NavbarMenu = styled('div', {
  shouldForwardProp: prop => prop !== 'isOpen',
})<{ isOpen: boolean }>`
  // Small screens: a full screen layer below the bar, only while open
  display: ${({ isOpen }) => (isOpen ? 'flex' : 'none')};
  position: fixed;
  inset: 0;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing(5)};
  padding: ${({ theme }) => theme.spacing(14, 3, 5)};
  overflow-y: auto;
  background-color: ${({ theme }) => theme.palette.primary.main};

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    display: flex;
    position: static;
    flex-direction: row;
    align-items: center;
    gap: ${({ theme }) => theme.spacing(6.25)};
    padding: 0;
    overflow: visible;
    background-color: transparent;
  }

  ${({ theme }) => theme.breakpoints.up(wide)} {
    gap: ${({ theme }) => theme.spacing(10)};
  }
`;

export const NavbarLinks = styled('ul')`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    flex-direction: row;
    gap: ${({ theme }) => theme.spacing(6.25)};
  }

  ${({ theme }) => theme.breakpoints.up(wide)} {
    gap: ${({ theme }) => theme.spacing(8.75)};
  }
`;

export const NavbarLinkItem = styled('li')`
  border-bottom: ${({ theme }) => theme.layout.borderWidth.thin}px solid
    currentColor;

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    border-bottom: none;
  }
`;

// Large in the menu on small screens, body text in the bar on desktop
export const NavbarLink = styled(Link)(({ theme }) => [
  theme.typography.h3 as CSSObject,
  {
    display: 'block',
    padding: theme.spacing(2, 0),
    whiteSpace: 'nowrap',
    [theme.breakpoints.up(desktop)]: {
      ...typographyFrom(theme, theme.typography.body1 as CSSObject, desktop),
      padding: 0,
    },
  },
]);

// Black in the menu on small screens, outlined in the bar on desktop (variant "cta")
export const NavbarCta = styled(Button)`
  align-self: flex-start;

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    align-self: auto;
  }
`;

export const LanguageSwitchWrapper = styled('div')`
  ${aboveMenu}
`;

export const LanguageSwitchChevron = styled(MdKeyboardArrowDown, {
  shouldForwardProp: prop => prop !== 'isOpen',
})<{ isOpen: boolean }>`
  font-size: ${({ theme }) => theme.spacing(2.25)};
  transform: rotate(${({ isOpen }) => (isOpen ? 180 : 0)}deg);
`;

type Surface = 'light' | 'dark';

export const LanguageSwitchList = styled('ul', {
  shouldForwardProp: prop => prop !== 'surface',
})<{ surface: Surface }>`
  position: absolute;
  top: calc(100% + ${({ theme }) => theme.spacing(1.25)});
  left: 0;
  right: 0;
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.875)};
  margin: 0;
  padding: ${({ theme }) => theme.spacing(0.875)};
  list-style: none;
  border: ${({ theme }) => theme.layout.borderWidth.thick}px solid currentColor;
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  // The background of what is below: the hero or the open menu (they set
  // --navbar-surface), the page or the footer
  background-color: ${({ theme, surface }) =>
    surface === 'dark' ?
      theme.palette.primary.dark
    : `var(--navbar-surface, ${theme.palette.common.white})`};
`;

export const LanguageSwitchLink = styled(Link, {
  shouldForwardProp: prop => prop !== 'surface',
})<{ surface: Surface }>(({ theme, surface }) => [
  theme.typography.caption as CSSObject,
  {
    display: 'block',
    padding: theme.spacing(0.625, 0.875),
    '&:hover': {
      backgroundColor:
        surface === 'dark' ?
          theme.palette.action.hoverOnDark
        : theme.palette.action.hover,
    },
  },
]);

export const MenuButton = styled(Button)`
  ${aboveMenu}
  justify-content: center;
  width: ${({ theme }) => theme.spacing(5.125)};
  height: ${({ theme }) => theme.spacing(5.125)};
  padding: 0;
  font-size: ${({ theme }) => theme.spacing(2.75)};

  ${({ theme }) => theme.breakpoints.up(desktop)} {
    display: none;
  }
`;

const lockScroll = (
  <GlobalStyles
    styles={theme => ({
      [theme.breakpoints.down(desktop)]: { body: { overflow: 'hidden' } },
    })}
  />
);

/**
 * Opens a list of the languages, each linked to its home page. `surface` is
 * the colour of what the switch is on: dark in the footer. Choosing a language
 * closes the list and calls `onNavigate`: the switch stays mounted, because
 * Next.js changes the language without reloading the page.
 */
export const LanguageSwitch = ({
  className,
  surface = 'light',
  onNavigate,
}: {
  className?: string;
  surface?: Surface;
  onNavigate?: () => void;
}) => {
  const { locale, locales = [] } = useRouter();
  const [isOpen, setOpen] = useState(false);
  const listId = useId();

  const languages = locales.filter(language => language !== 'default');
  const current = locale && locale !== 'default' ? locale : languages[0];

  useCloseOnEscape(setOpen);

  const choose = () => {
    setOpen(false);
    onNavigate?.();
  };

  return (
    <ClickAwayListener onClickAway={() => setOpen(false)}>
      <LanguageSwitchWrapper className={className}>
        <Button
          variant="tertiary"
          color={surface === 'dark' ? 'inherit' : undefined}
          disableRipple
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={() => setOpen(open => !open)}
        >
          {current?.toUpperCase()}
          <LanguageSwitchChevron
            aria-hidden
            isOpen={isOpen}
          />
        </Button>

        {isOpen && (
          <LanguageSwitchList
            id={listId}
            surface={surface}
          >
            {languages.map(language => (
              <li key={language}>
                <LanguageSwitchLink
                  href={`/${language}`}
                  color="inherit"
                  underline="none"
                  surface={surface}
                  hrefLang={language}
                  aria-current={language === current ? 'true' : undefined}
                  onClick={choose}
                >
                  {language.toUpperCase()}
                </LanguageSwitchLink>
              </li>
            ))}
          </LanguageSwitchList>
        )}
      </LanguageSwitchWrapper>
    </ClickAwayListener>
  );
};

/**
 * Shows the links of the navigation `slug`. Its last link is the call to
 * action ("Demo buchen") and is shown as a button.
 */
export const WepNavbar = ({ className, data, slug }: BuilderNavbarProps) => {
  const { t } = useTranslation();
  const [isMenuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  const links = data?.navigations?.find(({ key }) => key === slug)?.links ?? [];
  const entries = links.slice(0, -1);
  const callToAction = links.at(-1);
  const closeMenu = () => setMenuOpen(false);

  useCloseOnEscape(setMenuOpen);

  return (
    <NavbarWrapper
      className={className}
      isMenuOpen={isMenuOpen}
    >
      {isMenuOpen && lockScroll}

      <NavbarBar maxWidth="lg">
        <NavbarHomeLink
          href="/"
          color="inherit"
          underline="none"
        >
          <NavbarLogo
            src={staticImageSrc(logo)}
            alt="WePublish Logo"
          />
        </NavbarHomeLink>

        <NavbarMenu
          id={menuId}
          isOpen={isMenuOpen}
        >
          <NavbarLinks>
            {entries.map((link, index) => (
              <NavbarLinkItem key={index}>
                <NavbarLink
                  href={navigationLinkToUrl(link)}
                  color="inherit"
                  underline="none"
                  onClick={closeMenu}
                >
                  {link.label}
                </NavbarLink>
              </NavbarLinkItem>
            ))}
          </NavbarLinks>

          {callToAction && (
            <NavbarCta
              variant="cta"
              disableRipple
              LinkComponent={Link}
              href={navigationLinkToUrl(callToAction) ?? undefined}
              onClick={closeMenu}
            >
              {callToAction.label}
            </NavbarCta>
          )}
        </NavbarMenu>

        <LanguageSwitch onNavigate={closeMenu} />

        <MenuButton
          variant="tertiary"
          disableRipple
          aria-expanded={isMenuOpen}
          aria-controls={menuId}
          aria-label={t(isMenuOpen ? 'navbar.closeMenu' : 'navbar.openMenu')}
          onClick={() => setMenuOpen(open => !open)}
        >
          {isMenuOpen ?
            <MdClose aria-hidden />
          : <MdMenu aria-hidden />}
        </MenuButton>
      </NavbarBar>
    </NavbarWrapper>
  );
};
