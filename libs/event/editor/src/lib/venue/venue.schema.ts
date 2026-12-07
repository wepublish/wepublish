import type {
  CreatePlaceMutationVariables,
  EditorPlaceFragment,
  GintoEntryOptionFragment,
} from '@wepublish/editor/api';
import {
  type FormDefaultValues,
  type FormOutput,
  formFields,
} from '@wepublish/form/editor';
import type { OrganizationOption } from '@wepublish/ui/editor';
import { z } from 'zod/v4';

const VENUE_NAME_MAX_LENGTH = 90;

export type GintoEntryOption = Pick<
  GintoEntryOptionFragment,
  'entryId' | 'name'
> &
  Partial<Pick<GintoEntryOptionFragment, 'address' | 'zip' | 'city'>>;
const VENUE_ZIP_MAX_LENGTH = 4;

export const venueSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(VENUE_NAME_MAX_LENGTH)
    .meta({ label: 'agenda.venues.form.name' }),
  about: formFields.textarea().meta({ label: 'agenda.venues.form.about' }),
  capacity: z.string().meta({ label: 'agenda.venues.form.capacity' }),
  website: z.string().meta({ label: 'agenda.venues.form.website' }),
  address: z
    .string()
    .trim()
    .min(1)
    .meta({ label: 'agenda.venues.form.address' }),
  zip: z
    .string()
    .trim()
    .min(1)
    .max(VENUE_ZIP_MAX_LENGTH)
    .meta({ label: 'agenda.venues.form.zip' }),
  city: z.string().trim().min(1).meta({ label: 'agenda.venues.form.city' }),
  regionId: z.string().nullish().meta({ label: 'agenda.venues.form.region' }),
  organization: z
    .custom<OrganizationOption>()
    .nullable()
    .meta({ label: 'agenda.venues.form.organization' }),
  enabled: formFields
    .switch()
    .default(true)
    .meta({ label: 'agenda.venues.form.enabled' }),
  private: z.boolean().meta({
    label: 'agenda.venues.form.private',
    helperText: 'agenda.venues.form.privateHelp',
  }),
  wheelchairAccessible: z
    .boolean()
    .meta({ label: 'agenda.venues.form.wheelchairAccessible' }),
  wheelchairAccessibleToilets: z
    .boolean()
    .meta({ label: 'agenda.venues.form.wheelchairAccessibleToilets' }),
  wheelchairAccessibleParking: z
    .boolean()
    .meta({ label: 'agenda.venues.form.wheelchairAccessibleParking' }),
  gintoEntry: z.custom<GintoEntryOption>().nullable().meta({
    label: 'agenda.venues.form.gintoEntry',
    helperText: 'agenda.venues.form.gintoEntryHelp',
  }),
});

export const venueTitleParams = ({ name }: { name?: string | null }) => ({
  name,
});

export const fromPlace = (
  place: EditorPlaceFragment
): FormDefaultValues<typeof venueSchema> => ({
  name: place.name,
  about: place.about ?? '',
  address: place.address,
  zip: place.zip,
  city: place.city,
  capacity: place.capacity ?? '',
  website: place.website ?? '',
  regionId: place.regionId ?? null,
  organization:
    place.organization ?
      { id: place.organization.id, name: place.organization.name }
    : null,
  enabled: place.enabled,
  private: place.private,
  wheelchairAccessible: place.wheelchairAccessible,
  wheelchairAccessibleParking: place.wheelchairAccessibleParking,
  wheelchairAccessibleToilets: place.wheelchairAccessibleToilets,
  gintoEntry:
    place.gintoEntry ??
    (place.gintoEntryId ?
      { entryId: place.gintoEntryId, name: place.gintoEntryId }
    : null),
});

const orNull = (value: string | null | undefined) => value?.trim() || null;

export const toPlaceVariables = (
  values: FormOutput<typeof venueSchema>
): CreatePlaceMutationVariables => ({
  name: values.name,
  about: orNull(values.about),
  address: values.address,
  zip: values.zip,
  city: values.city,
  capacity: orNull(values.capacity),
  website: orNull(values.website),
  regionId: orNull(values.regionId),
  organizationId: values.organization?.id ?? null,
  enabled: values.enabled,
  private: values.private,
  wheelchairAccessible: values.wheelchairAccessible,
  wheelchairAccessibleParking: values.wheelchairAccessibleParking,
  wheelchairAccessibleToilets: values.wheelchairAccessibleToilets,
  gintoEntryId: values.gintoEntry?.entryId ?? null,
});
