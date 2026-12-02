import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Autocomplete, TextField, Typography } from '@mui/material';
import { TinyPlaceListDocument } from '@wepublish/editor/api';
import { bindComponent, editorForm, useField } from '@wepublish/form/editor';
import { CanUpdateOrganization } from '@wepublish/permissions';
import { Link, useAuthorisation } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EventPlaceOption, eventSchema } from '../event.schema';
import { venueCreatePath } from '../venue/venue-paths';

const { Field } = editorForm.fieldsFor(eventSchema);

const Option = styled.li`
  display: grid !important;
  justify-items: start;
`;

const locationOf = ({ zip, city }: EventPlaceOption) =>
  [zip, city].filter(Boolean).join(' ');

function PlaceInput() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<EventPlaceOption | null | undefined>();
  const [search, setSearch] = useState('');
  const mayCreateVenue = useAuthorisation(CanUpdateOrganization.id) === true;
  const value = field.value ?? null;

  const { data, loading } = useQuery(TinyPlaceListDocument, {
    variables: {
      filter: { selectable: true, ...(search ? { search } : {}) },
      take: 20,
    },
  });

  const nodes: EventPlaceOption[] = data?.places.nodes ?? [];
  const noneSelectable = !search && !!data && data.places.totalCount === 0;

  return (
    <Autocomplete<EventPlaceOption>
      options={
        value && !nodes.some(({ id }) => id === value.id) ?
          [...nodes, value]
        : nodes
      }
      loading={loading}
      value={value}
      disabled={field.disabled}
      readOnly={field.readOnly}
      onChange={(_event, place) => field.onChange(place)}
      onBlur={field.onBlur}
      onInputChange={(_event, input, reason) =>
        setSearch(reason === 'input' ? input : '')
      }
      filterOptions={options => options}
      getOptionLabel={place => place.name}
      isOptionEqualToValue={(option, selected) => option.id === selected.id}
      renderOption={({ key, ...props }, place) => (
        <Option
          key={key}
          {...props}
        >
          <span>{place.name}</span>
          {locationOf(place) && (
            <Typography
              variant="body2"
              color="text.secondary"
            >
              {locationOf(place)}
            </Typography>
          )}
        </Option>
      )}
      renderInput={params => (
        <TextField
          {...params}
          id={field.id}
          name={field.name}
          inputRef={ref}
          label={field.label}
          error={field.invalid}
          helperText={
            field.error ??
            (noneSelectable ?
              <>
                {t('agenda.form.placeNone')}{' '}
                {mayCreateVenue && (
                  <Link
                    to={venueCreatePath()}
                    target="_blank"
                    rel="noopener"
                  >
                    {t('agenda.form.placeCreate')}
                  </Link>
                )}
              </>
            : t('agenda.form.placeHelp'))
          }
        />
      )}
    />
  );
}

export const Place = bindComponent(PlaceInput);

export function EventPlaceField() {
  return (
    <Field
      name="place"
      component={Place}
    />
  );
}
