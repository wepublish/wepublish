import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  CreateOrganizationDocument,
  DeleteOrganizationDocument,
  EditorOrganizationDocument,
  EditorOrganizationFragment,
  EventAffiliationsDocument,
  EventRegionsDocument,
  TagListDocument,
  TagType,
  UpdateOrganizationDocument,
} from '@wepublish/editor/api';
import { getFieldByLabel } from '@wepublish/form/editor/testing';
import {
  CanCreateOrganization,
  CanUpdateOrganization,
  CanUpdateOtherOrganizations,
} from '@wepublish/permissions';
import { Route, Routes, useLocation } from 'react-router-dom';
import type { Mock } from 'vitest';

import { renderWith } from '../event-list/test-helpers';
import { CreateOrganization } from './create-organization';
import { EditOrganization, EditOrganizationForm } from './edit-organization';
import { testOrganization } from './test-helpers';

vi.mock('react-i18next', async () =>
  (await import('../event-list/test-translate')).i18nMock()
);

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
  useApolloClient: vi.fn(),
}));

const mockedUseQuery = useQuery as unknown as Mock;
const mockedUseMutation = useMutation as unknown as Mock;
const mockedUseApolloClient = useApolloClient as unknown as Mock;

const MEMBER = [CanCreateOrganization.id, CanUpdateOrganization.id];
const AGENDA_ADMIN = [...MEMBER, CanUpdateOtherOrganizations.id];

const TAGS = ['Theater', 'Tanz', 'Musik', 'Kunst'].map((tag, index) => ({
  __typename: 'Tag',
  id: `tag-${index + 1}`,
  tag,
  type: TagType.Event,
}));

const contact = (index: number) => ({
  __typename: 'OrganizationContact' as const,
  id: `contact-${index}`,
  label: null,
  email: null,
  phone: `031 00${index}`,
});

let organization: EditorOrganizationFragment;
const createOrganization = vi.fn();
const updateOrganization = vi.fn();
const deleteOrganization = vi.fn();
const query = vi.fn();

beforeEach(() => {
  organization = testOrganization();
  createOrganization
    .mockReset()
    .mockResolvedValue({ data: { createOrganization: { id: 'org-new' } } });
  updateOrganization
    .mockReset()
    .mockResolvedValue({ data: { updateOrganization: organization } });
  deleteOrganization.mockReset().mockResolvedValue({ data: {} });
  query
    .mockReset()
    .mockImplementation(({ query: document }) =>
      Promise.resolve(
        document === EditorOrganizationDocument ?
          { data: { organization } }
        : { data: {} }
      )
    );
  mockedUseApolloClient.mockReturnValue({ query });
  mockedUseQuery.mockReset().mockImplementation(document => {
    if (document === EditorOrganizationDocument) {
      return { data: { organization }, loading: false };
    }

    if (document === EventRegionsDocument) {
      return {
        data: {
          eventRegions: [
            { __typename: 'EventRegion', id: 'region-1', name: 'Stadt Bern' },
            { __typename: 'EventRegion', id: 'region-2', name: 'Biel' },
            {
              __typename: 'EventRegion',
              id: 'region-3',
              name: 'Jura',
              enabled: false,
            },
          ],
        },
      };
    }

    if (document === EventAffiliationsDocument) {
      return {
        data: {
          eventAffiliations: [
            { __typename: 'EventAffiliation', id: 'aff-1', name: 'Kulturlegi' },
            { __typename: 'EventAffiliation', id: 'aff-2', name: 'AHV/IV' },
          ],
        },
      };
    }

    if (document === TagListDocument) {
      return {
        data: { tags: { nodes: TAGS, totalCount: TAGS.length } },
        refetch: vi.fn(),
      };
    }

    return { data: undefined, loading: false };
  });
  mockedUseMutation.mockImplementation(document => [
    document === CreateOrganizationDocument ? createOrganization
    : document === UpdateOrganizationDocument ? updateOrganization
    : document === DeleteOrganizationDocument ? deleteOrganization
    : vi.fn().mockResolvedValue({ data: {} }),
    { loading: false },
  ]);
});

function LocationProbe() {
  const location = useLocation();

  return <output data-testid="location">{location.pathname}</output>;
}

const renderEdit = (permissions = AGENDA_ADMIN) =>
  render(
    renderWith(
      <>
        <Routes>
          <Route
            path="/organizations/edit/:id"
            element={<EditOrganization />}
          />
        </Routes>
        <LocationProbe />
      </>,
      { permissions, route: '/organizations/edit/org-1' }
    )
  );

const renderCreate = (permissions = MEMBER) =>
  render(
    renderWith(
      <>
        <Routes>
          <Route
            path="/organizations/create"
            element={<CreateOrganization />}
          />
        </Routes>
        <LocationProbe />
      </>,
      { permissions, route: '/organizations/create' }
    )
  );

const nameField = () =>
  screen.findByRole('textbox', { name: /^agenda\.organizations\.form\.name/ });

const partnerSwitch = () =>
  screen.getByRole('switch', { name: 'agenda.organizations.form.partner' });

