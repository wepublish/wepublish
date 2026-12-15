import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { MailChannel, SubscriptionEvent } from '@wepublish/editor/api';

import { SubscriptionClientContext } from './graphql-client-context';
import { MailTemplateSelect } from './mail-template-select';
import { PaymentMethodsContext } from './renewal-failed-coverage';

const flowEnabled = vi.fn(() => true);

vi.mock('../delivery-mode/use-paper-letter-flow', () => ({
  usePaperLetterFlow: () => flowEnabled(),
}));

vi.mock('../mail-template/use-letter-channel', () => ({
  useLetterChannel: () => ({ paperLetters: true, letterAvailable: true }),
}));

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/ui/editor')>()),
  useAuthorisation: () => true,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// The chooser itself is tested on its own; here it only hands back a choice.
vi.mock('../mail-template/select-mail-template-panel', () => ({
  SelectMailTemplatePanel: (props: {
    purpose?: string;
    onSelect(id: string | null): void;
    onClose(): void;
  }) => (
    <div>
      <p>{`purpose:${props.purpose}`}</p>
      <button onClick={() => props.onSelect('mt-2')}>pick mt-2</button>
      <button onClick={() => props.onSelect(null)}>pick none</button>
    </div>
  ),
}));

const client = {
  createSubscriptionInterval: vi.fn(),
  updateSubscriptionInterval: vi.fn(),
  deleteSubscriptionInterval: vi.fn(),
};

const interval = (
  sendAsLetter: boolean,
  templateId = 'mt-1',
  event: SubscriptionEvent = SubscriptionEvent.InvoiceCreation
) =>
  ({
    object: {
      id: 'interval-1',
      daysAwayFromEnding: -14,
      event,
      sendAsLetter,
      mailTemplate: { id: templateId, name: 'Invoice' },
    },
  }) as any;

const templates = [
  {
    id: 'mt-1',
    name: 'Invoice',
    context: null,
    channels: [MailChannel.Mail, MailChannel.Letter],
  },
  {
    id: 'mt-2',
    name: 'Reminder',
    context: null,
    channels: [MailChannel.Mail],
  },
  {
    id: 'mt-3',
    name: 'Cover letter',
    context: null,
    channels: [MailChannel.Letter],
  },
] as any;

const channelBox = (channel: MailChannel) =>
  within(
    screen.getByRole('group', { name: 'mailTemplateSelect.channels' })
  ).getByRole('checkbox', { name: `deliveryMode.channel.${channel}` });

const paymentMethod = (name: string, offSessionPayments: boolean) => ({
  id: name,
  name,
  active: true,
  paymentProvider: { id: name, offSessionPayments },
});
const card = paymentMethod('Card', true);
const invoice = paymentMethod('Invoice', false);

const renderSelect = (
  subscriptionInterval?: any,
  event: SubscriptionEvent = SubscriptionEvent.InvoiceCreation,
  label = 'Invoice creation',
  flowPaymentMethods: unknown[] = [],
  allPaymentMethods: unknown[] = [card]
) =>
  render(
    // The tooltip reads the theme, as it does in the app.
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <SubscriptionClientContext.Provider value={client as any}>
        <PaymentMethodsContext.Provider value={allPaymentMethods as any}>
          <MailTemplateSelect
            mailTemplates={templates}
            subscriptionInterval={subscriptionInterval}
            subscriptionFlow={
              { id: 'flow-1', paymentMethods: flowPaymentMethods } as any
            }
            event={event}
            label={label}
          />
        </PaymentMethodsContext.Provider>
      </SubscriptionClientContext.Provider>
    </ThemeProvider>
  );

