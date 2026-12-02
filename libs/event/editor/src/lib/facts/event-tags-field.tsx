import { EVENT_TAGS_MAX } from '@wepublish/event/schedule';
import { editorForm, type FormValues } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

import { eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

const withinMax = (next: string[] | null | undefined) =>
  (next ?? []).length <= EVENT_TAGS_MAX;

export function EventTagsField() {
  const { t } = useTranslation();

  const helperText = ({ tagIds }: FormValues<typeof eventSchema>) => (
    <span>
      {(tagIds ?? []).length >= EVENT_TAGS_MAX ?
        t('agenda.form.tagsAtMax', { max: EVENT_TAGS_MAX })
      : t('agenda.form.tagsHelp', { max: EVENT_TAGS_MAX })}
    </span>
  );

  return (
    <Field
      name="tagIds"
      guard={withinMax}
      helperText={helperText}
    />
  );
}