const enabledSwitch = () =>
  screen.getByRole('switch', { name: 'agenda.organizations.form.enabled' });

const location = () => screen.getByTestId('location');

describe('EditOrganization', () => {
  it('is memoised by the React Compiler', () => {
    expect(EditOrganizationForm.toString()).toMatch(/\$\[\d+\]/);
    expect(CreateOrganization.toString()).toMatch(/\$\[\d+\]/);
  });

  it('loads the organisation into the form', async () => {
    renderEdit();

    expect(await nameField()).toHaveValue('Equilibre');
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        query: EditorOrganizationDocument,
        variables: { id: 'org-1' },
      })
    );
    expect(
      getFieldByLabel('agenda.organizations.form.postOfficeBox')
    ).toHaveValue('Postfach 12');
  });

  it('hides the PO box of an organisation without sensitive data', async () => {
    organization = testOrganization({ __typename: 'Organization' });
    renderEdit();
    await nameField();

    expect(
      screen.queryByLabelText('agenda.organizations.form.postOfficeBox')
    ).not.toBeInTheDocument();
  });

  it('labels partner by its effect and lets only privileged callers change it', async () => {
    organization = testOrganization({
      viewerCan: {
        __typename: 'OrganizationViewerPermissions',
        update: true,
        updatePrivileged: false,
        delete: true,
        manageMembers: false,
      },
    });
    renderEdit(MEMBER);
    await nameField();

    expect(partnerSwitch()).toBeDisabled();
    expect(enabledSwitch()).toBeDisabled();
    expect(
      screen.getAllByText('agenda.organizations.form.privilegedLocked')
    ).toHaveLength(2);
  });

  it('lets a holder of the cross-organisation update permission change partner', async () => {
    renderEdit();
    await nameField();

    expect(partnerSwitch()).toBeEnabled();
    expect(enabledSwitch()).toBeEnabled();
    expect(
      screen.getByText('agenda.organizations.form.partnerHelp')
    ).toBeInTheDocument();
  });

  it('offers the ten legal forms and none', async () => {
    renderEdit();
    await nameField();

    fireEvent.mouseDown(
      screen.getByRole('combobox', {
        name: 'agenda.organizations.form.legalStatus',
      })
    );

    const options = within(screen.getByRole('listbox')).getAllByRole('option');

    expect(options).toHaveLength(11);
    expect(options[0]).toHaveTextContent('form.select.empty');
    expect(options[1]).toHaveTextContent(
      'agenda.organizations.legalStatus.association'
    );
  });

  it('keeps showing a legal form BKa no longer knows', async () => {
    organization = testOrganization({ legalStatus: 'verein_alt' });
    renderEdit();
    await nameField();

    expect(
      screen.getByRole('combobox', {
        name: 'agenda.organizations.form.legalStatus',
      })
    ).toHaveTextContent('verein_alt');
  });

  it('hides disabled regions except the one the organisation is in', async () => {
    organization = testOrganization({ regionId: 'region-1' });
    renderEdit();
    await nameField();

    fireEvent.mouseDown(
      screen.getByRole('combobox', { name: 'agenda.organizations.form.region' })
    );

    expect(
      within(screen.getByRole('listbox'))
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['form.select.empty', 'Stadt Bern', 'Biel']);
  });

  it('caps the tags at three and says so', async () => {
    organization = testOrganization({
      tags: TAGS.slice(0, 3).map(({ id, tag }) => ({
        __typename: 'Tag' as const,
        id,
        tag,
      })),
    });
    renderEdit();
    await nameField();

    expect(
      screen.getByText('agenda.organizations.form.tagsAtMax 3')
    ).toBeInTheDocument();
  });

  it('saves the whole form, resending unchanged partner and enabled', async () => {
    organization = testOrganization({
      viewerCan: {
        __typename: 'OrganizationViewerPermissions',
        update: true,
        updatePrivileged: false,
        delete: false,
        manageMembers: false,
      },
    });
    renderEdit(MEMBER);

    fireEvent.change(await nameField(), {
      target: { value: 'Théâtre Equilibre' },
    });
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updateOrganization).toHaveBeenCalled());
    expect(updateOrganization.mock.calls[0][0].variables).toStrictEqual({
      id: 'org-1',
      name: 'Théâtre Equilibre',
      subTitle: 'Théâtre',
      about: 'Theatre in Fribourg',
      website: 'https://equilibre.ch',
      legalStatus: 'association',
      address: 'Place Jean-Tinguely 1',
      postOfficeBox: 'Postfach 12',
      zip: '1700',
      city: 'Fribourg',
      regionId: 'region-1',
      partner: true,
      enabled: true,
      tagIds: ['tag-1'],
      affiliationIds: ['aff-1'],
      contacts: [{ label: 'Kasse', email: 'kasse@equilibre.ch', phone: null }],
    });
    expect(location()).toHaveTextContent('/organizations/edit/org-1');
  });

  it('marks an emptied name as required and does not save', async () => {
    renderEdit();

    fireEvent.change(await nameField(), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('saveButton'));

    expect(
      await screen.findByText(/^form\.errors\.required/)
    ).toBeInTheDocument();
    expect(updateOrganization).not.toHaveBeenCalled();
  });

  it('explains a read-only organisation instead of offering Save', async () => {
    organization = testOrganization({
      viewerCan: {
        __typename: 'OrganizationViewerPermissions',
        update: false,
        updatePrivileged: false,
        delete: false,
        manageMembers: false,
      },
    });
    renderEdit([]);

    expect(await nameField()).toBeDisabled();
    expect(
      screen.getByText('agenda.organizations.form.readOnly')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('saveButton')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'agenda.organizations.form.delete' })
    ).not.toBeInTheDocument();
  });

  it('goes back to the list after save and close', async () => {
    renderEdit();

    await nameField();
    fireEvent.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() =>
      expect(location()).toHaveTextContent(/^\/organizations$/)
    );
  });

  it('stays on the organisation when the server refuses the save', async () => {
    updateOrganization.mockRejectedValue(new Error('boom'));
    renderEdit();

    await nameField();
    fireEvent.click(screen.getByTestId('saveAndCloseButton'));

    expect(await screen.findByText('form.errors.server')).toBeInTheDocument();
    expect(location()).toHaveTextContent('/organizations/edit/org-1');
  });

  it('deletes the organisation after confirmation and goes back to the list', async () => {
    renderEdit();
    await nameField();

    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.organizations.form.delete' })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'agenda.organizations.list.confirmDelete',
      })
    );

    await waitFor(() =>
      expect(location()).toHaveTextContent(/^\/organizations$/)
    );
    expect(deleteOrganization).toHaveBeenCalledWith({
      variables: { id: 'org-1' },
    });
  });

  it('shows a refused delete in the dialog and stays', async () => {
    deleteOrganization.mockRejectedValue(new Error('Still has events.'));
    renderEdit();
    await nameField();

    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.organizations.form.delete' })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: 'agenda.organizations.list.confirmDelete',
      })
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Still has events.'
    );
    expect(location()).toHaveTextContent('/organizations/edit/org-1');
  });
});

