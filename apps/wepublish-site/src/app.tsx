import styled from '@emotion/styled';
import { Container, css } from '@mui/material';
import { withErrorSnackbar } from '@wepublish/errors/website';
import {
  FooterContainer,
  NavbarContainer,
} from '@wepublish/navigation/website';
import { withPaywallBypassToken } from '@wepublish/paywall/website';
import {
  usePageLocale,
  wepublishSiteTenant,
} from '@wepublish/tenant/wepublish-site';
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
import i18next from 'i18next';
import { ComponentType, PropsWithChildren } from 'react';

import { localizeSlug } from './localize-slug';
import { syncPageLanguage, useDocumentLanguage } from './page-language';

const Spacer = styled('div')`
  display: grid;
  align-items: flex-start;
  grid-template-rows: min-content 1fr min-content;
  gap: ${({ theme }) => theme.spacing(3)};
  min-height: 100vh;
`;

const MainSpacer = styled(Container)`
  display: grid;
  gap: ${({ theme }) => theme.spacing(5)};

  ${({ theme }) => css`
    ${theme.breakpoints.up('md')} {
      gap: ${theme.spacing(10)};
    }
  `}
`;

const NavBar = styled(NavbarContainer)`
  grid-column: -1/1;
  z-index: 11;
`;

type AppShellProps = PropsWithChildren<{
  websiteSettings: WebsiteSettingsFragment | undefined;
}>;

function AppShell({ websiteSettings, children }: AppShellProps) {
  const locale = usePageLocale();
  const shell = useWebsiteShell();

  syncPageLanguage(i18next, locale);
  useDocumentLanguage(locale);

  return (
    <TenantProviders
      config={wepublishSiteTenant}
      extra={{ Head, Script }}
    >
      <Spacer>
        {shell.showNavigation && (
          <NavBar
            categorySlugs={[]}
            slug={localizeSlug('main-header', locale)}
            headerSlug={localizeSlug('header', locale)}
            iconSlug={localizeSlug('icons', locale)}
            profileBtn={null}
            subscribeBtn={null}
            loginBtn={null}
          />
        )}

        <main>
          <MainSpacer maxWidth="lg">{children}</MainSpacer>
        </main>

        {shell.showFooter && (
          <FooterContainer
            slug={localizeSlug('footer-services', locale)}
            categorySlugs={[
              [
                localizeSlug('footer-offers', locale),
                localizeSlug('footer-network', locale),
                localizeSlug('footer-wepublish', locale),
                localizeSlug('footer-tech', locale),
                localizeSlug('footer-contact', locale),
              ],
            ]}
            iconSlug={localizeSlug('footer-icons', locale)}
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
