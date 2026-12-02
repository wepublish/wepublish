import { editorForm } from '@wepublish/form/editor';

import { eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

export function EventRatesField() {
  return (
    <Field
      name="rates"
      props={{ variant: 'table', addLabel: 'agenda.rates.add' }}
    />
  );
}
