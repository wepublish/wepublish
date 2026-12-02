import { useQuery } from '@apollo/client/react';
import { EventAudiencesDocument } from '@wepublish/editor/api';
import { bindComponent, editorForm, SelectField } from '@wepublish/form/editor';

import { eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

const Select = bindComponent(SelectField);

export function EventAudienceField() {
  const { data } = useQuery(EventAudiencesDocument);
  const options = (data?.eventAudiences ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  }));

  return (
    <Field
      name="audienceId"
      component={Select}
      options={options}
    />
  );
}
