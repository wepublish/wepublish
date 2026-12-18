import styled from '@emotion/styled';
import { Container, css } from '@mui/material';
import { withErrorSnackbar } from '@wepublish/errors/website';
import {
  FooterContainer,
  NavbarContainer,
} from '@wepublish/navigation/website';
import { withPaywallBypassToken } from '@wepublish/paywall/website';
import { tsriTenant } from '@wepublish/tenant/tsri';
import {
  getWebsiteShellRows,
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
import { PropsWithChildren } from 'react';

const Spacer = styled('div', {
  shouldForwardProp: prop => prop !== 'rows',
})<{ rows: string }>`
  display: grid;
  align-items: flex-start;
  grid-template-rows: ${({ rows }) => rows};
  gap: ${({ theme }) => theme.spacing(3)};
  min-height: 100vh;
`;

const MainSpacer = styled(Container)`
  position: relative;
  display: grid;
  gap: ${({ theme }) => theme.spacing(5)};
  container: main / inline-size;

  ${({ theme }) => css`
    ${theme.breakpoints.up('md')} {
      gap: ${theme.spacing(10)};
    }
  `}
`;

type AppShellProps = PropsWithChildren<{
  websiteSettings: WebsiteSettingsFragment | undefined;
  stripeKey: string | undefined;
}>;

function AppShell({ websiteSettings, stripeKey, children }: AppShellProps) {
  const shell = useWebsiteShell();

  return (
    <TenantProviders
      config={tsriTenant}
      extra={{ Head, Script, thirdParty: { stripe: stripeKey } }}
    >
      <Spacer rows={getWebsiteShellRows(shell)}>
        {shell.showNavigation && (
          <NavbarContainer
            categorySlugs={[['about-us', 'categories', 'main']]}
            slug="main"
            headerSlug="header"
            iconSlug="icons"
          />
        )}

        <main>
          <MainSpacer maxWidth="lg">{children}</MainSpacer>
        </main>

        {shell.showFooter && (
          <FooterContainer
            slug="footer"
            categorySlugs={[['about-us', 'categories', 'main']]}
            iconSlug="icons"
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
