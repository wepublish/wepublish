import {
  bindComponent,
  type FormOutput,
  type SaveContext,
  setFieldError,
} from '@wepublish/form/editor';
import { CanUpdateOtherOrganizations } from '@wepublish/permissions';
import { useAuthorisation } from '@wepublish/ui/editor';

import { useRegionOptions } from '../use-region-options';
import { GintoEntryField } from './ginto-entry-field';
import { OrganizationField } from './organization-field';
import type { venueSchema } from './venue.schema';

const OrganizationPicker = bindComponent(OrganizationField);
const GintoEntryPicker = bindComponent(GintoEntryField);

export function useVenueFields(mayChangeEnabled?: boolean) {
  const mayUseAny = useAuthorisation(CanUpdateOtherOrganizations.id) === true;
  const regionOptions = useRegionOptions();
  const enabledEditable = mayChangeEnabled ?? mayUseAny;

  const fields = {
    regionId: { options: regionOptions },
    organization: {
      component: OrganizationPicker,
      helperText:
        mayUseAny ?
          'agenda.venues.form.organizationAnyHelp'
        : 'agenda.venues.form.organizationMineHelp',
    },
    gintoEntry: { component: GintoEntryPicker },
    enabled: {
      disabled: !enabledEditable,
      helperText:
        enabledEditable ?
          'agenda.venues.form.enabledHelp'
        : 'agenda.venues.form.privilegedLocked',
    },
  };

  const missingOrganization = (
    values: FormOutput<typeof venueSchema>,
    { form }: SaveContext<typeof venueSchema>
  ) => {
    if (mayUseAny || values.organization) {
      return false;
    }

    setFieldError(
      form,
      'organization',
      'agenda.venues.errors.organizationRequired'
    );

    return true;
  };

  return { fields, missingOrganization };
}
