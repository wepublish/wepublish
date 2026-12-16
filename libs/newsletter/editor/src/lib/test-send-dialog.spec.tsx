import type { MockedResponse } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import { SendNewsletterTestDocument } from '@wepublish/editor/api';
import type { AuthContextState } from '@wepublish/ui/editor';
import { AuthContext } from '@wepublish/ui/editor';
import { TestSendDialog } from './test-send-dialog';

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<object>()),
  UserSearch: ({
    label,
    onUpdateUser,
  }: {
    label: string;
    onUpdateUser: (user: { id: string; name: string } | null) => void;
  }) => (
    <button
      type="button"
      onClick={() => onUpdateUser({ id: 'user-1', name: 'Muster' })}
    >
      {label}
    </button>
  ),
}));

const sendTest = (variables: object, result: object) => {
  const answer = vi.fn(() => result);

  return {
    answer,
    mock: {
      request: { query: SendNewsletterTestDocument, variables },
      result: answer,
    } as MockedResponse,
  };
};

const sessionWith = (permissions: string[]): AuthContextState =>
  ({
    session: {
      sessionRoles: [
        { id: 'role', permissions: permissions.map(id => ({ id })) },
      ],
    },
  }) as unknown as AuthContextState;

const renderDialog = (mocks: MockedResponse[], auth: AuthContextState = {}) =>
  render(
    <ThemeProvider theme={createTheme()}>
      <AuthContext.Provider value={auth}>
        <MockedProvider mocks={mocks}>
          <TestSendDialog
            open
            onClose={vi.fn()}
            campaignId="campaign-1"
            title="Ausgabe 14. Dezember"
          />
        </MockedProvider>
      </AuthContext.Provider>
    </ThemeProvider>
  );

const addresses = () => screen.getByLabelText(/^newsletter\.test\.to/);
const sendButton = () =>
  screen.getByRole('button', {
    name: 'newsletter.test.send',
  }) as HTMLButtonElement;

describe('TestSendDialog', () => {
  it('says what a test mail is not', () => {
    renderDialog([]);

    expect(screen.getByText('newsletter.test.noTracking')).toBeTruthy();
    expect(screen.getByText('newsletter.test.noUnsubscribe')).toBeTruthy();
    expect(screen.getByText('newsletter.test.webVersion')).toBeTruthy();
  });

  it('sends to every address once and names where it went', async () => {
    const { answer, mock } = sendTest(
      {
        campaignId: 'campaign-1',
        emails: ['a@example.ch', 'b@example.ch'],
        asUserId: null,
      },
      { data: { sendNewsletterTest: ['a@example.ch', 'b@example.ch'] } }
    );

    renderDialog([mock]);

    expect(sendButton().disabled).toBe(true);

    fireEvent.change(addresses(), {
      target: { value: 'a@example.ch, b@example.ch\nA@example.ch' },
    });
    fireEvent.click(sendButton());

    expect(await screen.findByText('a@example.ch, b@example.ch')).toBeTruthy();
    expect(answer).toHaveBeenCalled();
  });

  it('sends as one reader', async () => {
    const { mock } = sendTest(
      {
        campaignId: 'campaign-1',
        emails: ['a@example.ch'],
        asUserId: 'user-1',
      },
      { data: { sendNewsletterTest: ['a@example.ch'] } }
    );

    renderDialog([mock]);

    fireEvent.change(addresses(), { target: { value: 'a@example.ch' } });
    fireEvent.click(screen.getByText('newsletter.test.asUser'));
    fireEvent.click(sendButton());

    expect(await screen.findByText('a@example.ch')).toBeTruthy();
  });

  it('offers no reader without the permission to see people', () => {
    renderDialog([], sessionWith(['CAN_SEND_NEWSLETTER_CAMPAIGN']));

    expect(screen.queryByText('newsletter.test.asUser')).toBeNull();
  });

  it('takes at most ten addresses', () => {
    renderDialog([]);

    fireEvent.change(addresses(), {
      target: {
        value: Array.from({ length: 11 }, (_, i) => `p${i}@example.ch`).join(
          ' '
        ),
      },
    });

    expect(screen.getByText('newsletter.test.tooMany')).toBeTruthy();
    expect(sendButton().disabled).toBe(true);
  });

  it('says why the API refused', async () => {
    const { mock } = sendTest(
      { campaignId: 'campaign-1', emails: ['a@example.ch'], asUserId: null },
      { errors: [{ message: 'Der Versand über SMTP ist nicht eingerichtet.' }] }
    );

    renderDialog([mock]);

    fireEvent.change(addresses(), { target: { value: 'a@example.ch' } });
    fireEvent.click(sendButton());

    expect(
      await screen.findByText('Der Versand über SMTP ist nicht eingerichtet.')
    ).toBeTruthy();
  });
});
