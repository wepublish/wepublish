import { Autocomplete, TextField as MuiTextField } from '@mui/material';
import { useField } from '@wepublish/form/core';
import { useTranslation } from 'react-i18next';

import { fieldAnatomy } from '../field-anatomy';

export type SuggestionFieldProps = {
  suggestions: readonly string[];
  loading?: boolean;
};

export function SuggestionField({
  suggestions,
  loading = false,
}: SuggestionFieldProps) {
  const { t } = useTranslation();
  const { ref, ...field } = useField<string | null | undefined>();
  const anatomy = fieldAnatomy(field);
  const value = field.value ?? '';

  return (
    <Autocomplete
      freeSolo
      openOnFocus
      forcePopupIcon={suggestions.length > 0}
      id={field.id}
      options={suggestions}
      loading={loading}
      loadingText={t('form.autocomplete.loading')}
      value={value || null}
      inputValue={value}
      onInputChange={(_event, next, reason) => {
        if (reason !== 'reset') {
          field.onChange(next);
        }
      }}
      disabled={field.disabled}
      readOnly={field.readOnly}
      fullWidth
      clearText={t('form.autocomplete.clear')}
      openText={t('form.autocomplete.open')}
      closeText={t('form.autocomplete.close')}
      renderInput={params => (
        <MuiTextField
          id={params.id}
          disabled={params.disabled}
          fullWidth={params.fullWidth}
          size={params.size}
          name={field.name}
          label={anatomy.label}
          helperText={anatomy.helperText}
          error={field.invalid}
          required={field.required}
          placeholder={field.placeholder}
          inputRef={ref}
          onBlur={field.onBlur}
          slotProps={{
            inputLabel: { ...params.slotProps.inputLabel, required: false },
            input: { ...params.slotProps.input, label: anatomy.notchLabel },
            htmlInput: {
              ...params.slotProps.htmlInput,
              'aria-label': anatomy.ariaLabel,
            },
          }}
        />
      )}
    />
  );
}
