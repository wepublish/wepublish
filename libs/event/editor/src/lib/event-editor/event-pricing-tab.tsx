import { TICKETING_URL_SCHEMES } from '@wepublish/event/schedule';
import { editorForm } from '@wepublish/form/editor';
import { FormFields } from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

import { eventSchema } from '../event.schema';
import { EventRatesField } from '../pricing/event-rates-field';
import { EventSpecialRateField } from '../pricing/event-special-rate-field';

const { Field } = editorForm.fieldsFor(eventSchema);

export function EventPricingTab() {
  const { t } = useTranslation();

  return (
    <FormFields>
      <EventRatesField />
      <EventSpecialRateField />

      <Field
        name="ticketingUrl"
        props={{ type: 'url' }}
        helperText={
          <span>
            {t('agenda.editor.ticketingUrlHelp', {
              schemes: TICKETING_URL_SCHEMES.join(', '),
            })}
          </span>
        }
      />
    </FormFields>
  );
}
