import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  CreatePlaceDocument,
  DeletePlaceDocument,
  EditorPlaceDocument,
  EditorPlaceFragment,
  EventRegionsDocument,
  GintoEntriesDocument,
  TinyOrganizationListDocument,
  UpdatePlaceDocument,
} from '@wepublish/editor/api';
import {
  CanUpdateOrganization,
  CanUpdateOtherOrganizations,
} from '@wepublish/permissions';
import { Route, Routes, useLocation } from 'react-router-dom';
import type { Mock } from 'vitest';

import { renderWith } from '../event-list/test-helpers';
import { CreateVenue, CreateVenueForm } from './create-venue';
import { EditVenue, EditVenueForm } from './edit-venue';
import { testPlace } from './test-helpers';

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

const MEMBER = [CanUpdateOrganization.id];
const AGENDA_ADMIN = [CanUpdateOrganization.id, CanUpdateOtherOrganizations.id];

const EQUILIBRE = {
  __typename: 'SensitiveDataOrganization',
  id: 'org-1',
  name: 'Equilibre',
};

const NUITHONIE_ENTRY = {
  __typename: 'GintoEntry' as const,
  entryId: 'entry-42',
  name: 'Nuithonie',
  address: 'Rue du Centre 7',
  zip: '1752',
  city: 'Villars-sur-Glâne',
  detailUrl: 'https://www.ginto.guide/entries/entry-42',
  pictograms: [{ Id: 1, Name: 'Rollstuhlgängig' }],
};

let place: EditorPlaceFragment;
const createPlace = vi.fn();
const updatePlace = vi.fn();
const deletePlace = vi.fn();
const query = vi.fn();

beforeEach(() => {
  place = testPlace();
  createPlace
    .mockReset()
    .mockResolvedValue({ data: { createPlace: { id: 'place-new' } } });
  updatePlace.mockReset().mockResolvedValue({ data: { updatePlace: place } });
  deletePlace.mockReset().mockResolvedValue({ data: {} });
  query.mockReset().mockImplementation(({ query: document }) =>
    Promise.resolve(
      document === EditorPlaceDocument ? { data: { place } }
      : document === TinyOrganizationListDocument ?
        { data: { organizations: { nodes: [EQUILIBRE], totalCount: 1 } } }
      : { data: {} }
    )
  );
  mockedUseApolloClient.mockReturnValue({ query });
  mockedUseQuery.mockReset().mockImplementation((document, options) => {
    if (options?.skip) {
      return { data: undefined, loading: false };
    }

    if (document === EditorPlaceDocument) {
      return { data: { place }, loading: false };
    }

    if (document === EventRegionsDocument) {
      return {
        data: {
          eventRegions: [
            { __typename: 'EventRegion', id: 'region-1', name: 'Stadt Bern' },
          ],
        },
      };
    }

    if (document === TinyOrganizationListDocument) {
      return {
        data: { organizations: { nodes: [EQUILIBRE], totalCount: 1 } },
      };
    }

    if (document === GintoEntriesDocument) {
      return { data: { gintoEntries: [NUITHONIE_ENTRY] }, loading: false };
    }

    return { data: undefined, loading: false };
  });
  mockedUseMutation.mockImplementation(document => [
    document === CreatePlaceDocument ? createPlace
    : document === UpdatePlaceDocument ? updatePlace
    : document === DeletePlaceDocument ? deletePlace
    : vi.fn(),
    { loading: false },
  ]);
});

function LocationProbe() {
  const location = useLocation();

  return <output data-testid="location">{location.pathname}</output>;
}

const renderEdit = (permissions = MEMBER) =>
  render(
    renderWith(
      <>
        <Routes>
          <Route
            path="/venues/edit/:id"
            element={<EditVenue />}
          />
          <Route
            path="/venues"
            element={<p>venue list</p>}
          />
        </Routes>
        <LocationProbe />
      </>,
      { permissions, route: '/venues/edit/place-1' }
    )
  );

const renderCreate = (permissions = MEMBER, route = '/venues/create') =>
  render(
    renderWith(
      <>
        <Routes>
          <Route
            path="/venues/create"
            element={<CreateVenue />}
          />
        </Routes>
        <LocationProbe />
      </>,
      { permissions, route }
    )
  );

const nameField = () =>
  screen.findByRole('textbox', { name: /^agenda\.venues\.form\.name/ });

const textbox = (name: string) =>
  screen.getByRole('textbox', {
    name: new RegExp(`^agenda\\.venues\\.form\\.${name}`),
  });

const fillAddress = () => {
  fireEvent.change(textbox('address'), {
    target: { value: 'Rue du Centre 7' },
  });
  fireEvent.change(textbox('zip'), { target: { value: '1752' } });
  fireEvent.change(textbox('city'), {
    target: { value: 'Villars-sur-Glâne' },
  });
};

