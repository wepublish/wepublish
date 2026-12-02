import styled from '@emotion/styled';
import { TextField, Typography } from '@mui/material';
import {
  characterCount,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
} from '@wepublish/event/schedule';
import {
  bindComponent,
  editorForm,
  useField,
  useFormStatus,
} from '@wepublish/form/editor';
import { BlockList, BlockMap, BlockValue } from '@wepublish/ui/editor';
import { useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { formatEventNumber } from '../event-list/event-format';
import { eventDescriptionLength, eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

const NameTextField = styled(TextField)`
  .MuiInputBase-input {
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.3;
  }
`;

function NameInput() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<string | null | undefined>();
  const value = field.value ?? '';

  return (
    <NameTextField
      id={field.id}
      name={field.name}
      inputRef={ref}
      value={value}
      onChange={event => field.onChange(event.target.value)}
      onBlur={field.onBlur}
      label={field.required ? <>{field.label}*</> : field.label}
      placeholder={field.placeholder}
      required={field.required}
      disabled={field.disabled}
      error={field.invalid}
      helperText={
        field.error ??
        t('agenda.editor.nameCount', {
          current: characterCount(value),
          max: EVENT_NAME_MAX_LENGTH,
        })
      }
      slotProps={{
        inputLabel: { required: false },
        htmlInput: { readOnly: field.readOnly },
      }}
      variant="standard"
      fullWidth
    />
  );
}

function BlocksInput() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const { getValues } = useFormContext();
  const { isSubmitting } = useFormStatus();
  const { ref: _ref, ...field } = useField<BlockValue[] | null | undefined>();
  const blocks = field.value ?? [];

  return (
    <div>
      <BlockList<BlockValue>
        itemId={id}
        value={blocks}
        onChange={next =>
          field.onChange(
            typeof next === 'function' ? next(getValues('blocks') ?? []) : next
          )
        }
        disabled={field.disabled || field.readOnly || isSubmitting}
        blockMap={BlockMap}
      />

      <Typography
        variant="body2"
        color={field.error ? 'error' : 'text.secondary'}
      >
        {field.error ??
          t('agenda.editor.descriptionCount', {
            current: formatEventNumber(
              eventDescriptionLength(blocks),
              i18n.language
            ),
            max: formatEventNumber(EVENT_DESCRIPTION_MAX_LENGTH, i18n.language),
          })}
      </Typography>
    </div>
  );
}

export const Name = bindComponent(NameInput);
export const Blocks = bindComponent(BlocksInput);

export function EventNameField() {
  return (
    <Field
      name="name"
      component={Name}
    />
  );
}

export function EventBlocksField() {
  return (
    <Field
      name="blocks"
      component={Blocks}
    />
  );
}
