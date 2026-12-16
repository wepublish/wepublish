import { useRouterState } from '@tanstack/react-router';
import { withErrorSnackbar } from '@wepublish/errors/website';
import { withPaywallBypassToken } from '@wepublish/paywall/website';
import {
  BajourFooter,
  BajourMainGrid,
  BajourNavbar,
  bajourTenant,
} from '@wepublish/tenant/bajour';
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
  stripeKey: string | undefined;
  mailchimpPopupScriptUrl: string | undefined;
}>;

function AppShell({
  websiteSettings,
  stripeKey,
  mailchimpPopupScriptUrl,
  children,
}: AppShellProps) {
  const shell = useWebsiteShell();
  // Next's router.query.popup: any non-empty string, the raw value rather than TanStack's parsed one.
  const popup = useRouterState({
    select: state =>
      !!new URLSearchParams(state.location.searchStr).get('popup'),
  });

  return (
    <TenantProviders
      config={bajourTenant}
      extra={{
        Head,
        Script,
        thirdParty: {
          stripe: stripeKey,
        },
      }}
    >
      <BajourMainGrid>
        {shell.showNavigation && (
          <BajourNavbar
            slug="main"
            categorySlugs={[['basel-briefing', 'other'], ['about-us']]}
            headerSlug="header"
            iconSlug="icons"
          />
        )}

        {children}

        {shell.showFooter && (
          <BajourFooter
            slug="main"
            categorySlugs={[['basel-briefing', 'other'], ['about-us']]}
          />
        )}
      </BajourMainGrid>

      <RoutedAdminBar />

      <Analytics websiteSettings={websiteSettings} />

      {popup && mailchimpPopupScriptUrl && (
        <Script
          src={mailchimpPopupScriptUrl}
          async
        />
      )}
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
