import { useQuery } from '@apollo/client/react';
import { Autocomplete, Chip, TextField } from '@mui/material';
import { DocumentListDocument } from '@wepublish/editor/api';
import { useTranslation } from 'react-i18next';

/** Only .docx can be filled in; the old binary .doc cannot. */
export const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const PDF = 'application/pdf';

/** What can go with a version, by the name its kind has in the translations. */
const TYPES: Record<string, 'word' | 'pdf'> = { [DOCX]: 'word', [PDF]: 'pdf' };

type Option = { id: string; label: string; type?: 'word' | 'pdf' };

export type MailAttachmentPickerProps = {
  value: string[];
  onChange: (documentIds: string[]) => void;
  /** Id of the visible label, for the field's accessible name. */
  labelId?: string;
  /** Shows documents that are another version's to choose. */
  readOnly?: boolean;
};

/**
 * Pick the uploaded documents that go with one version of a template: an
 * email attaches them, a letter prints them after its pages, in the order
 * they were picked. A Word document (.docx) is filled in and converted to
 * pdf, a pdf goes as it is. Uploads happen under "Dokumente".
 */
export function MailAttachmentPicker({
  value,
  onChange,
  labelId,
  readOnly,
}: MailAttachmentPickerProps) {
  const { t } = useTranslation();
  const { data, loading } = useQuery(DocumentListDocument, {
    variables: { take: 200 },
    fetchPolicy: 'cache-and-network',
  });

  const options: Option[] = (data?.documents.nodes ?? [])
    .filter(document => document.mimeType in TYPES)
    .map(document => ({
      id: document.id,
      label: document.title || document.filename || document.id,
      type: TYPES[document.mimeType],
    }))
    // Grouped by what they are, so the groups have to come in one piece.
    .sort((a, b) =>
      a.type === b.type ? 0
      : a.type === 'word' ? -1
      : 1
    );

  // A document not (yet) in the list keeps its place under its id, so loading
  // or a long document list never drops an attachment on save.
  const selected = value.map(
    id => options.find(option => option.id === id) ?? { id, label: id }
  );

  return (
    <Autocomplete
      multiple
      disableCloseOnSelect
      readOnly={readOnly}
      loading={loading}
      options={options}
      groupBy={option =>
        option.type ?
          t(`mailTemplates.edit.attachmentTypes.${option.type}`)
        : ''
      }
      value={selected}
      isOptionEqualToValue={(option, chosen) => option.id === chosen.id}
      getOptionLabel={option => option.label}
      onChange={(_event, picked) => onChange(picked.map(({ id }) => id))}
      noOptionsText={t('mailTemplates.edit.attachmentsNoDocuments')}
      renderValue={(picked, getItemProps) =>
        picked.map((option, index) => (
          <Chip
            size="small"
            label={option.label}
            {...getItemProps({ index })}
            key={option.id}
          />
        ))
      }
      renderInput={params => (
        <TextField
          {...params}
          placeholder={
            selected.length ? undefined : (
              t('mailTemplates.edit.attachmentsNone')
            )
          }
          slotProps={{
            ...params.slotProps,
            htmlInput: {
              ...params.slotProps.htmlInput,
              'aria-labelledby': labelId,
            },
          }}
        />
      )}
    />
  );
}
