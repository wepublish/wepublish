import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type CreateUserMutationVariables,
  type FullUserFragment,
  type FullUserRoleFragment,
  type UpdateUserMutationVariables,
  AccountCreationMailDocument,
  CreateUserDocument,
  EmailQualityLevel,
  FeaturesDocument,
  InvoicesDocument,
  MailLogsDocument,
  MailTemplateDocument,
  UpdateUserDocument,
  UserDocument,
  UserEvent,
  UserRoleListDocument,
  UserSubscriptionListDocument,
} from '@wepublish/editor/api';
import {
  formSectionOf,
  getFieldByLabel,
  renderFormRoutes,
  userFixture,
} from '@wepublish/form/editor/testing';
import {
  type Permission,
  AllPermissions,
  CanCreateUser,
  CanGetUsers,
  CanUpdateSettings,
} from '@wepublish/permissions';
import {
  type AuthContextState,
  AuthContext,
  FeaturesProvider,
} from '@wepublish/ui/editor';
import type { ReactNode } from 'react';

import { UserCreateView } from './userCreateView';
import { UserEditView } from './userEditView';

type Mock = MockLink.MockedResponse;

const anyVariables = () => true;

const role = (id: string, name: string): FullUserRoleFragment => ({
  __typename: 'UserRole',
  id,
  name,
  description: null,
  systemRole: false,
  permissions: [],
});

const withPermissions = (
  base: FullUserRoleFragment,
  permissions: readonly Permission[]
): FullUserRoleFragment => ({
  ...base,
  permissions: permissions.map(permission => ({
    __typename: 'Permission' as const,
    ...permission,
  })),
});

const editorRole = role('role-editor', 'Editor');
const adminRole = withPermissions(role('role-admin', 'Admin'), [
  CanUpdateSettings,
]);

const sessionOf = (permissions: readonly Permission[]): AuthContextState => ({
  session: {
    email: 'admin@example.com',
    sessionToken: 'session-token',
    sessionRoles: [withPermissions(role('session', 'session'), permissions)],
  },
});

const signedIn =
  (state: AuthContextState) =>
  ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider value={state}>
      <FeaturesProvider>{children}</FeaturesProvider>
    </AuthContext.Provider>
  );

const Admin = signedIn(sessionOf(AllPermissions));
const Staff = signedIn(sessionOf([CanCreateUser, CanGetUsers]));

const featuresMock = (features: string[]): Mock => ({
  request: { query: FeaturesDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { __typename: 'Query', features } },
});

const stored: FullUserFragment = {
  ...userFixture('user-1', 'Max', 'Muster', 'max@example.com'),
  birthday: '1990-05-01T00:00:00.000Z',
  emailVerifiedAt: '2024-01-01T00:00:00.000Z',
  address: {
    __typename: 'UserAddress',
    company: null,
    streetAddress: 'Hauptstrasse',
    streetAddressNumber: '1',
    streetAddress2: null,
    streetAddress2Number: null,
    zipCode: '8000',
    city: 'Zürich',
    country: 'Schweiz',
  },
  properties: [
    { __typename: 'Property', key: 'source', value: 'import', public: false },
  ],
  roles: [editorRole],
};

const updated = vi.fn<(variables: UpdateUserMutationVariables) => void>();
const created = vi.fn<(variables: CreateUserMutationVariables) => void>();

const userMock = (user: FullUserFragment): Mock => ({
  request: { query: UserDocument, variables: anyVariables },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { __typename: 'Query', user } },
});

const invoicesRequested = vi.fn<(variables: unknown) => void>();

