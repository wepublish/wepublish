import { fieldComponent, useField } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

import {
  bexioContactSyncField,
  type ContactSyncSetting,
} from './bexioContactSyncField';

function BexioContactSync({ setting }: { setting: ContactSyncSetting }) {
  const { t } = useTranslation();
  const { ref, ...field } = useField<boolean | null | undefined>();
  const { render: ContactSync } = bexioContactSyncField(setting, t);

  return (
    <div ref={ref}>
      <ContactSync
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        disabled={field.disabled || field.readOnly}
      />
    </div>
  );
}

export const BexioContactSyncInput = fieldComponent<
  boolean | null | undefined
>()(BexioContactSync);
