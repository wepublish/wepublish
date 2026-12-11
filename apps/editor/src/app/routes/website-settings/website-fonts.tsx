import { useMutation } from '@apollo/client/react';
import {
  UpdateWebsiteSettingsDocument,
  WebsiteSettingsDocument,
} from '@wepublish/editor/api';
import {
  bindComponent,
  FormPage,
  useQueryLoader,
  useSingletonForm,
} from '@wepublish/form/editor';

import { FontFileField } from './font-file';
import { websiteFontsView } from './website-fonts.view';
import { settingsHint } from './website-settings-hint';

const fields = {
  fonts: {
    helperText: settingsHint(
      'websiteSettings.fonts.description',
      'https://fonts.google.com/'
    ),
  },
  'uploadedFonts.*.document': { component: bindComponent(FontFileField) },
};

export const WebsiteFonts = () => {
  const load = useQueryLoader(WebsiteSettingsDocument, {}, data => ({
    fonts: data.websiteSettings.fonts.filter(font => !font.documentId),
    uploadedFonts: data.websiteSettings.fonts.filter(font => font.documentId),
  }));
  const [updateWebsiteSettings] = useMutation(UpdateWebsiteSettingsDocument);
  const fonts = useSingletonForm(websiteFontsView, {
    title: 'websiteSettings.fonts.title',
    collab: { resource: 'websiteFonts' },
    closePath: '/settings/website',
    fields,
    load,
    save: values =>
      updateWebsiteSettings({
        variables: {
          fonts: [
            ...values.fonts,
            ...values.uploadedFonts.map(({ document, ...font }) => ({
              ...font,
              documentId: document.id,
            })),
          ],
        },
      }),
  });

  return <FormPage controller={fonts} />;
};
