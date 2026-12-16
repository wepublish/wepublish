import { useMutation } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Button,
  CircularProgress,
  FormControl,
  FormHelperText,
  IconButton,
  Typography,
} from '@mui/material';
import { UploadDocumentDocument } from '@wepublish/editor/api';
import { fieldComponent, useField } from '@wepublish/form/editor';
import { humanizeError, IconButtonTooltip } from '@wepublish/ui/editor';
import { type ChangeEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose, MdUploadFile } from 'react-icons/md';

import { splitFilename } from '../documents/document.schema';
import { type FontDocument } from './website-fonts.schema';

const fontTypes: Record<string, string> = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

const FileLine = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1)};
  min-height: 40px;
`;

function FontFile() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<FontDocument | null | undefined>();
  const [uploadDocument, { loading }] = useMutation(UploadDocumentDocument);
  const [error, setError] = useState<string>();
  const editable = !field.disabled && !field.readOnly;
  const message = error ?? (field.invalid ? field.error : undefined);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    const { filename, extension } = splitFilename(file.name);
    const type = fontTypes[extension.toLowerCase()];

    if (!type) {
      setError(t('websiteSettings.fonts.invalidFile'));
      return;
    }

    setError(undefined);

    try {
      const { data } = await uploadDocument({
        variables: {
          file: new File([file], file.name, { type }),
          filename,
          title: filename,
        },
      });

      if (data) {
        field.onChange(data.uploadDocument);
        field.onBlur();
      }
    } catch (uploadError) {
      setError(humanizeError(uploadError, t));
    }
  };

  if (field.value) {
    return (
      <FileLine>
        <Typography variant="body2">
          {field.value.filename}
          {field.value.extension}
        </Typography>
        {editable && (
          <IconButtonTooltip caption={t('websiteSettings.fonts.removeFile')}>
            <IconButton
              ref={ref}
              size="small"
              aria-label={t('websiteSettings.fonts.removeFile')}
              onClick={() => field.onChange(null)}
            >
              <MdClose />
            </IconButton>
          </IconButtonTooltip>
        )}
      </FileLine>
    );
  }

  return (
    <FormControl error={!!message}>
      <FileLine>
        <Button
          ref={ref}
          variant="outlined"
          component="label"
          disabled={!editable || loading}
          startIcon={
            loading ? <CircularProgress size={16} /> : <MdUploadFile />
          }
        >
          {t('websiteSettings.fonts.uploadFile')}
          <input
            type="file"
            hidden
            accept={Object.keys(fontTypes).join(',')}
            disabled={!editable || loading}
            onChange={upload}
          />
        </Button>
      </FileLine>
      {message && <FormHelperText>{message}</FormHelperText>}
    </FormControl>
  );
}

export const FontFileField = fieldComponent<FontDocument | null>()(FontFile);
