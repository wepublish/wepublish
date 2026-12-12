import styled from '@emotion/styled';
import { withErrorSnackbar } from '@wepublish/errors/website';
import {
  FooterContainer,
  NavbarContainer,
} from '@wepublish/navigation/website';
import { withPaywallBypassToken } from '@wepublish/paywall/website';
import {
  AdblockOverlay,
  Advertisement,
  onlinereportsTenant,
  onlinereportsTheme as theme,
  ReviveScript,
  Structure,
} from '@wepublish/tenant/onlinereports';
import { withJwtHandler, withSessionProvider } from '@wepublish/utils/website';
import {
  Analytics,
  BuilderRouterProvider,
  Head,
  RoutedAdminBar,
  Script,
  useRouteSessionToken,
  useWebsiteShell,
} from '@wepublish/utils/website/tanstack';
import { TenantProviders } from '@wepublish/website';
import { WebsiteSettingsFragment } from '@wepublish/website/api';
import { PropsWithChildren } from 'react';

// 0-height of last row is needed to make sticky ads work correctly
const Spacer = styled(Structure)`
  grid-template-rows: min-content 1fr 0;
  min-height: 100vh;

  main {
    overflow-x: hidden;
  }
`;

const MainContainer = styled('div')`
  grid-column: 2/3;
  display: grid;
  row-gap: ${({ theme }) => theme.spacing(2.5)};
  margin-bottom: ${({ theme }) => theme.spacing(2.5)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    row-gap: ${({ theme }) => theme.spacing(4)};
    margin-bottom: ${({ theme }) => theme.spacing(4)};
  }
`;

const MainContent = styled('main')`
  display: flex;
  flex-direction: column;
  row-gap: ${({ theme }) => theme.spacing(4)};

  ${theme.breakpoints.up('sm')} {
    row-gap: ${({ theme }) => theme.spacing(7.5)};
  }

  ${theme.breakpoints.down('lg')} {
    padding-left: ${({ theme }) => theme.spacing(2.5)};
    padding-right: ${({ theme }) => theme.spacing(2.5)};
  }
`;

const WideboardPlacer = styled('div')``;

const NavBar = styled(NavbarContainer)`
  grid-column: -1/1;
  z-index: 11;
`;

const AdvertisementPlacer = styled('div')`
  padding-left: ${({ theme }) => theme.spacing(2.5)};
  position: sticky;
  top: 112px;
  margin-bottom: ${({ theme }) => theme.spacing(2.5)};
  grid-column: 3/4;
  overflow: hidden;

  @media (max-width: 1200px) {
    display: none;
  }
`;

type AppShellProps = PropsWithChildren<{
  websiteSettings: WebsiteSettingsFragment | undefined;
}>;

function AppShell({ websiteSettings, children }: AppShellProps) {
  const shell = useWebsiteShell();

  return (
    <TenantProviders
      config={onlinereportsTenant}
      extra={{ Head, Script }}
    >
      <ReviveScript />

      <AdblockOverlay />

      <Spacer>
        {shell.showNavigation && (
          <NavBar
            categorySlugs={[['categories', 'about-us']]}
            slug="main"
            headerSlug="header"
            iconSlug="icons"
            loginBtn={{ href: '/login' }}
            profileBtn={{ href: '/profile' }}
          />
        )}

        <MainContainer>
          <MainContent>
            <WideboardPlacer>
              <Advertisement type={'whiteboard'} />
            </WideboardPlacer>
            {children}
          </MainContent>
        </MainContainer>

        <AdvertisementPlacer>
          <Advertisement type={'half-page'} />
        </AdvertisementPlacer>

        {shell.showFooter && (
          <FooterContainer
            slug="footer"
            categorySlugs={[['about-us']]}
            iconSlug="icons"
            wepublishLogo="hidden"
          />
        )}
      </Spacer>

      <RoutedAdminBar />

      <Analytics websiteSettings={websiteSettings} />
    </TenantProviders>
  );
}

const Wrapped = withErrorSnackbar(
  withPaywallBypassToken(
    withSessionProvider(withJwtHandler(AppShell) as never) as never
  )
) as React.ComponentType<AppShellProps & { pageProps: object }>;

export const App = (props: AppShellProps) => {
  const sessionToken = useRouteSessionToken();

  return (
    <BuilderRouterProvider>
      <Wrapped
        {...props}
        pageProps={{ sessionToken: sessionToken ?? undefined }}
      />
    </BuilderRouterProvider>
  );
};
