import { useMutation, useQuery } from '@apollo/client/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  LoginCodeSecondFactor,
  ReissueUserLoginCodeDocument,
  SettingName,
  SettingsListDocument,
  UserLoginCodeDocument,
} from '@wepublish/editor/api';
import { useAuthorisation } from '@wepublish/ui/editor';
import type { Mock } from 'vitest';

import { UserLoginCode } from './userLoginCode';

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@wepublish/ui/editor', () => ({
  useAuthorisation: vi.fn(),
}));

const reissue = vi.fn();
const revoke = vi.fn();
const refetch = vi.fn();

const heldCode = {
  usesRemaining: 5,
  maxUses: 5,
  expiresAt: '2027-02-01T00:00:00.000Z',
  lastUsedAt: null,
  secondFactor: LoginCodeSecondFactor.None,
  secondFactorAvailable: false,
};

const withRoles = (...permissionIDs: string[][]) => ({
  id: 'user-1',
  roles: permissionIDs.map(ids => ({
    permissions: ids.map(id => ({ id })),
  })),
});

const reader = withRoles(['CAN_GET_ARTICLE']);
const staff = withRoles(['CAN_GET_ARTICLE'], ['CAN_LOGIN_EDITOR']);

const given = ({
  enabled = true,
  code = null,
}: {
  enabled?: boolean;
  code?: typeof heldCode | null;
}) =>
  (useQuery as unknown as Mock).mockImplementation((document: unknown) => {
    if (document === SettingsListDocument) {
      return {
        data: {
          settings: [{ name: SettingName.LoginCodeEnabled, value: enabled }],
        },
      };
    }

    if (document === UserLoginCodeDocument) {
      return { data: { userLoginCode: code }, refetch };
    }

    return {};
  });

const renderPanel = (user: ReturnType<typeof withRoles>) =>
  render(<UserLoginCode user={user as never} />);

const button = (name: string) =>
  screen.queryByRole('button', {
    name: `userCreateOrEditView.loginCode.${name}`,
  });

beforeEach(() => {
  vi.clearAllMocks();
  (useAuthorisation as Mock).mockReturnValue(true);
  (useMutation as unknown as Mock).mockImplementation((document: unknown) => [
    document === ReissueUserLoginCodeDocument ? reissue : revoke,
    { loading: false },
  ]);
  given({});
});

describe('UserLoginCode', () => {
  it('lets an editor issue a reader a new code', () => {
    renderPanel(reader);

    expect(button('reissue')).toBeInTheDocument();
    expect(
      screen.queryByText('userCreateOrEditView.loginCode.notForStaff')
    ).toBeNull();
  });

  it('offers staff no code, since the API refuses to issue one', () => {
    renderPanel(staff);

    expect(
      screen.getByText('userCreateOrEditView.loginCode.notForStaff')
    ).toBeInTheDocument();
    expect(button('reissue')).toBeNull();
  });

  it('warns that a code staff still hold will not log them in, and lets it be revoked', () => {
    given({ code: heldCode });
    renderPanel(staff);

    expect(
      screen.getByText('userCreateOrEditView.loginCode.staffConflict')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('userCreateOrEditView.loginCode.notForStaff')
    ).toBeNull();
    expect(button('revoke')).toBeEnabled();
    expect(button('reissue')).toBeNull();
  });

  it('shows nothing while the medium has login codes switched off', () => {
    given({ enabled: false });
    const { container } = renderPanel(reader);

    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing to someone who may not manage login codes', () => {
    (useAuthorisation as Mock).mockReturnValue(false);
    const { container } = renderPanel(reader);

    expect(container).toBeEmptyDOMElement();
    expect(useAuthorisation).toHaveBeenCalledWith(
      'CAN_MANAGE_USER_LOGIN_CODES'
    );
  });

  it('shows a reissued code once, with its link', async () => {
    reissue.mockResolvedValue({
      data: {
        reissueUserLoginCode: {
          code: 'ABCD-1234',
          purl: 'https://medium.ch/code/ABCD-1234',
        },
      },
    });
    renderPanel(reader);

    fireEvent.click(button('reissue') as HTMLElement);

    expect(await screen.findByText('ABCD-1234')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'https://medium.ch/code/ABCD-1234' })
    ).toBeInTheDocument();
    expect(reissue).toHaveBeenCalledWith({ variables: { userId: 'user-1' } });
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });

  it('revokes the code a person holds', async () => {
    given({ code: heldCode });
    revoke.mockResolvedValue({});
    renderPanel(reader);

    fireEvent.click(button('revoke') as HTMLElement);

    await waitFor(() =>
      expect(revoke).toHaveBeenCalledWith({ variables: { userId: 'user-1' } })
    );
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });
});
