import styled from '@emotion/styled';
import {
  type FormValues,
  type ItemLayoutProps,
  editorForm,
} from '@wepublish/form/editor';
import { useEffect } from 'react';
import { useWatch } from 'react-hook-form';

import { loadFontFile } from './google-fonts';
import { websiteFontsSchema } from './website-fonts.schema';

const UploadedFont = editorForm.fieldsFor(
  websiteFontsSchema,
  'uploadedFonts.*'
);

const Line = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: ${({ theme }) => theme.spacing(2)};
`;

export function UploadedFontRow({ index }: ItemLayoutProps) {
  const [name, document] = useWatch<
    FormValues<typeof websiteFontsSchema>,
    [`uploadedFonts.${number}.name`, `uploadedFonts.${number}.document`]
  >({
    name: [`uploadedFonts.${index}.name`, `uploadedFonts.${index}.document`],
  });

  useEffect(() => {
    if (name && document) {
      loadFontFile(name, document.url);
    }
  }, [name, document]);

  return (
    <Line>
      <UploadedFont.Field name="name" />
      <UploadedFont.Field
        name="document"
        onValueChange={(file, { getValues, setValue }) => {
          if (file && !getValues(`uploadedFonts.${index}.name`)) {
            setValue(`uploadedFonts.${index}.name`, file.filename ?? '');
          }
        }}
      />
    </Line>
  );
}