describe('MailTemplateSelect channels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flowEnabled.mockReturnValue(true);
  });

  afterEach(cleanup);

  it('shows the email as always on: it is what everyone else gets', () => {
    renderSelect(interval(false));

    expect(channelBox(MailChannel.Mail)).toBeChecked();
    expect(channelBox(MailChannel.Mail)).toBeDisabled();
  });

  it('switches an interval to letters without touching its other fields', () => {
    renderSelect(interval(false));

    expect(channelBox(MailChannel.Letter)).not.toBeChecked();

    fireEvent.click(channelBox(MailChannel.Letter));

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1', sendAsLetter: true },
    });
  });

  it('switches letters off again', () => {
    renderSelect(interval(true));

    expect(channelBox(MailChannel.Letter)).toBeChecked();

    fireEvent.click(channelBox(MailChannel.Letter));

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1', sendAsLetter: false },
    });
  });

  it('explains the channels in a tooltip, not a title attribute', () => {
    renderSelect(interval(false));

    expect(
      screen.getByLabelText('mailTemplateSelect.sendAsLetterHint')
    ).toBeTruthy();
    expect(
      channelBox(MailChannel.Letter).closest('label')?.getAttribute('title')
    ).toBeNull();
  });

  it('offers no letter for a template without a letter version, and says why', () => {
    // Still switched on from before the template was changed.
    renderSelect(interval(true, 'mt-2'));

    expect(channelBox(MailChannel.Letter)).toBeDisabled();
    expect(channelBox(MailChannel.Letter)).not.toBeChecked();
    expect(
      screen.getByLabelText('mailTemplateSelect.noLetterVersion')
    ).toBeTruthy();
    expect(
      screen.queryByLabelText('mailTemplateSelect.sendAsLetterHint')
    ).toBeNull();
  });

  it('shows the template of the event and opens the chooser narrowed to its purpose', () => {
    renderSelect(interval(false));

    fireEvent.click(
      screen.getByRole('button', { name: 'Invoice creation: Invoice' })
    );

    expect(screen.getByText('purpose:invoiceCreation')).toBeTruthy();
  });

  it('gives the event the template that was chosen', () => {
    renderSelect(interval(false));

    fireEvent.click(screen.getByRole('button', { name: /Invoice creation/ }));
    fireEvent.click(screen.getByRole('button', { name: 'pick mt-2' }));

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: {
        id: 'interval-1',
        daysAwayFromEnding: -14,
        mailTemplateId: 'mt-2',
      },
    });
  });

  it('creates the interval for an event that sent nothing so far', () => {
    renderSelect(undefined);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Invoice creation: mailTemplateSelect.noMailSentSelectNow',
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'pick mt-2' }));

    expect(client.createSubscriptionInterval).toHaveBeenCalledWith({
      variables: expect.objectContaining({
        mailTemplateId: 'mt-2',
        subscriptionFlowId: 'flow-1',
        event: SubscriptionEvent.InvoiceCreation,
      }),
    });
  });

  // Every flow needs «create invoice» and «deactivate unpaid»; the API
  // refuses to delete them. «No mail» there takes the template off and keeps
  // the event; on any other event the event goes.
  it.each([
    SubscriptionEvent.InvoiceCreation,
    SubscriptionEvent.DeactivationUnpaid,
  ])('keeps the required event %s and only takes its template off', event => {
    renderSelect(interval(true, 'mt-1', event), event);

    fireEvent.click(screen.getByRole('button', { name: /Invoice creation/ }));
    fireEvent.click(screen.getByRole('button', { name: 'pick none' }));

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1', mailTemplateId: null },
    });
    expect(client.deleteSubscriptionInterval).not.toHaveBeenCalled();
  });

  it('removes any other event when it is to send nothing', () => {
    renderSelect(
      interval(false, 'mt-1', SubscriptionEvent.RenewalSuccess),
      SubscriptionEvent.RenewalSuccess,
      'Renewal success'
    );

    fireEvent.click(screen.getByRole('button', { name: /Renewal success/ }));
    fireEvent.click(screen.getByRole('button', { name: 'pick none' }));

    expect(client.deleteSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1' },
    });
    expect(client.updateSubscriptionInterval).not.toHaveBeenCalled();
  });

  it('has no channels to choose before a template is chosen', () => {
    renderSelect(undefined);

    expect(
      screen.queryByRole('group', { name: 'mailTemplateSelect.channels' })
    ).toBeNull();
  });

  it('has no channels to show for an event that sends nothing', () => {
    renderSelect({
      object: { ...interval(true).object, mailTemplate: null },
    });

    expect(
      screen.queryByRole('group', { name: 'mailTemplateSelect.channels' })
    ).toBeNull();
  });

  it('stays hidden without the paper-letter flow', () => {
    flowEnabled.mockReturnValue(false);

    renderSelect(interval(true));

    expect(
      screen.queryByRole('group', { name: 'mailTemplateSelect.channels' })
    ).toBeNull();
  });
});

