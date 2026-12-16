/**
 * The sync's merge-field expressions (`user.firstName`, `slug:contains:abo`,
 * `static:du`, several joined with `|`) and the editor that builds one.
 * Used by the merge-field definitions, which the Mailchimp sync and the
 * newsletter share.
 */
import styled from '@emotion/styled';
import { Autocomplete, MenuItem, Select, TextField } from '@mui/material';
import { type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const ExpressionRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  flex: 1;
`;

export type MergeFieldType =
  | 'user.firstName'
  | 'user.name'
  | 'user.id'
  | 'slug:contains'
  | 'slug:contains_any'
  | 'slug:equals'
  | 'active_abo'
  | 'active_abo_with_payment'
  | 'retarget'
  | 'static'
  | 'custom';

export const MERGE_FIELD_TYPES: MergeFieldType[] = [
  'user.firstName',
  'user.name',
  'user.id',
  'slug:contains',
  'slug:contains_any',
  'slug:equals',
  'active_abo',
  'active_abo_with_payment',
  'retarget',
  'static',
  'custom',
];

export function parseMergeFieldExpression(expr: string): {
  type: MergeFieldType;
  args: string[];
} {
  if (expr === 'user.firstName') {
    return { type: 'user.firstName', args: [] };
  }
  if (expr === 'user.name') {
    return { type: 'user.name', args: [] };
  }
  if (expr === 'user.id') {
    return { type: 'user.id', args: [] };
  }
  if (expr === 'active_abo') {
    return { type: 'active_abo', args: [] };
  }

  const slugMatch = /^slug:(contains_any|contains|equals):(.*)$/.exec(expr);
  if (slugMatch) {
    return {
      type: `slug:${slugMatch[1]}` as MergeFieldType,
      args: [slugMatch[2]],
    };
  }

  const aboPayMatch = /^active_abo_with_payment:([^:]*):(.*)$/.exec(expr);
  if (aboPayMatch) {
    return {
      type: 'active_abo_with_payment',
      args: [aboPayMatch[1], aboPayMatch[2]],
    };
  }

  const retargetMatch = /^retarget:(.*)$/.exec(expr);
  if (retargetMatch) {
    return { type: 'retarget', args: [retargetMatch[1]] };
  }

  const staticMatch = /^static:(.*)$/.exec(expr);
  if (staticMatch) {
    return { type: 'static', args: [staticMatch[1]] };
  }

  return { type: 'custom', args: [expr] };
}

export function buildMergeFieldExpression(
  type: MergeFieldType,
  args: string[]
): string {
  switch (type) {
    case 'user.firstName':
    case 'user.name':
    case 'user.id':
    case 'active_abo':
      return type;
    case 'slug:contains':
    case 'slug:contains_any':
    case 'slug:equals':
      return `${type}:${args[0] ?? ''}`;
    case 'active_abo_with_payment':
      return `active_abo_with_payment:${args[0] ?? ''}:${args[1] ?? '30'}`;
    case 'retarget':
      return `retarget:${args[0] ?? '45'}`;
    case 'static':
      return `static:${args[0] ?? ''}`;
    case 'custom':
      return args[0] ?? '';
  }
}

export function MergeFieldExpressionEditor({
  value,
  onChange,
  memberPlanSlugs,
  paymentMethodSlugs,
  labelId,
  disabled,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  memberPlanSlugs: { slug: string; name: string }[];
  paymentMethodSlugs: { slug: string; name: string }[];
  /** The id of the label naming the type select. */
  labelId?: string;
  disabled?: boolean;
  inputRef?: Ref<unknown>;
}) {
  const { t } = useTranslation();
  // Once someone writes a custom expression it stays custom, even while it
  // passes through one the select knows (`user.firstName` on the way to
  // `user.firstName|static:du`), or the field would vanish under the cursor.
  const [writingCustom, setWritingCustom] = useState(false);
  const parsed = parseMergeFieldExpression(value);
  const type = writingCustom ? 'custom' : parsed.type;
  const args = writingCustom ? [value] : parsed.args;

  const handleTypeChange = (newType: MergeFieldType) => {
    if (newType === type) {
      return;
    }

    setWritingCustom(newType === 'custom');

    if (newType !== 'custom') {
      onChange(buildMergeFieldExpression(newType, args));
    }
  };

  const handleArgChange = (index: number, newValue: string) => {
    if (type === 'custom') {
      setWritingCustom(true);
      onChange(newValue);

      return;
    }

    const newArgs = [...args];
    newArgs[index] = newValue;
    onChange(buildMergeFieldExpression(type, newArgs));
  };

  return (
    <ExpressionRow>
      <Select
        value={type}
        onChange={e => handleTypeChange(e.target.value as MergeFieldType)}
        labelId={labelId}
        inputRef={inputRef}
        disabled={disabled}
        sx={{ minWidth: 180 }}
      >
        {MERGE_FIELD_TYPES.map(type => (
          <MenuItem
            key={type}
            value={type}
          >
            {t(`integrations.mailchimpSyncSettings.mf_${type}`, {
              // some of the type keys contain a colon (`slug:equals`), which
              // i18next would otherwise read as a namespace separator
              nsSeparator: false,
            })}
          </MenuItem>
        ))}
      </Select>

      {type === 'slug:equals' && (
        <Autocomplete
          disabled={disabled}
          freeSolo
          options={memberPlanSlugs.map(p => p.slug)}
          getOptionLabel={slug => {
            const plan = memberPlanSlugs.find(p => p.slug === slug);
            return plan ? `${plan.name} (${plan.slug})` : slug;
          }}
          filterOptions={(options, { inputValue }) =>
            inputValue ?
              options.filter(slug => {
                const plan = memberPlanSlugs.find(p => p.slug === slug);
                const label = plan ? `${plan.name} ${plan.slug}` : slug;
                return label.toLowerCase().includes(inputValue.toLowerCase());
              })
            : options
          }
          value={args[0] ?? ''}
          onChange={(_, newValue) => handleArgChange(0, newValue ?? '')}
          onInputChange={(_, inputValue, reason) => {
            if (reason === 'input') {
              handleArgChange(0, inputValue);
            }
          }}
          sx={{ flex: 1 }}
          renderInput={params => (
            <TextField
              {...params}
              placeholder={t('articleEditor.panels.slug')}
            />
          )}
        />
      )}

      {(type === 'slug:contains' || type === 'slug:contains_any') && (
        <TextField
          disabled={disabled}
          value={args[0] ?? ''}
          onChange={e => handleArgChange(0, e.target.value)}
          placeholder={
            type === 'slug:contains_any' ?
              t('integrations.mailchimpSyncSettings.containsAnyPlaceholder')
            : t('articleEditor.panels.slug')
          }
          sx={{ flex: 1 }}
        />
      )}

      {type === 'active_abo_with_payment' && (
        <>
          <Autocomplete
            disabled={disabled}
            freeSolo
            options={paymentMethodSlugs.map(p => p.slug)}
            getOptionLabel={slug => {
              const pm = paymentMethodSlugs.find(p => p.slug === slug);
              return pm ? `${pm.name} (${pm.slug})` : slug;
            }}
            filterOptions={(options, { inputValue }) =>
              inputValue ?
                options.filter(slug => {
                  const pm = paymentMethodSlugs.find(p => p.slug === slug);
                  const label = pm ? `${pm.name} ${pm.slug}` : slug;
                  return label.toLowerCase().includes(inputValue.toLowerCase());
                })
              : options
            }
            value={args[0] ?? ''}
            onChange={(_, newValue) => handleArgChange(0, newValue ?? '')}
            onInputChange={(_, inputValue, reason) => {
              if (reason === 'input') {
                handleArgChange(0, inputValue);
              }
            }}
            sx={{ flex: 1 }}
            renderInput={params => (
              <TextField
                {...params}
                placeholder={t(
                  'integrations.mailchimpSyncSettings.paymentMethodSlug'
                )}
              />
            )}
          />
          <TextField
            disabled={disabled}
            type="number"
            value={args[1] ?? '30'}
            onChange={e => handleArgChange(1, e.target.value)}
            placeholder={t('integrations.mailchimpSyncSettings.days')}
            sx={{ width: 80 }}
          />
        </>
      )}

      {type === 'retarget' && (
        <TextField
          disabled={disabled}
          type="number"
          value={args[0] ?? '45'}
          onChange={e => handleArgChange(0, e.target.value)}
          placeholder={t('integrations.mailchimpSyncSettings.days')}
          sx={{ width: 100 }}
        />
      )}

      {type === 'static' && (
        <TextField
          disabled={disabled}
          value={args[0] ?? ''}
          onChange={e => handleArgChange(0, e.target.value)}
          placeholder={t('integrations.mailchimpSyncSettings.staticValue')}
          sx={{ flex: 1 }}
        />
      )}

      {type === 'custom' && (
        <TextField
          disabled={disabled}
          value={args[0] ?? ''}
          onChange={e => handleArgChange(0, e.target.value)}
          placeholder={t(
            'integrations.mailchimpSyncSettings.mergeFieldExpression'
          )}
          sx={{ flex: 1 }}
        />
      )}
    </ExpressionRow>
  );
}