const panelMocks: Mock[] = [
  {
    request: { query: InvoicesDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: variables => {
      invoicesRequested(variables);

      return {
        data: {
          __typename: 'Query',
          invoices: {
            __typename: 'InvoiceConnection',
            nodes: [],
            pageInfo: {
              __typename: 'PageInfo',
              startCursor: null,
              endCursor: null,
              hasNextPage: false,
              hasPreviousPage: false,
            },
            totalCount: 0,
          },
        },
      };
    },
  },
  {
    request: { query: UserRoleListDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        __typename: 'Query',
        userRoles: {
          __typename: 'PaginatedUserRoles',
          nodes: [editorRole, adminRole],
          pageInfo: {
            __typename: 'PageInfo',
            startCursor: null,
            endCursor: null,
            hasNextPage: false,
            hasPreviousPage: false,
          },
          totalCount: 2,
        },
      },
    },
  },
  {
    request: { query: UserSubscriptionListDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        __typename: 'Query',
        subscriptions: { __typename: 'PaginatedSubscriptions', nodes: [] },
      },
    },
  },
  {
    request: { query: MailTemplateDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { __typename: 'Query', mailTemplates: [] } },
  },
  {
    request: { query: MailLogsDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        __typename: 'Query',
        mailLogs: {
          __typename: 'PaginatedMailLogs',
          nodes: [],
          pageInfo: {
            __typename: 'PageInfo',
            startCursor: null,
            endCursor: null,
            hasNextPage: false,
            hasPreviousPage: false,
          },
          totalCount: 0,
        },
      },
    },
  },
  {
    request: { query: AccountCreationMailDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: {
      data: {
        __typename: 'Query',
        accountCreationMail: {
          __typename: 'ActionMail',
          event: UserEvent.AccountCreation,
          recipientEmail: null,
          mailTemplateId: 'template-1',
          mailTemplateName: 'Willkommen',
          noMailReason: null,
        },
      },
    },
  },
  {
    request: { query: UpdateUserDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: UpdateUserMutationVariables) => {
      updated(JSON.parse(JSON.stringify(variables)));

      return {
        data: { __typename: 'Mutation', updateUser: stored },
      };
    },
  },
  {
    request: { query: CreateUserDocument, variables: anyVariables },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: CreateUserMutationVariables) => {
      created(JSON.parse(JSON.stringify(variables)));

      return {
        data: {
          __typename: 'Mutation',
          createUser: { ...stored, id: 'user-new' },
        },
      };
    },
  },
];

const routes = {
  '/users/create': <UserCreateView />,
  '/users/edit/:id': <UserEditView />,
};

const renderEdit = (user: FullUserFragment = stored, features: string[] = []) =>
  renderFormRoutes(routes, {
    route: `/users/edit/${user.id}`,
    wrapper: Admin,
    mocks: [userMock(user), featuresMock(features), ...panelMocks],
  });

const renderCreate = (wrapper = Admin) =>
  renderFormRoutes(routes, {
    route: '/users/create',
    wrapper,
    mocks: [featuresMock([]), ...panelMocks],
  });

const field = (label: RegExp) => getFieldByLabel(label);
const save = () => screen.getByTestId('saveButton');
const saveAndClose = () => screen.getByTestId('saveAndCloseButton');
const name = () => field(/^userCreateOrEditView\.name/);
const email = () => field(/^userCreateOrEditView\.email/);
const password = () => field(/^userCreateOrEditView\.password/);
const country = () => field(/^userCreateOrEditView\.country/);
const roles = () => field(/^userCreateOrEditView\.userRoles/);

const emptyAddress = {
  company: '',
  streetAddress: '',
  streetAddressNumber: '',
  streetAddress2: '',
  streetAddress2Number: '',
  zipCode: '',
  city: '',
  country: '',
};

const storedVariables = {
  id: 'user-1',
  name: 'Muster',
  firstName: 'Max',
  note: '',
  flair: '',
  birthday: '1990-05-01T00:00:00.000Z',
  email: 'max@example.com',
  emailVerifiedAt: '2024-01-01T00:00:00.000Z',
  active: true,
  userImageID: null,
  roleIDs: ['role-editor'],
  properties: [{ key: 'source', public: false, value: 'import' }],
  address: {
    ...emptyAddress,
    streetAddress: 'Hauptstrasse',
    streetAddressNumber: '1',
    zipCode: '8000',
    city: 'Zürich',
    country: 'Schweiz',
  },
};

const fillCreate = async (user: ReturnType<typeof renderCreate>['user']) => {
  await user.type(name(), 'Muster');
  await user.type(email(), 'max@example.com');
  await user.type(password(), 'a-long-password');
};

beforeEach(() => {
  updated.mockClear();
  created.mockClear();
});