describe('EditVenue', () => {
  it('is memoised by the React Compiler', () => {
    expect(EditVenueForm.toString()).toMatch(/\$\[\d+\]/);
    expect(CreateVenueForm.toString()).toMatch(/\$\[\d+\]/);
  });

  it('loads the venue into the form', async () => {
    renderEdit();

    expect(await nameField()).toHaveValue('Nuithonie');
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        query: EditorPlaceDocument,
        variables: { id: 'place-1' },
      })
    );
  });

  it('labels private by its effect', async () => {
    renderEdit();
    await nameField();

    expect(
      screen.getByRole('checkbox', { name: 'agenda.venues.form.private' })
    ).not.toBeChecked();
    expect(
      screen.getByText('agenda.venues.form.privateHelp')
    ).toBeInTheDocument();
  });

  it('groups the accessibility self-declaration and shows the Ginto data read-only', async () => {
    place = testPlace({
      gintoEntryId: 'entry-42',
      gintoEntry: NUITHONIE_ENTRY,
    });
    renderEdit();
    await nameField();

    const group = screen.getByRole('group', {
      name: 'agenda.venues.form.accessibility',
    });

    expect(group).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', {
        name: 'agenda.venues.form.wheelchairAccessible',
      })
    ).toBeChecked();
    expect(
      screen.getByRole('link', { name: /agenda.venues.proInfirmis.open/ })
    ).toHaveAttribute('href', 'https://www.ginto.guide/entries/entry-42');
    expect(
      screen.getByRole('combobox', { name: 'agenda.venues.form.gintoEntry' })
    ).toHaveValue('Nuithonie, Villars-sur-Glâne');
  });

  it('links the venue to a Ginto entry found by its name', async () => {
    renderEdit();
    await nameField();

    const picker = screen.getByRole('combobox', {
      name: 'agenda.venues.form.gintoEntry',
    });

    picker.focus();
    fireEvent.change(picker, { target: { value: 'Nuit' } });
    fireEvent.click(await screen.findByRole('option', { name: /Nuithonie/ }));
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updatePlace).toHaveBeenCalled());
    expect(updatePlace.mock.calls[0][0].variables).toEqual(
      expect.objectContaining({ gintoEntryId: 'entry-42' })
    );
    expect(mockedUseQuery).toHaveBeenCalledWith(
      GintoEntriesDocument,
      expect.objectContaining({ variables: { search: 'Nuit' }, skip: false })
    );
  });

  it('keeps a link whose entry Ginto cannot answer for right now', async () => {
    place = testPlace({ gintoEntryId: 'entry-42', gintoEntry: null });
    renderEdit();
    await nameField();

    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updatePlace).toHaveBeenCalled());
    expect(updatePlace.mock.calls[0][0].variables).toEqual(
      expect.objectContaining({ gintoEntryId: 'entry-42' })
    );
  });

  it('saves the venue with its organisation and flags', async () => {
    renderEdit();

    fireEvent.change(await nameField(), {
      target: { value: 'Nuithonie Salle' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'agenda.venues.form.private' })
    );
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updatePlace).toHaveBeenCalled());
    expect(updatePlace.mock.calls[0][0].variables).toEqual(
      expect.objectContaining({
        id: 'place-1',
        name: 'Nuithonie Salle',
        organizationId: 'org-1',
        private: true,
        wheelchairAccessible: true,
        wheelchairAccessibleToilets: true,
        wheelchairAccessibleParking: false,
      })
    );
  });

  it('locks enabled for a member and says who can change it', async () => {
    renderEdit();
    await nameField();

    expect(
      screen.getByRole('switch', { name: 'agenda.venues.form.enabled' })
    ).toBeDisabled();
    expect(
      screen.getByText('agenda.venues.form.privilegedLocked')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'agenda.venues.form.private' })
    ).toBeEnabled();
  });

  it('lets an agenda administrator switch the venue off', async () => {
    place = testPlace({
      viewerCan: {
        __typename: 'PlaceViewerPermissions',
        update: true,
        updatePrivileged: true,
        delete: true,
      },
    });
    renderEdit(AGENDA_ADMIN);
    await nameField();

    fireEvent.click(
      screen.getByRole('switch', { name: 'agenda.venues.form.enabled' })
    );
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updatePlace).toHaveBeenCalled());
    expect(updatePlace.mock.calls[0][0].variables.enabled).toBe(false);
  });

  it('marks an emptied name as required and does not save', async () => {
    renderEdit();

    fireEvent.change(await nameField(), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('saveButton'));

    expect(
      await screen.findByText(/^form\.errors\.required/)
    ).toBeInTheDocument();
    expect(updatePlace).not.toHaveBeenCalled();
  });

  it("explains a refused delete with the API's reason about future dates", async () => {
    deletePlace.mockRejectedValue(
      new Error('Place place-1 still has 3 upcoming events.')
    );
    renderEdit();
    await nameField();

    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.venues.delete.action' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.venues.delete.confirm' })
    );

    expect(
      await screen.findByText('agenda.venues.delete.upcoming 3')
    ).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/venues/edit/place-1'
    );
  });

  it('goes back to the list after a delete', async () => {
    renderEdit();
    await nameField();

    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.venues.delete.action' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'agenda.venues.delete.confirm' })
    );

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/venues$/)
    );
    expect(deletePlace).toHaveBeenCalledWith({ variables: { id: 'place-1' } });
  });

  it('explains a venue the caller may not change', async () => {
    place = testPlace({
      viewerCan: {
        __typename: 'PlaceViewerPermissions',
        update: false,
        updatePrivileged: false,
        delete: false,
      },
    });
    renderEdit([]);

    expect(await nameField()).toBeDisabled();
    expect(screen.getByText('agenda.venues.form.readOnly')).toBeInTheDocument();
    expect(screen.queryByTestId('saveButton')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'agenda.venues.delete.action' })
    ).not.toBeInTheDocument();
  });
});

