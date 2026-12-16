import { useMutation } from '@apollo/client/react';
import {
  FontStyle,
  FontWeight,
  UpdateWebsiteSettingsDocument,
  WebsiteSettingsDocument,
  type WebsiteSettingsQuery,
} from '@wepublish/editor/api';
import {
  type FormOutput,
  bindComponent,
  FormPage,
  useQueryLoader,
  useSingletonForm,
} from '@wepublish/form/editor';

import { FontFileField } from './font-file';
import { websiteFontsSchema } from './website-fonts.schema';
import { websiteFontsView } from './website-fonts.view';
import { settingsHint } from './website-settings-hint';

const fields = {
  fonts: {
    helperText: settingsHint(
      'websiteSettings.fonts.description',
      'https://fonts.google.com/'
    ),
  },
  'uploadedFonts.*.files.*.document': {
    component: bindComponent(FontFileField),
  },
};

type StoredFont = WebsiteSettingsQuery['websiteSettings']['fonts'][number];

function uploadedFamilies(fonts: StoredFont[]) {
  const families = new Map<string, StoredFont[]>();

  for (const font of fonts) {
    if (font.documentId) {
      families.set(font.name, [...(families.get(font.name) ?? []), font]);
    }
  }

  return [...families].map(([name, faces]) => ({
    name,
    files: faces.map(({ document, weight: [weight], style: [style] }) => ({
      document,
      weight: weight ?? FontWeight.Regular,
      style: style ?? FontStyle.Normal,
    })),
  }));
}

const uploadedFaces = ({
  uploadedFonts,
}: FormOutput<typeof websiteFontsSchema>) =>
  uploadedFonts.flatMap(({ name, files }) =>
    files.map(({ document, weight, style }) => ({
      name,
      weight: [weight],
      style: [style],
      documentId: document.id,
    }))
  );

export const WebsiteFonts = () => {
  const load = useQueryLoader(WebsiteSettingsDocument, {}, data => ({
    fonts: data.websiteSettings.fonts.filter(font => !font.documentId),
    uploadedFonts: uploadedFamilies(data.websiteSettings.fonts),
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
          fonts: [...values.fonts, ...uploadedFaces(values)],
        },
      }),
  });

  return <FormPage controller={fonts} />;
};