describe('user form', () => {
  it('loads the user and saves the exact update variables', async () => {
    const { user } = renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    await user.clear(name());
    await user.type(name(), 'Muster-Neu');
    await user.click(save());

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0]).toStrictEqual({
      ...storedVariables,
      name: 'Muster-Neu',
    });
    expect(await screen.findByText('toast.updatedSuccess')).toBeInTheDocument();
  });

  it('shows the full name in the edit title', async () => {
    renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    expect(
      screen.getByRole('heading', { name: 'userCreateOrEditView.editTitle' })
    ).toBeInTheDocument();
  });

  it('goes back to the list after save and close', async () => {
    const { user, currentPath } = renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    await user.click(saveAndClose());

    await waitFor(() => expect(currentPath()).toBe('/users'));
    expect(updated).toHaveBeenCalledTimes(1);
  });

  it('saves a user without an address', async () => {
    const { user } = renderEdit({ ...stored, address: null });

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    await user.click(save());

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0].address).toStrictEqual(emptyAddress);
  });

  it('adds a role by id and keeps the assigned ones', async () => {
    const { user } = renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    expect(
      within(roles().closest('.MuiAutocomplete-root') as HTMLElement).getByText(
        'Editor'
      )
    ).toBeInTheDocument();

    await user.click(roles());
    await user.click(await screen.findByRole('option', { name: 'Admin' }));
    await user.click(save());

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0].roleIDs).toStrictEqual([
      'role-editor',
      'role-admin',
    ]);
  });

  it('greys out the roles that grant permissions one does not hold', async () => {
    const { user } = renderCreate(Staff);

    await user.click(roles());

    expect(
      await screen.findByRole('option', { name: 'Admin' })
    ).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('option', { name: 'Editor' })).not.toHaveAttribute(
      'aria-disabled',
      'true'
    );
  });

  it('adds a public property row', async () => {
    const { user } = renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    await user.click(
      screen.getByRole('button', { name: 'userCreateOrEditView.addProperty' })
    );

    const keys = screen.getAllByLabelText<HTMLInputElement>(
      /^articleEditor\.panels\.key/,
      { selector: 'input' }
    );
    const values = screen.getAllByLabelText<HTMLInputElement>(
      /^articleEditor\.panels\.value/,
      { selector: 'input' }
    );

    await user.type(keys[1], 'newsletter');
    await user.type(values[1], 'yes');
    await user.click(save());

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0].properties).toStrictEqual([
      { key: 'source', public: false, value: 'import' },
      { key: 'newsletter', public: true, value: 'yes' },
    ]);
  });

  it('puts the record panels in their own sections on edit', async () => {
    renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    expect(
      screen.getByRole('region', {
        name: 'userCreateOrEditView.subscriptionsHeader',
      })
    ).toBeInTheDocument();
    expect(
      // The template chooser: a field that opens the template table.
      formSectionOf('userMail.title').getByRole('button', {
        name: 'mailSend.templateFor.mail: userMail.selectTemplate',
      })
    ).toBeInTheDocument();

    const access = formSectionOf('userCreateOrEditView.passwordHeader');

    expect(
      access.getByRole('checkbox', { name: /^userCreateOrEditView\.active/ })
    ).toBeChecked();
    expect(
      await access.findByRole('button', {
        name: 'userCreateOrEditView.resetPassword',
      })
    ).toBeInTheDocument();
    expect(
      access.getByRole('heading', { name: 'userCreateOrEditView.totpHeader' })
    ).toBeInTheDocument();
    expect(
      access.queryByLabelText(/^userCreateOrEditView\.password/)
    ).not.toBeInTheDocument();
  });

  it('lists every invoice of the user, gift code purchases included', async () => {
    renderEdit();

    const invoices = await screen.findByRole('region', {
      name: 'invoice.panel.invoiceHistory',
    });

    expect(invoices.closest('[data-placement="below"]')).not.toBeNull();
    expect(
      await within(invoices).findByText('invoice.panel.noInvoices')
    ).toBeInTheDocument();
    expect(invoices.querySelector('#invoices')).not.toBeNull();
    expect(invoicesRequested).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { userID: 'user-1' } })
    );
  });

  it('gives the subscriptions and the mails the whole page below the columns', async () => {
    renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));

    const userData = screen.getByRole('region', {
      name: 'userCreateOrEditView.userDataTitle',
    });
    const subscriptions = screen.getByRole('region', {
      name: 'userCreateOrEditView.subscriptionsHeader',
    });
    const mails = screen.getByRole('region', { name: 'userMail.title' });
    const below = subscriptions.closest('[data-placement="below"]');

    expect(below).not.toBeNull();
    expect(mails.closest('[data-placement="below"]')).toBe(below);
    expect(userData.closest('[data-placement="below"]')).toBeNull();
  });

  it('shows an account managed by the We.Publish login read-only, without access and roles', async () => {
    renderEdit({ ...stored, managedByWepublishLogin: true });

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    expect(
      screen.getByText('userCreateOrEditView.managedByWepublishLogin')
    ).toBeInTheDocument();
    expect(name()).toBeDisabled();
    expect(
      screen.queryByRole('region', {
        name: 'userCreateOrEditView.passwordHeader',
      })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'userCreateOrEditView.userRoles' })
    ).not.toBeInTheDocument();
  });

  it('says nothing about the We.Publish login for other accounts', async () => {
    renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    expect(
      screen.queryByText('userCreateOrEditView.managedByWepublishLogin')
    ).not.toBeInTheDocument();
    expect(name()).toBeEnabled();
  });

  it('explains the email status under the email address', async () => {
    renderEdit({
      ...stored,
      emailQuality: {
        __typename: 'UserEmailQualityModel',
        level: EmailQualityLevel.Unresponsive,
        reason: 'no opens',
        since: '2026-01-01T00:00:00.000Z',
      },
    });

    await waitFor(() => expect(email()).toHaveValue('max@example.com'));
    expect(email()).toHaveAccessibleDescription(
      'userCreateOrEditView.emailQuality'
    );
  });

  it('names the mail section after everything it shows once letters exist', async () => {
    renderEdit(stored, ['paper-letters']);

    expect(
      await screen.findByRole('region', { name: 'userMail.titleWithLetters' })
    ).toBeInTheDocument();
  });

  it('asks before leaving a dirty edit page through the back link', async () => {
    const { user } = renderEdit();

    await waitFor(() => expect(name()).toHaveValue('Muster'));
    await user.type(name(), 'x');
    await user.click(screen.getByRole('link', { name: 'back' }));

    expect(
      screen.getByRole('dialog', { name: 'form.view.discardChanges.title' })
    ).toBeInTheDocument();
  });

  it('starts an active user with a required password and no record panels', () => {
    renderCreate();

    expect(
      screen.getByRole('heading', {
        name: 'userCreateOrEditView.createNewUser',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: /^userCreateOrEditView\.active/ })
    ).toBeChecked();
    expect(password()).toHaveAttribute('type', 'password');
    expect(
      screen.queryByRole('region', {
        name: 'userCreateOrEditView.subscriptionsHeader',
      })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'userMail.title' })
    ).not.toBeInTheDocument();
  });

  it('shows required and length errors on create', async () => {
    const { user } = renderCreate();

    await user.type(password(), 'short');
    await user.click(save());

    expect(
      await screen.findByText('errorMessages.passwordTooShortErrorMessage')
    ).toBeInTheDocument();
    expect(name()).toHaveAccessibleDescription('form.errors.required');
    expect(email()).toHaveAccessibleDescription('form.errors.required');
    expect(created).not.toHaveBeenCalled();
  });

  it('creates a user without a country after the mail question', async () => {
    const { user, currentPath } = renderCreate();

    await fillCreate(user);
    await user.click(save());
    await user.click(
      await screen.findByRole('button', { name: 'actionMail.skip' })
    );

    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    expect(created.mock.calls[0][0]).toStrictEqual({
      name: 'Muster',
      firstName: '',
      note: '',
      flair: '',
      email: 'max@example.com',
      emailVerifiedAt: null,
      active: true,
      properties: [],
      roleIDs: [],
      address: emptyAddress,
      userImageID: null,
      password: 'a-long-password',
      skipMail: true,
    });
    await waitFor(() => expect(currentPath()).toBe('/users/edit/user-new'));
  });

  it('picks the country from a searchable list', async () => {
    const { user } = renderCreate();

    await fillCreate(user);
    await user.type(country(), 'Schwei');
    await user.click(await screen.findByRole('option', { name: 'Schweiz' }));
    await user.click(save());
    await user.click(
      await screen.findByRole('button', { name: 'actionMail.skip' })
    );

    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    expect(created.mock.calls[0][0].address).toStrictEqual({
      ...emptyAddress,
      country: 'Schweiz',
    });
  });

  it('creates nothing and stays when the mail question is cancelled', async () => {
    const { user, currentPath } = renderCreate();

    await fillCreate(user);
    await user.click(save());
    await screen.findByRole('button', { name: 'actionMail.skip' });
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByText('actionMail.title')).not.toBeInTheDocument()
    );
    expect(created).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/users/create');
    expect(screen.queryByText('form.errors.server')).not.toBeInTheDocument();
    expect(name()).toHaveValue('Muster');
  });
});
