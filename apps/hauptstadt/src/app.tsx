import styled from '@emotion/styled';
import { Container } from '@mui/material';
import { withErrorSnackbar } from '@wepublish/errors/website';
import {
  FooterContainer,
  NavbarContainer,
} from '@wepublish/navigation/website';
import { withPaywallBypassToken } from '@wepublish/paywall/website';
import {
  hauptstadtTenant,
  PrintLogo,
  withTrackFirstRoute,
} from '@wepublish/tenant/hauptstadt';
import {
  AsyncSessionProvider,
  withJwtHandler,
  withSessionProvider,
} from '@wepublish/utils/website';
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
import { ComponentType, PropsWithChildren } from 'react';

const Spacer = styled('div')`
  display: grid;
  align-items: flex-start;
  grid-template-rows: min-content 1fr min-content;
  min-height: 100vh;

  ${({ theme }) => theme.breakpoints.up('sm')} {
    gap: ${({ theme }) => theme.spacing(3)};
  }
`;

const NavBar = styled(NavbarContainer)`
  grid-column: -1/1;
  z-index: 11;
`;

const Main = styled('main')`
  ${({ theme }) => theme.breakpoints.up('lg')} {
    padding-top: 11px;
  }
`;

type AppShellProps = PropsWithChildren<{
  websiteSettings: WebsiteSettingsFragment | undefined;
}>;

function AppShell({ websiteSettings, children }: AppShellProps) {
  const shell = useWebsiteShell();

  return (
    <TenantProviders
      config={hauptstadtTenant}
      extra={{ Head, Script }}
    >
      <Spacer>
        {shell.showNavigation && (
          <NavBar
            categorySlugs={[['pages']]}
            slug="main"
            headerSlug="header"
            iconSlug="icons"
          />
        )}

        <Main>
          <Container maxWidth="lg">
            <PrintLogo />
            {children}
          </Container>
        </Main>

        {shell.showFooter && (
          <FooterContainer
            slug="main"
            categorySlugs={[['pages']]}
            iconSlug="icons"
            hideBannerOnIntersecting={false}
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
    withSessionProvider(
      withJwtHandler(withTrackFirstRoute(AppShell)) as never,
      AsyncSessionProvider
    )
  )
) as ComponentType<AppShellProps & { pageProps: object }>;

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
