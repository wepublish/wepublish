import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Autocomplete, TextField, Typography } from '@mui/material';
import { UserListDocument } from '@wepublish/editor/api';
import { bindComponent, editorForm, useField } from '@wepublish/form/editor';
import { CanUpdateOtherOrganizationEvents } from '@wepublish/permissions';
import { useAuthorisation } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EventOwnerOption, eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

type OwnerOption = EventOwnerOption & { email?: string | null };

const Option = styled.li`
  display: grid !important;
  justify-items: start;
`;

export const userDisplayName = ({
  firstName,
  name,
}: {
  firstName?: string | null;
  name: string;
}) => [firstName, name].filter(Boolean).join(' ');

function OwnerPicker() {
  const { ref, ...field } = useField<EventOwnerOption | null | undefined>();
  const [search, setSearch] = useState('');
  const value = field.value ?? null;

  const { data } = useQuery(UserListDocument, {
    variables: { filter: { text: search || undefined }, take: 10 },
  });

  const found: OwnerOption[] = (data?.users.nodes ?? []).map(user => ({
    id: user.id,
    name: userDisplayName(user),
    email: user.email,
  }));
  const options =
    value && !found.some(({ id }) => id === value.id) ?
      [...found, value]
    : found;

  return (
    <Autocomplete<OwnerOption>
      options={options}
      value={value}
      disabled={field.disabled}
      readOnly={field.readOnly}
      onChange={(_event, owner) =>
        field.onChange(owner && { id: owner.id, name: owner.name })
      }
      onBlur={field.onBlur}
      onInputChange={(_event, input, reason) =>
        setSearch(reason === 'input' ? input : '')
      }
      filterOptions={all => all}
      getOptionLabel={owner => owner.name}
      isOptionEqualToValue={(option, selected) => option.id === selected.id}
      renderOption={({ key, ...props }, owner) => (
        <Option
          key={key}
          {...props}
        >
          <span>{owner.name}</span>
          {owner.email && (
            <Typography
              variant="body2"
              color="text.secondary"
            >
              {owner.email}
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
          placeholder={field.placeholder}
          error={field.invalid}
          helperText={field.error ?? field.helperText}
        />
      )}
    />
  );
}

function OwnerDisplay({ you }: { you: boolean }) {
  const { t } = useTranslation();
  const { ref, ...field } = useField<EventOwnerOption | null | undefined>();

  return (
    <TextField
      id={field.id}
      inputRef={ref}
      label={field.label}
      value={
        you ? t('agenda.form.ownerYou')
        : field.value ?
          field.value.name
        : t('agenda.form.ownerNone')
      }
      helperText={field.helperText}
      slotProps={{ htmlInput: { readOnly: true } }}
    />
  );
}

export const Picker = bindComponent(OwnerPicker);
const You = bindComponent(OwnerDisplay, { you: true });
const Current = bindComponent(OwnerDisplay, { you: false });

export function EventOwnerField({
  isNew,
  viewerCan,
}: {
  isNew: boolean;
  viewerCan?: { reassignOwner: boolean } | null;
}) {
  const mayChooseAny =
    useAuthorisation(CanUpdateOtherOrganizationEvents.id) === true;
  const mayPick = isNew ? mayChooseAny : viewerCan?.reassignOwner === true;

  if (mayPick) {
    return (
      <Field
        name="owner"
        component={Picker}
        placeholder={isNew ? 'agenda.form.ownerYou' : undefined}
        helperText={
          isNew ? 'agenda.form.ownerPickHelp' : 'agenda.form.ownerReassignHelp'
        }
      />
    );
  }

  return (
    <Field
      name="owner"
      component={isNew ? You : Current}
      helperText={
        isNew ? 'agenda.form.ownerYouHelp'
        : viewerCan?.reassignOwner === false ?
          'agenda.form.ownerLocked'
        : undefined
      }
    />
  );
}
