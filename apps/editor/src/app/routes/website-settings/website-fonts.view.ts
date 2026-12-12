import { bindComponent, formView } from '@wepublish/form/editor';

import { FontPickerField } from './font-picker';
import { UploadedFileRow, UploadedFontRow } from './uploaded-font-row';
import { WebsiteFontRow } from './website-font-row';
import { websiteFontsSchema } from './website-fonts.schema';

const FontPicker = bindComponent(FontPickerField);

export const websiteFontsView = formView(websiteFontsSchema, {
  sections: [
    { title: 'websiteSettings.fonts.googleFonts', fields: ['fonts'] },
    { title: 'websiteSettings.fonts.uploadedFonts', fields: ['uploadedFonts'] },
  ],
  fields: {
    fonts: { props: { addLabel: 'websiteSettings.fonts.addFont' } },
    'fonts.*': { layout: WebsiteFontRow },
    'fonts.*.name': { component: FontPicker },
    uploadedFonts: {
      helperText: 'websiteSettings.fonts.uploadedDescription',
      props: { addLabel: 'websiteSettings.fonts.addUploadedFont' },
    },
    'uploadedFonts.*': { layout: UploadedFontRow },
    'uploadedFonts.*.files.*': { layout: UploadedFileRow },
  },
});
