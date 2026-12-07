import { useQuery } from '@apollo/client/react';
import { Autocomplete, TextField } from '@mui/material';
import { GintoEntriesDocument } from '@wepublish/editor/api';
import { useField } from '@wepublish/form/editor';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GintoEntryOption } from './venue.schema';

const MIN_SEARCH_LENGTH = 2;

const labelOf = (entry: GintoEntryOption) =>
  [entry.name, entry.city].filter(Boolean).join(', ');

export function GintoEntryField() {
  const { t } = useTranslation();
  const { ref: _ref, ...field } = useField<
    GintoEntryOption | null | undefined
  >();
  const [search, setSearch] = useState('');
  const searching = search.trim().length >= MIN_SEARCH_LENGTH;

  const { data, loading } = useQuery(GintoEntriesDocument, {
    variables: { search },
    skip: !searching,
  });

  const value = field.value ?? null;
  const options = useMemo(() => {
    const entries: GintoEntryOption[] =
      searching ? (data?.gintoEntries ?? []) : [];

    return value && !entries.some(({ entryId }) => entryId === value.entryId) ?
        [...entries, value]
      : entries;
  }, [data, searching, value]);

  return (
    <Autocomplete
      options={options}
      getOptionLabel={labelOf}
      getOptionKey={entry => entry.entryId}
      isOptionEqualToValue={(option, selected) =>
        option.entryId === selected.entryId
      }
      filterOptions={entries => entries}
      loading={loading}
      noOptionsText={t(
        searching ?
          'agenda.venues.form.gintoEntryNone'
        : 'agenda.venues.form.gintoEntryType'
      )}
      value={value}
      onChange={(_event, entry) => field.onChange(entry)}
      onInputChange={(_event, input, reason) =>
        setSearch(reason === 'input' ? input : '')
      }
      disabled={field.disabled || field.readOnly}
      renderOption={({ key, ...props }, entry) => (
        <li
          key={key}
          {...props}
        >
          {[entry.name, entry.address, [entry.zip, entry.city].join(' ')]
            .filter(part => part?.trim())
            .join(', ')}
        </li>
      )}
      renderInput={params => (
        <TextField
          {...params}
          name={field.name}
          label={field.label}
          error={field.invalid}
          helperText={field.error ?? field.helperText}
        />
      )}
    />
  );
}
