import styled from '@emotion/styled';
import {
  type FormValues,
  type ItemLayoutProps,
  editorForm,
} from '@wepublish/form/editor';
import { createContext, useContext, useEffect } from 'react';
import { useWatch } from 'react-hook-form';

import { fontFaceOfFilename, fontFamilyOfFilename } from './font-file-name';
import { loadFontFile } from './google-fonts';
import { websiteFontsSchema } from './website-fonts.schema';

const UploadedFont = editorForm.fieldsFor(
  websiteFontsSchema,
  'uploadedFonts.*'
);

const UploadedFile = editorForm.fieldsFor(
  websiteFontsSchema,
  'uploadedFonts.*.files.*'
);

const FamilyIndex = createContext(0);

const Family = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
`;

const FileLine = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 160px 120px;
  align-items: start;
  gap: ${({ theme }) => theme.spacing(2)};
`;

export function UploadedFontRow({ index }: ItemLayoutProps) {
  return (
    <FamilyIndex.Provider value={index}>
      <Family>
        <UploadedFont.Field name="name" />
        <UploadedFont.Field
          name="files"
          props={{ addLabel: 'websiteSettings.fonts.addFile' }}
        />
      </Family>
    </FamilyIndex.Provider>
  );
}

export function UploadedFileRow({ index }: ItemLayoutProps) {
  const family = useContext(FamilyIndex);
  const path = `uploadedFonts.${family}.files.${index}` as const;
  const [name, document, weight, style] = useWatch<
    FormValues<typeof websiteFontsSchema>,
    [
      `uploadedFonts.${number}.name`,
      `uploadedFonts.${number}.files.${number}.document`,
      `uploadedFonts.${number}.files.${number}.weight`,
      `uploadedFonts.${number}.files.${number}.style`,
    ]
  >({
    name: [
      `uploadedFonts.${family}.name`,
      `${path}.document`,
      `${path}.weight`,
      `${path}.style`,
    ],
  });

  useEffect(() => {
    if (name && document) {
      loadFontFile(name, document.url, { weight, style });
    }
  }, [name, document, weight, style]);

  return (
    <FileLine>
      <UploadedFile.Field
        name="document"
        onValueChange={(file, { getValues, setValue }) => {
          if (!file?.filename) {
            return;
          }

          const face = fontFaceOfFilename(file.filename);

          setValue(`${path}.weight`, face.weight);
          setValue(`${path}.style`, face.style);

          if (!getValues(`uploadedFonts.${family}.name`)) {
            setValue(
              `uploadedFonts.${family}.name`,
              fontFamilyOfFilename(file.filename)
            );
          }
        }}
      />
      <UploadedFile.Field name="weight" />
      <UploadedFile.Field name="style" />
    </FileLine>
  );
}
