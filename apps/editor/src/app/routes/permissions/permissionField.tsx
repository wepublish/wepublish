import {
  Autocomplete,
  Button,
  Checkbox,
  ListSubheader,
  Stack,
  TextField,
} from '@mui/material';
import {
  type FieldOptionItem,
  type OptionValue,
  useField,
} from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

export const OTHER_PERMISSION_GROUP = 'OTHER';

const ACTION = /^CAN_[A-Z]+_?/;
const QUALIFIER = /^(ALL|SHARED|APPROVED|ACTIVE|IMPORTED)_/;

const resourceOf = (id: string) => {
  const resource = id.replace(ACTION, '').replace(QUALIFIER, '');

  if (/SETTINGS?$/.test(resource)) {
    return 'SETTINGS';
  }

  const word = resource.split('_')[0].replace(/([^S])S$/, '$1');

  return word === 'API' ? 'API_TOKEN' : word;
};

/**
 * Maps each permission id to a group derived from the id
 * (`CAN_<ACTION>_<RESOURCE>`), so new permissions need no list to maintain.
 * Groups with a single permission end up in OTHER.
 */
export const groupPermissions = (ids: readonly string[]) => {
  const byResource = new Map<string, string[]>();

  for (const id of ids) {
    const resource = resourceOf(id);
    byResource.set(resource, [...(byResource.get(resource) ?? []), id]);
  }

  const groups = new Map<string, string>();

  for (const [resource, members] of byResource) {
    for (const id of members) {
      groups.set(
        id,
        resource && members.length > 1 ? resource : OTHER_PERMISSION_GROUP
      );
    }
  }

  return groups;
};

const isReadPermission = (id: string) => id.startsWith('CAN_GET_');

const capitalize = (group: string) => {
  const words = group.replace(/_/g, ' ').toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
};

const optionText = (option: FieldOptionItem) =>
  typeof option.label === 'string' ? option.label : String(option.value);

type PermissionValue = readonly OptionValue[] | null | undefined;

/**
 * The multi-select for permission ids, with bulk actions (all, read only,
 * none) and one checkbox per group on top of picking single permissions.
 */
export function PermissionField() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<PermissionValue>();

  const value = (field.value ?? []).map(String);
  const ids = field.options.map(option => String(option.value));
  const groupOf = groupPermissions(ids);
  const groupOfId = (id: string) => groupOf.get(id) ?? OTHER_PERMISSION_GROUP;

  const membersOf = new Map<string, string[]>();
  for (const id of ids) {
    const group = groupOfId(id);
    membersOf.set(group, [...(membersOf.get(group) ?? []), id]);
  }

  const compareGroups = (a: string, b: string) =>
    Number(a === OTHER_PERMISSION_GROUP) -
      Number(b === OTHER_PERMISSION_GROUP) || a.localeCompare(b);

  // Autocomplete's groupBy needs the options ordered by group, OTHER last.
  const sorted = [...field.options].sort(
    (a, b) =>
      compareGroups(groupOfId(String(a.value)), groupOfId(String(b.value))) ||
      optionText(a).localeCompare(optionText(b))
  );

  const selected = value.map(
    id =>
      sorted.find(option => String(option.value) === id) ?? {
        value: id,
        label: id,
      }
  );

  const locked = field.disabled || field.readOnly;

  const groupLabel = (group: string) =>
    group === OTHER_PERMISSION_GROUP ?
      t('permissionPicker.other')
    : capitalize(group);

  const toggleGroup = (members: string[], allSelected: boolean) => {
    if (locked) {
      return;
    }

    field.onChange(
      allSelected ?
        value.filter(id => !members.includes(id))
      : [...new Set([...value, ...members])]
    );
  };

  const helperText = field.invalid ? field.error : field.helperText;
  const label =
    typeof field.label === 'string' ?
      `${field.label}${field.required ? '*' : ''}`
    : field.label;

  return (
    <Stack spacing={1}>
      <Stack
        direction="row"
        spacing={1}
      >
        <Button
          size="small"
          variant="outlined"
          disabled={locked}
          onClick={() => field.onChange(ids)}
        >
          {t('permissionPicker.all')}
        </Button>

        <Button
          size="small"
          variant="outlined"
          disabled={locked}
          onClick={() => field.onChange(ids.filter(isReadPermission))}
        >
          {t('permissionPicker.readOnly')}
        </Button>

        <Button
          size="small"
          variant="outlined"
          disabled={locked || !value.length}
          onClick={() => field.onChange([])}
        >
          {t('permissionPicker.none')}
        </Button>
      </Stack>

      <Autocomplete
        multiple
        disableCloseOnSelect
        id={field.id}
        options={sorted}
        value={selected}
        onChange={(_event, next) =>
          field.onChange(next.map(option => option.value))
        }
        groupBy={option => groupOfId(String(option.value))}
        getOptionLabel={optionText}
        getOptionKey={option => String(option.value)}
        isOptionEqualToValue={(option, current) =>
          option.value === current.value
        }
        disabled={field.disabled}
        readOnly={field.readOnly}
        // a locked selection is only read, so show all of it
        limitTags={locked ? -1 : 5}
        fullWidth
        noOptionsText={t('form.autocomplete.noOptions')}
        clearText={t('form.autocomplete.clear')}
        openText={t('form.autocomplete.open')}
        closeText={t('form.autocomplete.close')}
        slotProps={{
          chip: {
            ...(locked && { onDelete: undefined }),
            sx: {
              height: 'auto',
              '& .MuiChip-label': { whiteSpace: 'normal' },
            },
          },
        }}
        renderGroup={({ key, group, children }) => {
          const members = membersOf.get(group) ?? [];
          const count = members.filter(id => value.includes(id)).length;
          const allSelected = count === members.length;

          return (
            <li key={key}>
              <ListSubheader
                component="label"
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                }}
                // keep the list open and the input focused
                onMouseDown={event => event.preventDefault()}
              >
                <Checkbox
                  size="small"
                  tabIndex={-1}
                  disableRipple
                  checked={allSelected}
                  indeterminate={count > 0 && !allSelected}
                  disabled={locked}
                  onChange={() => toggleGroup(members, allSelected)}
                  slotProps={{
                    input: {
                      'aria-label': t('permissionPicker.toggleGroup', {
                        group: groupLabel(group),
                      }),
                    },
                  }}
                />
                {groupLabel(group)} ({count}/{members.length})
              </ListSubheader>

              <ul style={{ padding: 0 }}>{children}</ul>
            </li>
          );
        }}
        renderOption={({ key, ...props }, option) => (
          <li
            key={key}
            {...props}
          >
            {option.label}
          </li>
        )}
        renderInput={params => (
          <TextField
            id={params.id}
            disabled={params.disabled}
            fullWidth={params.fullWidth}
            size={params.size}
            name={field.name}
            label={field.hideLabel ? undefined : label}
            helperText={helperText}
            error={field.invalid}
            required={field.required}
            placeholder={field.placeholder}
            inputRef={ref}
            onBlur={field.onBlur}
            slotProps={{
              inputLabel: { ...params.slotProps.inputLabel, required: false },
              input: params.slotProps.input,
              htmlInput: {
                ...params.slotProps.htmlInput,
                'aria-label':
                  field.hideLabel && typeof field.label === 'string' ?
                    field.label
                  : undefined,
              },
            }}
          />
        )}
      />
    </Stack>
  );
}
