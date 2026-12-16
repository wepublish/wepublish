import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import { MailChannel } from '@wepublish/editor/api';

import { deliveryChannel } from '../delivery-mode/channels';
import { SendMailToUserPanel } from './send-mail-to-user';

const queries = vi.fn();
const sendMail = vi.fn();
const channels = vi.fn();
const paperLetterFlow = vi.fn();

const operationName = (document: unknown) =>
  (document as { definitions?: { name?: { value?: string } }[] })
    ?.definitions?.[0]?.name?.value;

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: (document: unknown, options?: unknown) =>
    queries(operationName(document), options),
  useMutation: () => [sendMail, { loading: false }],
}));

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/ui/editor')>()),
  createCheckedPermissionComponent:
    () =>
    <T,>(component: T) =>
      component,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../delivery-mode/channels', async importOriginal => ({
  ...(await importOriginal<typeof import('../delivery-mode/channels')>()),
  useDeliveryChannels: () => channels(),
}));

vi.mock('../delivery-mode/use-paper-letter-flow', () => ({
  usePaperLetterFlow: () => paperLetterFlow(),
}));

// The chooser lists and filters the templates itself; here only what the
// panel hands it and takes back matters.
vi.mock('../mail-template/mail-template-field', () => ({
  MailTemplateField: (props: {
    value?: string | null;
    templates: { id: string; name: string }[];
    channel?: string;
    allowNone?: boolean;
    emptyLabel?: string;
    onChange(id: string | null): void;
  }) => (
    <div
      data-testid="template-field"
      data-channel={props.channel}
      data-allow-none={String(props.allowNone)}
    >
      <span data-testid="chosen">
        {props.templates.find(({ id }) => id === props.value)?.name ??
          props.emptyLabel}
      </span>
      {props.templates.map(template => (
        <button
          key={template.id}
          type="button"
          onClick={() => props.onChange(template.id)}
        >
          {`pick ${template.name}`}
        </button>
      ))}
    </div>
  ),
}));

const templates = [
  { id: 'tpl-mail', name: 'Willkommen', channels: ['mail'] },
  { id: 'tpl-letter', name: 'Begleitbrief', channels: ['letter'] },
  { id: 'tpl-both', name: 'Mahnung', channels: ['mail', 'letter'] },
];

type Preference = { channel: MailChannel; canReceiveLetters: boolean };

const withData = (preference?: Preference) =>
  queries.mockImplementation((name: string, options?: { skip?: boolean }) => {
    if (options?.skip) {
      return { data: undefined };
    }

    if (name === 'MailTemplate') {
      return { data: { mailTemplates: templates } };
    }

    if (name === 'UserDeliveryPreference') {
      return { data: { userDeliveryPreference: preference } };
    }

    return { data: undefined };
  });

const both = [MailChannel.Mail, MailChannel.Letter].map(deliveryChannel);

const renderPanel = () =>
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <SendMailToUserPanel userId="user-1" />
    </ThemeProvider>
  );

const field = () => screen.getByTestId('template-field');
const radio = (channel: MailChannel) =>
  screen.getByRole('radio', {
    name: deliveryChannel(channel).labelKey,
  }) as HTMLInputElement;
const lastQuery = (name: string) =>
  queries.mock.calls.filter(([called]) => called === name).at(-1)?.[1];

describe('SendMailToUserPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    channels.mockReturnValue(both);
    paperLetterFlow.mockReturnValue(true);
    withData({ channel: MailChannel.Mail, canReceiveLetters: true });
  });

  it('offers no channel where the medium only has email', () => {
    channels.mockReturnValue([deliveryChannel(MailChannel.Mail)]);
    paperLetterFlow.mockReturnValue(false);

    renderPanel();

    expect(screen.queryByRole('radio')).toBeNull();
    expect(field().dataset.channel).toBe(MailChannel.Mail);
    expect(lastQuery('UserDeliveryPreference')).toMatchObject({ skip: true });
  });

  it('offers every channel the medium has', () => {
    renderPanel();

    expect(radio(MailChannel.Mail).checked).toBe(true);
    expect(radio(MailChannel.Letter).checked).toBe(false);
  });

  it("starts on the person's own channel", () => {
    withData({ channel: MailChannel.Letter, canReceiveLetters: true });

    renderPanel();

    expect(radio(MailChannel.Letter).checked).toBe(true);
    expect(field().dataset.channel).toBe(MailChannel.Letter);
  });

  it('starts on email, and bars the letter, for a person no letter reaches', () => {
    withData({ channel: MailChannel.Letter, canReceiveLetters: false });

    renderPanel();

    expect(radio(MailChannel.Mail).checked).toBe(true);
    expect(radio(MailChannel.Letter).disabled).toBe(true);
  });

  it('starts on email where people have no channel of their own', () => {
    paperLetterFlow.mockReturnValue(false);

    renderPanel();

    expect(radio(MailChannel.Mail).checked).toBe(true);
    expect(radio(MailChannel.Letter).disabled).toBe(false);
  });

  it('needs a template: sending nothing is no choice here', () => {
    renderPanel();

    expect(field().dataset.allowNone).toBe('false');
    expect(screen.getByTestId('chosen').textContent).toBe(
      'userMail.selectTemplate'
    );
    expect(
      (screen.getByRole('button', { name: 'userMail.sendOn.mail' }) as any)
        .disabled
    ).toBe(true);
  });

  it('sends the chosen template on the chosen channel', () => {
    renderPanel();

    fireEvent.click(radio(MailChannel.Letter));
    fireEvent.click(screen.getByText('pick Begleitbrief'));
    fireEvent.click(
      screen.getByRole('button', { name: 'userMail.sendOn.letter' })
    );

    expect(sendMail).toHaveBeenCalledWith({
      variables: {
        templateId: 'tpl-letter',
        userId: 'user-1',
        channel: MailChannel.Letter,
      },
    });
  });

  it('checks the placeholders of the version that goes out', () => {
    renderPanel();

    fireEvent.click(radio(MailChannel.Letter));
    fireEvent.click(screen.getByText('pick Mahnung'));

    expect(lastQuery('MailTemplateMissingPlaceholders')).toMatchObject({
      skip: false,
      variables: { templateId: 'tpl-both', channel: MailChannel.Letter },
    });
  });

  it('keeps a template written for the new channel too', () => {
    renderPanel();

    fireEvent.click(screen.getByText('pick Mahnung'));
    fireEvent.click(radio(MailChannel.Letter));

    expect(screen.getByTestId('chosen').textContent).toBe('Mahnung');
  });

  it('drops a template that has no version for the new channel', () => {
    renderPanel();

    fireEvent.click(screen.getByText('pick Willkommen'));
    fireEvent.click(radio(MailChannel.Letter));

    expect(screen.getByTestId('chosen').textContent).toBe(
      'userMail.selectTemplate'
    );
  });
});
