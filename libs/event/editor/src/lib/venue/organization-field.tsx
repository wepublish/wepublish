import { useField } from '@wepublish/form/editor';
import { CanUpdateOtherOrganizations } from '@wepublish/permissions';
import {
  type OrganizationOption,
  OrganizationSelectPicker,
  useAuthorisation,
} from '@wepublish/ui/editor';

export function OrganizationField() {
  const { ref: _ref, ...field } = useField<
    OrganizationOption | null | undefined
  >();
  const mayUseAny = useAuthorisation(CanUpdateOtherOrganizations.id) === true;

  return (
    <OrganizationSelectPicker
      name={field.name}
      label={field.label}
      mine={!mayUseAny}
      disabled={field.disabled || field.readOnly}
      value={field.value ?? null}
      onChange={organization =>
        field.onChange(
          organization ? { id: organization.id, name: organization.name } : null
        )
      }
      error={field.invalid}
      helperText={field.error ?? field.helperText}
    />
  );
}
