import {
  Autocomplete,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  type FieldOptionItem,
  type OptionValue,
  useField,
} from '@wepublish/form/editor';
import { IconButton, IconButtonTooltip } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose } from 'react-icons/md';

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
type Access = 'read' | 'write' | 'custom';

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every(id => b.includes(id));

/**
 * Permissions picked like GitHub's fine-grained tokens: a group is added
 * through a search, then gets read-only, read and write, or a custom pick of
 * its single permissions. Deliberately no "select all", so every grant is a
 * conscious choice per group.
 */
export function PermissionField() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<PermissionValue>();
  // groups switched to custom whose selection still matches a level
  const [custom, setCustom] = useState<string[]>([]);

  const value = (field.value ?? []).map(String);
  const groupOf = groupPermissions(field.options.map(o => String(o.value)));
  const groupOfId = (id: string) => groupOf.get(id) ?? OTHER_PERMISSION_GROUP;

  const compareGroups = (a: string, b: string) =>
    Number(a === OTHER_PERMISSION_GROUP) -
      Number(b === OTHER_PERMISSION_GROUP) || a.localeCompare(b);

  // Autocomplete's groupBy needs the options ordered by group, OTHER last.
  const sorted = [...field.options].sort(
    (a, b) =>
      compareGroups(groupOfId(String(a.value)), groupOfId(String(b.value))) ||
      optionText(a).localeCompare(optionText(b))
  );

  const membersOf = new Map<string, FieldOptionItem[]>();
  for (const option of sorted) {
    const group = groupOfId(String(option.value));
    membersOf.set(group, [...(membersOf.get(group) ?? []), option]);
  }

  const shownGroups = [...new Set(value.map(groupOfId))].sort(compareGroups);
  const locked = field.disabled || field.readOnly;

  const groupLabel = (group: string) =>
    group === OTHER_PERMISSION_GROUP ?
      t('permissionPicker.other')
    : capitalize(group);

  const setGroup = (members: string[], next: string[]) =>
    field.onChange([...value.filter(id => !members.includes(id)), ...next]);

  const helperText = field.invalid ? field.error : field.helperText;
  const label =
    typeof field.label === 'string' ?
      `${field.label}${field.required ? '*' : ''}`
    : field.label;

  return (
    <Stack spacing={1}>
      <Autocomplete
        id={field.id}
        options={sorted.filter(option => !value.includes(String(option.value)))}
        value={null}
        blurOnSelect
        onChange={(_event, option) =>
          option && field.onChange([...value, String(option.value)])
        }
        groupBy={option => groupLabel(groupOfId(String(option.value)))}
        getOptionLabel={optionText}
        getOptionKey={option => String(option.value)}
        disabled={field.disabled}
        readOnly={field.readOnly}
        fullWidth
        noOptionsText={t('form.autocomplete.noOptions')}
        openText={t('form.autocomplete.open')}
        closeText={t('form.autocomplete.close')}
        renderInput={params => (
          <TextField
            {...params}
            name={field.name}
            label={field.hideLabel ? undefined : label}
            helperText={helperText}
            error={field.invalid}
            required={field.required}
            placeholder={t('permissionPicker.add')}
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

      {shownGroups.map(group => {
        const members = membersOf.get(group) ?? [];
        const memberIds = members.map(option => String(option.value));
        const reads = memberIds.filter(isReadPermission);
        const picked = value.filter(id => groupOfId(id) === group);

        const access: Access =
          custom.includes(group) ? 'custom'
          : reads.length && sameIds(picked, reads) ? 'read'
          : sameIds(picked, memberIds) ? 'write'
          : 'custom';

        const choose = (next: Access) => {
          setCustom(groups =>
            next === 'custom' ?
              [...groups, group]
            : groups.filter(g => g !== group)
          );

          if (next !== 'custom') {
            setGroup(memberIds, next === 'read' ? reads : memberIds);
          }
        };

        return (
          <Paper
            key={group}
            variant="outlined"
            sx={{ p: 1.5 }}
          >
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center' }}
            >
              <Typography sx={{ flex: 1 }}>
                {groupLabel(group)} ({picked.length}/{memberIds.length})
              </Typography>

              <TextField
                select
                size="small"
                label={t('permissionPicker.access')}
                value={access}
                disabled={locked}
                onChange={event => choose(event.target.value as Access)}
                sx={{ minWidth: 180 }}
              >
                <MenuItem
                  value="read"
                  disabled={!reads.length}
                >
                  {t('permissionPicker.read')}
                </MenuItem>
                <MenuItem value="write">{t('permissionPicker.write')}</MenuItem>
                <MenuItem value="custom">
                  {t('permissionPicker.custom')}
                </MenuItem>
              </TextField>

              {!locked && (
                <IconButtonTooltip
                  caption={t('permissionPicker.remove', {
                    group: groupLabel(group),
                  })}
                >
                  <IconButton
                    size="small"
                    aria-label={t('permissionPicker.remove', {
                      group: groupLabel(group),
                    })}
                    onClick={() => setGroup(memberIds, [])}
                  >
                    <MdClose />
                  </IconButton>
                </IconButtonTooltip>
              )}
            </Stack>

            {access === 'custom' && (
              <Stack sx={{ pl: 1, pt: 1 }}>
                {members.map(option => {
                  const id = String(option.value);

                  return (
                    <FormControlLabel
                      key={id}
                      label={option.label}
                      disabled={locked}
                      control={
                        <Checkbox
                          size="small"
                          checked={picked.includes(id)}
                          onChange={(_event, checked) =>
                            setGroup(
                              memberIds,
                              checked ?
                                [...picked, id]
                              : picked.filter(p => p !== id)
                            )
                          }
                        />
                      }
                    />
                  );
                })}
              </Stack>
            )}
          </Paper>
        );
      })}
    </Stack>
  );
}
