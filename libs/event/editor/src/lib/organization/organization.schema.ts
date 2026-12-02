import {
  type CreateOrganizationMutationVariables,
  type EditorOrganizationFragment,
  TagType,
} from '@wepublish/editor/api';
import {
  ORGANIZATION_CONTACT_LABEL_MAX_LENGTH,
  ORGANIZATION_CONTACTS_MAX,
  ORGANIZATION_TAGS_MAX,
} from '@wepublish/event/schedule';
import {
  crossField,
  type FormDefaultValues,
  type FormOutput,
  type FormValues,
  formFields,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

const ORGANIZATION_NAME_MAX_LENGTH = 100;
const ORGANIZATION_ZIP_MAX_LENGTH = 4;

export const LEGAL_STATUSES = [
  'association',
  'entreprise_individuelle',
  'societe_simple',
  'societe_collectif',
  'societe_commandite',
  'societe_anonyme',
  'societe_responsabilite_limitee',
  'societe_cooperative',
  'fondation',
  'collectif',
] as const;

const isFilled = (value: string) => value.trim() !== '';

const organizationContact = crossField(
  z.object({
    label: z
      .string()
      .trim()
      .max(ORGANIZATION_CONTACT_LABEL_MAX_LENGTH)
      .meta({ label: 'agenda.organizations.contacts.labelLabel' }),
    email: z
      .email({ error: 'agenda.organizations.errors.contactEmailInvalid' })
      .or(z.literal(''))
      .meta({ label: 'agenda.organizations.contacts.emailLabel' }),
    phone: z
      .string()
      .meta({ label: 'agenda.organizations.contacts.phoneLabel' }),
  }),
  ['email', 'phone'],
  ({ email, phone }) => isFilled(email) || isFilled(phone),
  {
    path: ['email'],
    error: 'agenda.organizations.errors.contactNeedsEmailOrPhone',
  }
);

export const organizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(ORGANIZATION_NAME_MAX_LENGTH)
    .meta({ label: 'agenda.organizations.form.name' }),
  subTitle: z.string().meta({ label: 'agenda.organizations.form.subTitle' }),
  about: formFields
    .textarea()
    .meta({ label: 'agenda.organizations.form.about' }),
  website: z.string().meta({ label: 'agenda.organizations.form.website' }),
  legalStatus: z
    .string()
    .nullish()
    .meta({ label: 'agenda.organizations.form.legalStatus' }),
  address: z.string().meta({ label: 'agenda.organizations.form.address' }),
  postOfficeBox: z
    .string()
    .meta({ label: 'agenda.organizations.form.postOfficeBox' }),
  zip: z
    .string()
    .trim()
    .max(ORGANIZATION_ZIP_MAX_LENGTH)
    .meta({ label: 'agenda.organizations.form.zip' }),
  city: z.string().meta({ label: 'agenda.organizations.form.city' }),
  regionId: z
    .string()
    .nullish()
    .meta({ label: 'agenda.organizations.form.region' }),
  tagIds: formFields
    .tags(TagType.Event)
    .max(ORGANIZATION_TAGS_MAX)
    .meta({ label: 'agenda.organizations.form.tags' }),
  affiliationIds: z.array(z.string()).meta({
    label: 'agenda.organizations.form.affiliations',
    helperText: 'agenda.organizations.form.affiliationsHelp',
  }),
  contacts: z
    .array(organizationContact)
    .max(ORGANIZATION_CONTACTS_MAX)
    .meta({ label: 'agenda.organizations.form.sections.contacts' }),
  enabled: formFields
    .switch()
    .default(true)
    .meta({ label: 'agenda.organizations.form.enabled' }),
  partner: formFields
    .switch()
    .meta({ label: 'agenda.organizations.form.partner' }),
});

export type OrganizationFormValues = FormValues<typeof organizationSchema>;

export const organizationTitleParams = ({ name }: OrganizationFormValues) => ({
  name,
});

export const fromOrganization = (
  organization: EditorOrganizationFragment
): FormDefaultValues<typeof organizationSchema> => {
  const sensitive =
    organization.__typename === 'SensitiveDataOrganization' ?
      organization
    : null;

  return {
    name: organization.name,
    subTitle: organization.subTitle ?? '',
    about: organization.about ?? '',
    website: organization.website ?? '',
    legalStatus: organization.legalStatus ?? null,
    address: organization.address ?? '',
    postOfficeBox: sensitive?.postOfficeBox ?? '',
    zip: organization.zip ?? '',
    city: organization.city ?? '',
    regionId: organization.regionId ?? null,
    tagIds: organization.tags.map(({ id }) => id),
    affiliationIds: organization.affiliations.map(({ id }) => id),
    contacts: organization.contacts.map(contact => ({
      label: contact.label ?? '',
      email: contact.email ?? '',
      phone: contact.phone ?? '',
    })),
    enabled: organization.enabled,
    partner: sensitive?.partner ?? false,
  };
};

const orNull = (value: string | null | undefined) => value?.trim() || null;

export const toOrganizationVariables = (
  values: FormOutput<typeof organizationSchema>
): CreateOrganizationMutationVariables => ({
  name: values.name,
  subTitle: orNull(values.subTitle),
  about: orNull(values.about),
  website: orNull(values.website),
  legalStatus: orNull(values.legalStatus),
  address: orNull(values.address),
  postOfficeBox: orNull(values.postOfficeBox),
  zip: orNull(values.zip),
  city: orNull(values.city),
  regionId: orNull(values.regionId),
  tagIds: values.tagIds,
  affiliationIds: values.affiliationIds,
  contacts: values.contacts.map(contact => ({
    label: orNull(contact.label),
    email: orNull(contact.email),
    phone: orNull(contact.phone),
  })),
  enabled: values.enabled,
  partner: values.partner,
});
