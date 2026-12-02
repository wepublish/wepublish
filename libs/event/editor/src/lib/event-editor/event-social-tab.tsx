import { EditorEventFragment } from '@wepublish/editor/api';
import { editorForm, type FormValues } from '@wepublish/form/editor';
import {
  FormFields,
  FormSectionTitle,
  getSeoPreviewData,
  SeoContentType,
  SocialPreviews,
} from '@wepublish/ui/editor';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

export function EventSocialTab({
  event,
}: {
  event: EditorEventFragment | undefined;
}) {
  const { t } = useTranslation();
  const values = useWatch() as FormValues<typeof eventSchema>;

  return (
    <FormFields>
      <FormSectionTitle>{t('agenda.editor.sections.search')}</FormSectionTitle>
      <Field name="slug" />
      <Field name="seoTitle" />
      <Field name="seoDescription" />

      <FormSectionTitle>{t('agenda.editor.sections.social')}</FormSectionTitle>
      <Field name="socialMediaImage" />
      <Field name="socialMediaTitle" />
      <Field name="socialMediaDescription" />

      <SocialPreviews
        data={getSeoPreviewData(
          SeoContentType.Event,
          {
            title: values.name,
            lead: values.printDescription,
            seoTitle: values.seoTitle,
            seoDescription: values.seoDescription,
            socialMediaTitle: values.socialMediaTitle,
            socialMediaDescription: values.socialMediaDescription,
            url: event?.url,
            socialMediaImage: values.socialMediaImage,
          },
          {}
        )}
      />
    </FormFields>
  );
}