describe('MailTemplateSelect for a failed renewal', () => {
  const failed = (
    repeat: { mailRepeatDays: number | null; letterRepeatDays: number | null },
    sendAsLetter = true
  ) => {
    const base = interval(
      sendAsLetter,
      'mt-1',
      SubscriptionEvent.RenewalFailed
    );

    return { object: { ...base.object, daysAwayFromEnding: null, ...repeat } };
  };
  const renderFailed = (
    subscriptionInterval?: any,
    flowPaymentMethods?: unknown[],
    allPaymentMethods?: unknown[]
  ) =>
    renderSelect(
      subscriptionInterval,
      SubscriptionEvent.RenewalFailed,
      'Renewal failed',
      flowPaymentMethods,
      allPaymentMethods
    );
  const repeatOf = (channel: MailChannel) =>
    within(
      within(
        screen.getByRole('group', { name: 'mailTemplateSelect.repeat.group' })
      ).getByRole('group', { name: `deliveryMode.channel.${channel}` })
    );
  const modeOf = (channel: MailChannel) =>
    repeatOf(channel).getByRole('combobox') as HTMLSelectElement;
  const daysOf = (channel: MailChannel) =>
    repeatOf(channel).queryByRole('spinbutton') as HTMLInputElement | null;

  beforeEach(() => {
    vi.clearAllMocks();
    flowEnabled.mockReturnValue(true);
  });

  afterEach(cleanup);

  it('shows how often each channel repeats the message', () => {
    renderFailed(failed({ mailRepeatDays: 7, letterRepeatDays: null }));

    expect(modeOf(MailChannel.Mail).value).toBe('repeat');
    expect(daysOf(MailChannel.Mail)?.value).toBe('7');
    expect(modeOf(MailChannel.Letter).value).toBe('once');
    expect(daysOf(MailChannel.Letter)).toBeNull();
  });

  it('sets a channel to once only without touching anything else', () => {
    renderFailed(failed({ mailRepeatDays: 1, letterRepeatDays: null }));

    fireEvent.change(modeOf(MailChannel.Mail), { target: { value: 'once' } });

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1', mailRepeatDays: null },
    });
  });

  it('starts a channel that is switched to repeating at every 7 days', () => {
    renderFailed(failed({ mailRepeatDays: 1, letterRepeatDays: null }));

    fireEvent.change(modeOf(MailChannel.Letter), {
      target: { value: 'repeat' },
    });

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1', letterRepeatDays: 7 },
    });
  });

  it('stores the days once they are typed, not at every key', () => {
    renderFailed(failed({ mailRepeatDays: 1, letterRepeatDays: null }));
    const days = daysOf(MailChannel.Mail)!;

    fireEvent.change(days, { target: { value: '14' } });

    expect(client.updateSubscriptionInterval).not.toHaveBeenCalled();

    fireEvent.blur(days);

    expect(client.updateSubscriptionInterval).toHaveBeenCalledWith({
      variables: { id: 'interval-1', mailRepeatDays: 14 },
    });
  });

  it.each(['', '0', '-2', '400', '2.5'])(
    'goes back to the stored days instead of saving «%s»',
    typed => {
      renderFailed(failed({ mailRepeatDays: 3, letterRepeatDays: null }));
      const days = daysOf(MailChannel.Mail)!;

      fireEvent.change(days, { target: { value: typed } });
      fireEvent.blur(days);

      expect(client.updateSubscriptionInterval).not.toHaveBeenCalled();
      expect(days.value).toBe('3');
    }
  );

  it('saves nothing when the days did not change', () => {
    renderFailed(failed({ mailRepeatDays: 3, letterRepeatDays: null }));

    fireEvent.blur(daysOf(MailChannel.Mail)!);

    expect(client.updateSubscriptionInterval).not.toHaveBeenCalled();
  });

  it('has no repetition for a letter that is not sent', () => {
    renderFailed(failed({ mailRepeatDays: 1, letterRepeatDays: 14 }, false));

    expect(modeOf(MailChannel.Mail)).toBeInTheDocument();
    expect(
      within(
        screen.getByRole('group', { name: 'mailTemplateSelect.repeat.group' })
      ).queryByRole('group', { name: 'deliveryMode.channel.letter' })
    ).toBeNull();
  });

  it('has no repetition for the letter without the paper-letter flow', () => {
    flowEnabled.mockReturnValue(false);
    renderFailed(failed({ mailRepeatDays: 1, letterRepeatDays: 14 }));

    expect(modeOf(MailChannel.Mail)).toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'deliveryMode.channel.letter' })
    ).toBeNull();
  });

  it('has nothing to repeat before a template is chosen', () => {
    renderFailed();

    expect(
      screen.queryByRole('group', { name: 'mailTemplateSelect.repeat.group' })
    ).toBeNull();
  });

  it('has no repetition for any other event', () => {
    renderSelect(interval(true));

    expect(
      screen.queryByRole('group', { name: 'mailTemplateSelect.repeat.group' })
    ).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  describe('telling whom the message can reach at all', () => {
    const stored = failed({ mailRepeatDays: 1, letterRepeatDays: null });

    it('says nothing while every payment method of the flow charges automatically', () => {
      renderFailed(stored, [card]);

      expect(screen.queryByRole('status')).toBeNull();
    });

    it('warns that it is never sent where no payment method charges automatically', () => {
      renderFailed(stored, [invoice]);

      expect(screen.getByRole('status')).toHaveTextContent(
        'mailTemplateSelect.autoCharge.none'
      );
    });

    it('warns so before a template is chosen too', () => {
      renderFailed(undefined, [invoice]);

      expect(screen.getByRole('status')).toHaveTextContent(
        'mailTemplateSelect.autoCharge.none'
      );
    });

    it('names who gets it and who never does in a flow with both kinds', () => {
      renderFailed(stored, [card, invoice]);

      expect(screen.getByRole('status')).toHaveTextContent(
        'mailTemplateSelect.autoCharge.some'
      );
    });

    it('goes by every payment method for a flow that names none', () => {
      renderFailed(stored, [], [card, invoice]);

      expect(screen.getByRole('status')).toHaveTextContent(
        'mailTemplateSelect.autoCharge.some'
      );
    });
  });
});
