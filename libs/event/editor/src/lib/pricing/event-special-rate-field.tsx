import {
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
} from '@mui/material';
import { EventSpecialRate } from '@wepublish/editor/api';
import { bindComponent, editorForm, useField } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

import { eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

const NONE = 'none';

function SpecialRateInput() {
  const { t } = useTranslation();
  const { ref, ...field } = useField<EventSpecialRate | null | undefined>();
  const labelId = `${field.id}-label`;

  return (
    <FormControl disabled={field.disabled}>
      <FormLabel id={labelId}>{field.label}</FormLabel>
      <RadioGroup
        aria-labelledby={labelId}
        name={field.name}
        value={field.value ?? NONE}
        onChange={(_event, value) =>
          field.onChange(value === NONE ? null : (value as EventSpecialRate))
        }
        onBlur={field.onBlur}
      >
        <FormControlLabel
          value={NONE}
          control={<Radio slotProps={{ input: { ref } }} />}
          label={t('agenda.rates.special.none')}
        />
        {field.options.map(option => (
          <FormControlLabel
            key={String(option.value)}
            value={option.value}
            control={<Radio />}
            label={option.label}
          />
        ))}
      </RadioGroup>
    </FormControl>
  );
}

const SpecialRate = bindComponent(SpecialRateInput);

export function EventSpecialRateField() {
  return (
    <Field
      name="specialRate"
      component={SpecialRate}
    />
  );
}
