import { bindComponent, editorForm, useField } from '@wepublish/form/editor';
import { CanUpdateOtherOrganizationEvents } from '@wepublish/permissions';
import {
  OrganizationSelectPicker,
  useAuthorisation,
} from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

import { EventOrganizationOption, eventSchema } from '../event.schema';

const { Field } = editorForm.fieldsFor(eventSchema);

function OrganizationInput({ clearable }: { clearable: boolean }) {
  const { ref: _ref, ...field } = useField<
    EventOrganizationOption | null | undefined
  >();
  const mayChooseAny =
    useAuthorisation(CanUpdateOtherOrganizationEvents.id) === true;

  return (
    <OrganizationSelectPicker
      name={field.name}
      label={field.label}
      mine={!mayChooseAny}
      disabled={field.disabled || field.readOnly}
      disableClearable={!clearable}
      error={field.invalid}
      helperText={field.error ?? field.helperText}
      value={field.value ?? null}
      onChange={organization =>
        field.onChange(
          organization ? { id: organization.id, name: organization.name } : null
        )
      }
    />
  );
}

export const ClearableOrganization = bindComponent(OrganizationInput, {
  clearable: true,
});
const KeptOrganization = bindComponent(OrganizationInput, {
  clearable: false,
});

export function EventOrganizationField({
  isNew,
  viewerCan,
}: {
  isNew: boolean;
  viewerCan?: { moveOrganization: boolean; clearOrganization: boolean } | null;
}) {
  const { t } = useTranslation();
  const mayChooseAny =
    useAuthorisation(CanUpdateOtherOrganizationEvents.id) === true;
  const locked = !isNew && viewerCan?.moveOrganization !== true;
  const keepsOrganization = !isNew && viewerCan?.clearOrganization !== true;

  const helperText =
    viewerCan?.moveOrganization === false ? t('agenda.form.organizationLocked')
    : locked ? undefined
    : keepsOrganization ? t('agenda.form.organizationKeep')
    : mayChooseAny ? t('agenda.form.organizationHelpAll')
    : t('agenda.form.organizationHelpMine');

  return (
    <Field
      name="organization"
      component={keepsOrganization ? KeptOrganization : ClearableOrganization}
      disabled={locked}
      helperText={helperText && <span>{helperText}</span>}
    />
  );
}
