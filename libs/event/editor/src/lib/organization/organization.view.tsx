import { ORGANIZATION_TAGS_MAX } from '@wepublish/event/schedule';
import {
  bindComponent,
  formView,
  MultiSelectField,
  SelectField,
} from '@wepublish/form/editor';

import {
  OrganizationMembersSection,
  OrganizationVenuesSection,
} from './organization-aside';
import { organizationEditPath, ORGANIZATIONS_PATH } from './organization-paths';
import {
  LEGAL_STATUSES,
  type OrganizationFormValues,
  organizationSchema,
} from './organization.schema';

const Select = bindComponent(SelectField);
const MultiSelect = bindComponent(MultiSelectField);

const isLegalStatus = (
  value: unknown
): value is (typeof LEGAL_STATUSES)[number] =>
  (LEGAL_STATUSES as readonly unknown[]).includes(value);

const legalStatusOptions = ({ legalStatus }: OrganizationFormValues) =>
  legalStatus && !isLegalStatus(legalStatus) ?
    [...LEGAL_STATUSES, legalStatus]
  : [...LEGAL_STATUSES];

const legalStatusLabel = (value: unknown) =>
  isLegalStatus(value) ?
    `agenda.organizations.legalStatus.${value}`
  : <>{String(value)}</>;

export const organizationView = formView(organizationSchema, {
  paths: { list: ORGANIZATIONS_PATH, edit: organizationEditPath },
  sections: [
    {
      title: 'agenda.organizations.form.sections.details',
      fields: ['name', 'subTitle', 'about', 'website', 'legalStatus'],
    },
    {
      title: 'agenda.organizations.form.sections.address',
      fields: ['address', 'postOfficeBox', ['zip', 'city'], 'regionId'],
    },
    {
      title: 'agenda.organizations.form.sections.categories',
      fields: ['tagIds', 'affiliationIds'],
    },
    {
      title: 'agenda.organizations.form.sections.contacts',
      fields: ['contacts'],
    },
    {
      title: 'agenda.organizations.form.sections.status',
      placement: 'aside',
      fields: ['enabled', 'partner'],
    },
    {
      title: 'agenda.organizations.members.title',
      placement: 'aside',
      modes: ['edit'],
      component: OrganizationMembersSection,
    },
    {
      title: 'agenda.organizations.venues.title',
      placement: 'aside',
      modes: ['edit'],
      component: OrganizationVenuesSection,
    },
  ],
  fields: {
    website: { props: { type: 'url' } },
    legalStatus: {
      component: Select,
      options: legalStatusOptions,
      optionLabel: legalStatusLabel,
    },
    regionId: { component: Select },
    tagIds: { guard: next => (next ?? []).length <= ORGANIZATION_TAGS_MAX },
    affiliationIds: { component: MultiSelect },
    contacts: {
      props: {
        variant: 'table',
        sortable: false,
        addLabel: 'agenda.organizations.contacts.add',
      },
    },
  },
});
