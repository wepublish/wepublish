import { useMutation } from '@apollo/client/react';
import { CanUpdateWebsiteSettings } from '@wepublish/permissions';
import {
  UpdateWebsiteSettingsDocument,
  WebsiteSettingsDocument,
} from '@wepublish/editor/api';
import {
  type ViewFields,
  FormPage,
  useQueryLoader,
  useSingletonForm,
} from '@wepublish/form/editor';

import { websiteAnalyticsSchema } from './website-analytics.schema';
import { websiteAnalyticsView } from './website-analytics.view';
import { settingsHint as hint } from './website-settings-hint';

const hints: ViewFields<typeof websiteAnalyticsSchema> = {
  'googleAnalytics.enabled': {
    helperText: hint(
      'websiteSettings.analytics.google.ga',
      'https://developers.google.com/analytics'
    ),
  },
  'googleAnalytics.key': {
    helperText: hint(
      'websiteSettings.analytics.google.gaLocator',
      'https://support.google.com/analytics/answer/9539598'
    ),
  },
  'googleTagManager.enabled': {
    helperText: hint(
      'websiteSettings.analytics.google.gtm',
      'https://marketingplatform.google.com/about/tag-manager/'
    ),
  },
  'googleTagManager.key': {
    helperText: hint(
      'websiteSettings.analytics.google.gtmLocator',
      'https://support.google.com/tagmanager/answer/15107467'
    ),
  },
  'plausible.enabled': {
    helperText: hint(
      'websiteSettings.analytics.plausible.pa',
      'https://plausible.io'
    ),
  },
  'plausible.key': {
    helperText: hint(
      'websiteSettings.analytics.plausible.paLocator',
      'https://plausible.io/docs/website-settings'
    ),
  },
  'piwik.enabled': {
    helperText: hint(
      'websiteSettings.analytics.piwik.pro',
      'https://piwik.pro'
    ),
  },
  'piwik.key': {
    helperText: hint('websiteSettings.analytics.piwik.proLocator'),
  },
  'umami.enabled': {
    helperText: hint('websiteSettings.analytics.umami.um', 'https://umami.is'),
  },
  'umami.key': {
    helperText: hint(
      'websiteSettings.analytics.umami.umLocator',
      'https://umami.is/docs/collect-data'
    ),
  },
};

export const WebsiteAnalytics = () => {
  const load = useQueryLoader(
    WebsiteSettingsDocument,
    {},
    data => data.websiteSettings.analytics
  );
  const [updateWebsiteSettings] = useMutation(UpdateWebsiteSettingsDocument);
  const analytics = useSingletonForm(websiteAnalyticsView, {
    title: 'websiteSettings.analytics.title',
    collab: false,
    writePermissions: [CanUpdateWebsiteSettings.id],
    closePath: '/settings/website',
    fields: hints,
    load,
    save: values => updateWebsiteSettings({ variables: { analytics: values } }),
  });

  return <FormPage controller={analytics} />;
};
