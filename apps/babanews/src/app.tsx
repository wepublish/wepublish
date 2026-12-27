import { withErrorSnackbar } from '@wepublish/errors/website';
import { withPaywallBypassToken } from '@wepublish/paywall/website';
import {
  BabanewsContentSpacer,
  BabanewsFooter,
  BabanewsNavBar,
  babanewsTenant,
} from '@wepublish/tenant/babanews';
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

type AppShellProps = PropsWithChildren<{
  websiteSettings: WebsiteSettingsFragment | undefined;
}>;

function AppShell({ websiteSettings, children }: AppShellProps) {
  const shell = useWebsiteShell();

  return (
    <TenantProviders
      config={babanewsTenant}
      extra={{ Head, Script }}
    >
      {shell.showNavigation && (
        <BabanewsNavBar
          categorySlugs={[['categories', 'about-us']]}
          slug="main"
          headerSlug="header"
          iconSlug="icons"
        />
      )}

      <BabanewsContentSpacer>{children}</BabanewsContentSpacer>

      {shell.showFooter && (
        <BabanewsFooter
          slug="main"
          categorySlugs={[['sonstiges', 'other'], ['about-us']]}
        />
      )}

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
