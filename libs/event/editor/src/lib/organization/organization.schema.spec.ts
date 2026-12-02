import {
  fromOrganization,
  LEGAL_STATUSES,
  organizationSchema,
  toOrganizationVariables,
} from './organization.schema';
import { testOrganization } from './test-helpers';

const contact = (value: Record<string, string>) => ({
  label: '',
  email: '',
  phone: '',
  ...value,
});

const valid = {
  name: 'Equilibre',
  subTitle: '',
  about: '',
  website: '',
  legalStatus: null,
  address: '',
  postOfficeBox: '',
  zip: '',
  city: '',
  regionId: null,
  tagIds: [],
  affiliationIds: [],
  contacts: [],
  enabled: true,
  partner: false,
};

const issues = (values: object) => {
  const result = organizationSchema.safeParse({ ...valid, ...values });

  return result.success ?
      []
    : result.error.issues.map(issue => ({
        path: issue.path.join('.'),
        code: issue.code,
        message:
          issue.code === 'invalid_union' ?
            issue.errors[0][0].message
          : issue.message,
      }));
};

describe('organizationSchema', () => {
  it('offers the ten legal forms BKa knows', () => {
    expect(LEGAL_STATUSES).toEqual([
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
    ]);
  });

  it('needs a name of at most 100 characters', () => {
    expect(issues({ name: '  ' })).toEqual([
      expect.objectContaining({ path: 'name', code: 'too_small' }),
    ]);
    expect(issues({ name: 'x'.repeat(100) })).toEqual([]);
    expect(issues({ name: 'x'.repeat(101) })).toEqual([
      expect.objectContaining({ path: 'name', code: 'too_big' }),
    ]);
  });

  it('takes a Swiss postcode of at most four characters', () => {
    expect(issues({ zip: '30111' })).toEqual([
      expect.objectContaining({ path: 'zip', code: 'too_big' }),
    ]);
  });

  it('caps the tags at three', () => {
    expect(issues({ tagIds: ['a', 'b', 'c', 'd'] })).toEqual([
      expect.objectContaining({ path: 'tagIds', code: 'too_big' }),
    ]);
  });

  it('checks each contact and points at the field', () => {
    expect(
      issues({
        contacts: [
          contact({ label: 'Box office' }),
          contact({ email: 'foo@' }),
          contact({ phone: '031 000 00 00', label: 'x'.repeat(25) }),
        ],
      })
    ).toEqual([
      expect.objectContaining({
        path: 'contacts.0.email',
        message: 'agenda.organizations.errors.contactNeedsEmailOrPhone',
      }),
      expect.objectContaining({
        path: 'contacts.1.email',
        message: 'agenda.organizations.errors.contactEmailInvalid',
      }),
      expect.objectContaining({ path: 'contacts.2.label', code: 'too_big' }),
    ]);
  });

  it('refuses a seventh contact', () => {
    expect(
      issues({
        contacts: Array.from({ length: 7 }, (_, index) =>
          contact({ phone: `031 ${index}` })
        ),
      })
    ).toEqual([expect.objectContaining({ path: 'contacts', code: 'too_big' })]);
  });
});

describe('fromOrganization', () => {
  it('fills the form from the editor view, sensitive fields included', () => {
    expect(fromOrganization(testOrganization())).toEqual({
      name: 'Equilibre',
      subTitle: 'Théâtre',
      about: 'Theatre in Fribourg',
      website: 'https://equilibre.ch',
      legalStatus: 'association',
      address: 'Place Jean-Tinguely 1',
      postOfficeBox: 'Postfach 12',
      zip: '1700',
      city: 'Fribourg',
      regionId: 'region-1',
      tagIds: ['tag-1'],
      affiliationIds: ['aff-1'],
      contacts: [{ label: 'Kasse', email: 'kasse@equilibre.ch', phone: '' }],
      enabled: true,
      partner: true,
    });
  });

  it('leaves the sensitive fields at their defaults for the public type', () => {
    expect(
      fromOrganization(testOrganization({ __typename: 'Organization' }))
    ).toMatchObject({ postOfficeBox: '', partner: false });
  });
});

describe('toOrganizationVariables', () => {
  it('sends blanks as null and every list whole', () => {
    expect(
      toOrganizationVariables({
        ...valid,
        name: 'Equilibre',
        website: ' ',
        tagIds: ['tag-1'],
        affiliationIds: ['aff-1'],
        contacts: [contact({ email: 'kasse@equilibre.ch', label: 'Kasse' })],
        partner: true,
      })
    ).toEqual({
      name: 'Equilibre',
      subTitle: null,
      about: null,
      website: null,
      legalStatus: null,
      address: null,
      postOfficeBox: null,
      zip: null,
      city: null,
      regionId: null,
      tagIds: ['tag-1'],
      affiliationIds: ['aff-1'],
      contacts: [{ label: 'Kasse', email: 'kasse@equilibre.ch', phone: null }],
      enabled: true,
      partner: true,
    });
  });
});
