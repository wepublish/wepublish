import { EditorEventFragment } from '@wepublish/editor/api';
import {
  characterCount,
  EVENT_PRINT_DESCRIPTION_MAX_LENGTH,
} from '@wepublish/event/schedule';
import { editorForm, type FormValues } from '@wepublish/form/editor';
import { FormFields, FormSectionTitle } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

import { eventSchema } from '../event.schema';
import { EventAudienceField } from '../facts/event-audience-field';
import { EventOrganizationField } from '../facts/event-organization-field';
import { EventOwnerField } from '../facts/event-owner-field';
import { EventPlaceField } from '../facts/event-place-field';
import { EventTagsField } from '../facts/event-tags-field';
import { EventImagesField } from '../images/event-images-field';

const { Field } = editorForm.fieldsFor(eventSchema);

export function EventGeneralTab({
  event,
}: {
  event: EditorEventFragment | undefined;
}) {
  const { t } = useTranslation();
  const isNew = !event;

  const printDescriptionHelp = ({
    printDescription,
  }: FormValues<typeof eventSchema>) => (
    <span>
      {t('agenda.editor.printDescriptionHelp', {
        current: characterCount(printDescription ?? ''),
        max: EVENT_PRINT_DESCRIPTION_MAX_LENGTH,
      })}
    </span>
  );

  return (
    <FormFields>
      <FormSectionTitle>{t('agenda.editor.sections.content')}</FormSectionTitle>

      <Field
        name="printDescription"
        helperText={printDescriptionHelp}
      />

      <EventImagesField />

      <FormSectionTitle>{t('agenda.editor.sections.facts')}</FormSectionTitle>

      <Field name="status" />

      <EventPlaceField />

      <EventTagsField />

      <EventAudienceField />

      <EventOrganizationField
        isNew={isNew}
        viewerCan={event?.viewerCan}
      />

      <EventOwnerField
        isNew={isNew}
        viewerCan={event?.viewerCan}
      />

      <Field name="showInPrint" />
    </FormFields>
  );
}