describe('EditVenue saving', () => {
  it('saves exactly these variables and goes back to the list on save and close', async () => {
    renderEdit();

    await nameField();
    fireEvent.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/venues$/)
    );
    expect(updatePlace.mock.calls[0][0].variables).toStrictEqual({
      id: 'place-1',
      name: 'Nuithonie',
      about: 'A theatre',
      address: 'Rue du Centre 7',
      zip: '1752',
      city: 'Villars-sur-Glâne',
      capacity: '500 seats',
      website: 'https://nuithonie.ch',
      regionId: 'region-1',
      organizationId: 'org-1',
      enabled: true,
      private: false,
      wheelchairAccessible: true,
      wheelchairAccessibleParking: false,
      wheelchairAccessibleToilets: true,
      gintoEntryId: null,
    });
  });

  it('stays on the venue when the server refuses the save', async () => {
    updatePlace.mockRejectedValue(new Error('boom'));
    renderEdit();

    await nameField();
    fireEvent.click(screen.getByTestId('saveAndCloseButton'));

    expect(await screen.findByText('form.errors.server')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/venues/edit/place-1'
    );
  });
});

describe('CreateVenue', () => {
  it('preselects the organisation from the address and opens the new venue', async () => {
    renderCreate(MEMBER, '/venues/create?organizationId=org-1');

    fireEvent.change(await nameField(), { target: { value: 'Nuithonie' } });
    fillAddress();
    fireEvent.click(screen.getByTestId('saveButton'));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/venues/edit/place-new'
      )
    );
    expect(createPlace.mock.calls[0][0].variables).toStrictEqual({
      name: 'Nuithonie',
      about: null,
      address: 'Rue du Centre 7',
      zip: '1752',
      city: 'Villars-sur-Glâne',
      capacity: null,
      website: null,
      regionId: null,
      organizationId: 'org-1',
      enabled: true,
      private: false,
      wheelchairAccessible: false,
      wheelchairAccessibleParking: false,
      wheelchairAccessibleToilets: false,
      gintoEntryId: null,
    });
  });

  it('locks enabled on a new venue unless the caller is an agenda administrator', async () => {
    const { unmount } = renderCreate();
    await nameField();

    expect(
      screen.getByRole('switch', { name: 'agenda.venues.form.enabled' })
    ).toBeDisabled();

    unmount();
    renderCreate(AGENDA_ADMIN);
    await nameField();

    expect(
      screen.getByRole('switch', { name: 'agenda.venues.form.enabled' })
    ).toBeEnabled();
  });

  it('asks a member for one of their organisations', async () => {
    renderCreate();

    fireEvent.change(await nameField(), { target: { value: 'Nuithonie' } });
    fillAddress();
    fireEvent.click(screen.getByTestId('saveButton'));

    expect(
      await screen.findByText('agenda.venues.errors.organizationRequired')
    ).toBeInTheDocument();
    expect(createPlace).not.toHaveBeenCalled();
  });

  it('lets an agenda administrator file a venue without an organisation', async () => {
    renderCreate(AGENDA_ADMIN);

    fireEvent.change(await nameField(), { target: { value: 'Nuithonie' } });
    fillAddress();
    fireEvent.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/venues$/)
    );

    await waitFor(() => expect(createPlace).toHaveBeenCalled());
    expect(createPlace.mock.calls[0][0].variables.organizationId).toBeNull();
  });
});