describe('organisation contacts', () => {
  it('adds a contact with label, email and phone and saves it', async () => {
    organization = testOrganization({ contacts: [] });
    renderEdit();
    await nameField();

    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.organizations.contacts.add' })
    );
    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'agenda.organizations.contacts.emailLabel',
      }),
      { target: { value: 'kasse@equilibre.ch' } }
    );
    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'agenda.organizations.contacts.labelLabel',
      }),
      { target: { value: 'Kasse' } }
    );
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updateOrganization).toHaveBeenCalled());
    expect(updateOrganization.mock.calls[0][0].variables.contacts).toEqual([
      { label: 'Kasse', email: 'kasse@equilibre.ch', phone: null },
    ]);
  });

  it('stops offering Add at six contacts and says why', async () => {
    organization = testOrganization({
      contacts: [1, 2, 3, 4, 5, 6].map(contact),
    });
    renderEdit();
    await nameField();

    expect(
      screen.getByRole('button', { name: 'agenda.organizations.contacts.add' })
    ).toBeDisabled();
    expect(
      screen.getByText('agenda.organizations.contacts.atMax 6')
    ).toBeInTheDocument();
  });

  it('shows at the row that a contact needs an email or a phone number', async () => {
    organization = testOrganization({
      contacts: [{ ...contact(1), label: 'Kasse', phone: null }],
    });
    renderEdit();
    await nameField();

    fireEvent.click(screen.getByTestId('saveButton'));

    expect(
      await screen.findByText(
        'agenda.organizations.errors.contactNeedsEmailOrPhone'
      )
    ).toBeInTheDocument();
    expect(updateOrganization).not.toHaveBeenCalled();
  });
});

describe('CreateOrganization', () => {
  it('creates the organisation with exactly these variables and opens it', async () => {
    renderCreate();

    fireEvent.change(await nameField(), { target: { value: ' Equilibre ' } });
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() =>
      expect(location()).toHaveTextContent('/organizations/edit/org-new')
    );
    expect(createOrganization.mock.calls[0][0].variables).toStrictEqual({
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
      tagIds: [],
      affiliationIds: [],
      contacts: [],
      enabled: true,
      partner: false,
    });
  });

  it('goes back to the list after save and close', async () => {
    renderCreate();

    fireEvent.change(await nameField(), { target: { value: 'Equilibre' } });
    fireEvent.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() =>
      expect(location()).toHaveTextContent(/^\/organizations$/)
    );
  });

  it('offers the PO box on create', async () => {
    renderCreate();
    await nameField();

    expect(
      getFieldByLabel('agenda.organizations.form.postOfficeBox')
    ).toBeInTheDocument();
  });

  it('keeps partner and enabled locked for a creator without the cross-organisation permission', async () => {
    renderCreate();
    await nameField();

    expect(partnerSwitch()).toBeDisabled();
    expect(enabledSwitch()).toBeChecked();
  });

  it('lets an agenda administrator set partner on create', async () => {
    renderCreate(AGENDA_ADMIN);
    await nameField();

    expect(partnerSwitch()).toBeEnabled();
  });
});
