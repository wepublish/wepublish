import { useQuery } from '@apollo/client/react';
import { EventAffiliationsDocument } from '@wepublish/editor/api';
import {
  ORGANIZATION_CONTACTS_MAX,
  ORGANIZATION_TAGS_MAX,
} from '@wepublish/event/schedule';
import type { ViewFields } from '@wepublish/form/editor';
import { useTranslation } from 'react-i18next';

import { useRegionOptions } from '../use-region-options';
import type {
  OrganizationFormValues,
  organizationSchema,
} from './organization.schema';

type OrganizationFieldsOptions = {
  sensitive: boolean;
  mayChangePrivileged: boolean;
};

export function useOrganizationFields({
  sensitive,
  mayChangePrivileged,
}: OrganizationFieldsOptions): ViewFields<typeof organizationSchema> {
  const { t } = useTranslation();
  const regionOptions = useRegionOptions();
  const { data } = useQuery(EventAffiliationsDocument);
  const affiliations = data?.eventAffiliations ?? [];
  const affiliationNames = new Map(
    affiliations.map(affiliation => [affiliation.id, affiliation.name])
  );

  const affiliationOptions = ({ affiliationIds }: OrganizationFormValues) => [
    ...affiliations.map(({ id, name }) => ({ value: id, label: name })),
    ...(affiliationIds ?? [])
      .filter(id => !affiliationNames.has(id))
      .map(id => ({ value: id, label: id })),
  ];

  return {
    postOfficeBox: { hidden: !sensitive },
    regionId: { options: regionOptions },
    affiliationIds: { options: affiliationOptions },
    tagIds: {
      helperText: ({ tagIds }: OrganizationFormValues) => (
        <span>
          {(tagIds ?? []).length >= ORGANIZATION_TAGS_MAX ?
            t('agenda.organizations.form.tagsAtMax', {
              max: ORGANIZATION_TAGS_MAX,
            })
          : t('agenda.organizations.form.tagsHelp', {
              max: ORGANIZATION_TAGS_MAX,
            })
          }
        </span>
      ),
    },
    contacts: {
      helperText: ({ contacts }: OrganizationFormValues) => (
        <span>
          {(contacts ?? []).length >= ORGANIZATION_CONTACTS_MAX ?
            t('agenda.organizations.contacts.atMax', {
              max: ORGANIZATION_CONTACTS_MAX,
            })
          : t('agenda.organizations.contacts.help', {
              max: ORGANIZATION_CONTACTS_MAX,
            })
          }
        </span>
      ),
    },
    enabled: {
      disabled: !mayChangePrivileged,
      helperText:
        mayChangePrivileged ?
          'agenda.organizations.form.enabledHelp'
        : 'agenda.organizations.form.privilegedLocked',
    },
    partner: {
      disabled: !mayChangePrivileged,
      helperText:
        mayChangePrivileged ?
          'agenda.organizations.form.partnerHelp'
        : 'agenda.organizations.form.privilegedLocked',
    },
  };
}
