import { createTheme, ThemeProvider } from '@mui/material';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { INITIAL_AUDIENCE_STATE } from './audience/audience-state';
import { MailSendPage } from './mail-send-page';

/**
 * Pins how the page behaves before the audience filter is pulled out into
 * components of its own: the same clicks must produce the same queries after.
 */
const queries = vi.fn();
const mutate = vi.fn(async () => ({ data: {} }));
const savedFilterProps = vi.fn();

const operationName = (document: unknown) =>
  (document as { definitions?: { name?: { value?: string } }[] })
    ?.definitions?.[0]?.name?.value;

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: (document: unknown, options?: unknown) =>
    queries(operationName(document), options),
  useMutation: (document: unknown) => [
    (options?: unknown) => mutate(operationName(document), options),
    { loading: false },
  ],
}));

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/ui/editor')>()),
  createCheckedPermissionComponent:
    () =>
    <T,>(component: T) =>
      component,
  useAuthorisation: () => true,
  // The real one is a MUI date picker pair; a button that picks a fixed range
  // is enough to see what the page makes of a chosen range.
  DateRangeFilter: ({
    label,
    onChange,
  }: {
    label: string;
    onChange: (range: { from: Date | null; to: Date | null }) => void;
  }) => (
    <button
      onClick={() =>
        onChange({
          from: new Date('2026-01-01T10:00:00.000Z'),
          to: new Date('2026-01-31T10:00:00.000Z'),
        })
      }
    >
      {label}
    </button>
  ),
}));

// The chooser lists and filters the templates itself; here only what the page
// hands it and takes back matters.
vi.mock('../mail-template/mail-template-field', () => ({
  MailTemplateField: (props: {
    value?: string | null;
    templates: { id: string; name: string }[];
    label: string;
    channel?: string;
    allowNone?: boolean;
    emptyLabel?: string;
    onChange(id: string | null): void;
  }) => (
    <div
      role="group"
      aria-label={props.label}
      data-testid="template-field"
      data-channel={props.channel}
      data-allow-none={String(props.allowNone)}
    >
      <span>
        chosen:
        {props.templates.find(({ id }) => id === props.value)?.name ??
          props.emptyLabel}
      </span>
      {props.templates.map(template => (
        <button
          key={template.id}
          onClick={() => props.onChange(template.id)}
        >
          {`pick ${template.name}`}
        </button>
      ))}
    </div>
  ),
}));

const letterChannel = { paperLetters: true, letterAvailable: true };

vi.mock('../mail-template/use-letter-channel', () => ({
  useLetterChannel: () => letterChannel,
}));

vi.mock('../delivery-mode/use-paper-letter-flow', () => ({
  usePaperLetterFlow: () => true,
}));

vi.mock('./email-quality-refresh-button', () => ({
  EmailQualityRefreshButton: () => null,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key}:${JSON.stringify(options)}` : key,
  }),
}));

const preview = {
  count: 12,
  userCount: 10,
  withoutAddressCount: 2,
  allowsSubscriptionTemplates: false,
  segments: [
    { segment: 'placeholder', userCount: 3 },
    { segment: 'active', userCount: 7 },
  ],
};

const answer = (name: string) => {
  switch (name) {
    case 'MailTemplate':
      return {
        data: {
          mailTemplates: [
            {
              id: 'tpl-1',
              name: 'Rechnung',
              context: 'custom',
              channels: ['mail', 'letter'],
              attachmentIds: [],
              // What the letter prints after its pages is its own.
              letterAttachmentIds: ['contract'],
            },
            {
              id: 'tpl-2',
              name: 'Erinnerung',
              context: 'custom',
              channels: ['mail'],
              attachmentIds: [],
            },
            {
              id: 'tpl-3',
              name: 'Begleitbrief',
              context: 'custom',
              channels: ['letter'],
              attachmentIds: [],
            },
            {
              id: 'tpl-4',
              name: 'Vertrag',
              context: 'custom',
              channels: ['mail'],
              attachmentIds: ['terms', 'contract'],
            },
          ],
        },
        refetch: vi.fn(async () => undefined),
      };
    case 'MemberPlanList':
      return {
        data: { memberPlans: { nodes: [{ id: 'plan-1', name: 'Jahresabo' }] } },
      };
    case 'PaymentMethodList':
      return { data: { paymentMethods: [{ id: 'pm-1', name: 'Rechnung' }] } };
    case 'MailSendRecipientPreview':
      return {
        data: { mailSendRecipientPreview: preview },
        loading: false,
        refetch: vi.fn(async () => undefined),
      };
    case 'MailTemplateMissingPlaceholders':
      return {
        data: { mailTemplateMissingPlaceholders: [] },
        refetch: vi.fn(async () => undefined),
      };
    case 'DocumentList':
      return {
        data: {
          documents: {
            nodes: [
              { id: 'contract', title: 'Vertrag 2026', filename: 'vertrag' },
              { id: 'terms', title: null, filename: 'agb.docx' },
            ],
          },
        },
      };
    case 'MailSendRecipients':
      return {
        data: { mailSendRecipients: { nodes: [], totalCount: 0 } },
        loading: false,
      };
    default:
      return { data: undefined, loading: false, refetch: vi.fn() };
  }
};

// The saved filters are covered on their own; here a button stands in for
// loading one.
vi.mock('./audience/saved-audience-filters', () => ({
  SavedAudienceFilters: (props: any) => {
    savedFilterProps(props);

    return (
      <button
        onClick={() =>
          props.onLoad({
            ...INITIAL_AUDIENCE_STATE,
            base: 'noActiveSubscription',
          })
        }
      >
        load saved filter
      </button>
    );
  },
}));

const lastPreviewAudience = () =>
  queries.mock.calls
    .filter(([name]) => name === 'MailSendRecipientPreview')
    .at(-1)?.[1].variables;

/** Stands in for the wizard: shows which audience the send page handed over. */
function AssignProbe() {
  const { state } = useLocation();

  return <div>handed-over:{state?.audience?.base}</div>;
}

const renderPage = () =>
  render(
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <MemoryRouter>
        <Routes>
          <Route
            path="/"
            element={<MailSendPage />}
          />
          <Route
            path="/deliverychannel/assign"
            element={<AssignProbe />}
          />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  );

const pickTemplateNamed = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `pick ${name}` }));

const pickTemplate = () => pickTemplateNamed('Rechnung');

const templateField = () => screen.getByTestId('template-field');

const channelRadio = (channel: string) =>
  screen.getByRole('radio', { name: `mailSend.channel.${channel}` });

const lastMissingPlaceholders = () =>
  queries.mock.calls
    .filter(([name]) => name === 'MailTemplateMissingPlaceholders')
    .at(-1)?.[1].variables;

const goToAudience = () => {
  pickTemplate();
  fireEvent.click(screen.getByRole('button', { name: /mailSend\.next/ }));
};

// The radio's name is its label followed by its hint.
const pickBase = (base: string) =>
  fireEvent.click(
    screen.getByRole('radio', {
      name: new RegExp(`^mailSend\\.base\\.${base} `),
    })
  );

describe('MailSendPage (characterisation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queries.mockImplementation((name: string) => answer(name));
  });

  afterEach(cleanup);

  it('previews everyone by mail until the author narrows it down', () => {
    renderPage();

    expect(lastPreviewAudience()).toEqual({
      audience: { base: 'allUsers', emailSegments: undefined },
      channel: 'mail',
    });
  });

  it('shows the subscription filters for the subscribers base and feeds them into the audience', () => {
    renderPage();
    goToAudience();

    expect(screen.queryByText('mailSend.autoRenew')).toBeNull();

    pickBase('hasSubscription');

    expect(screen.getByText('mailSend.autoRenew')).toBeTruthy();
    expect(lastPreviewAudience().audience).toEqual({
      base: 'hasSubscription',
      emailSegments: undefined,
      memberPlanIDs: undefined,
      subscriptionState: undefined,
      autoRenew: undefined,
      paymentMethodID: undefined,
      paymentPeriodicity: undefined,
      startsAtFrom: undefined,
      startsAtTo: undefined,
      endsAtFrom: undefined,
      endsAtTo: undefined,
      isPaid: undefined,
      isCanceled: undefined,
      hasReplacedSubscription: undefined,
    });

    fireEvent.click(screen.getByRole('button', { name: 'mailSend.startsAt' }));

    const endOfDay = new Date('2026-01-31T10:00:00.000Z');
    endOfDay.setHours(23, 59, 59, 999);

    expect(lastPreviewAudience().audience).toEqual(
      expect.objectContaining({
        startsAtFrom: '2026-01-01T10:00:00.000Z',
        startsAtTo: endOfDay.toISOString(),
      })
    );
  });

  it('looks 90 days back for the win-back base by default', () => {
    renderPage();
    goToAudience();
    pickBase('endedSubscription');

    expect(lastPreviewAudience().audience).toEqual({
      base: 'endedSubscription',
      emailSegments: undefined,
      endedWithinDays: 90,
      endedFrom: undefined,
      endedTo: undefined,
      memberPlanIDs: undefined,
    });
  });

  it('offers the saved filters beside the filter on the audience step and loads one into it', () => {
    renderPage();

    expect(
      screen.queryByRole('button', { name: 'load saved filter' })
    ).toBeNull();

    goToAudience();
    fireEvent.click(screen.getByRole('button', { name: 'load saved filter' }));

    expect(lastPreviewAudience().audience.base).toBe('noActiveSubscription');
    expect(savedFilterProps.mock.calls.at(-1)?.[0].audience.base).toBe(
      'noActiveSubscription'
    );
  });

  it('picks an email status in one place, the filter, with its count', () => {
    renderPage();
    goToAudience();

    const [toggle, ...others] = screen.getAllByRole('button', {
      name: 'mailSend.emailSegments.placeholder: 3',
    });

    expect(others).toEqual([]);
    expect(screen.queryByText('mailSend.emailSegments.overview')).toBeNull();

    fireEvent.click(toggle);
    expect(lastPreviewAudience().audience.emailSegments).toEqual([
      'placeholder',
    ]);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(toggle);
    expect(lastPreviewAudience().audience.emailSegments).toBeUndefined();
  });

  it('repeats the email-status counts read-only before sending', () => {
    renderPage();
    goToAudience();
    fireEvent.click(screen.getByRole('button', { name: /mailSend\.next/ }));

    expect(screen.getByText('mailSend.emailSegments.overview')).toBeTruthy();
    expect(
      screen.getByText('mailSend.emailSegments.placeholder: 3')
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /mailSend\.emailSegments/ })
    ).toBeNull();
  });

  it('lists the recipients fifty at a time once asked', () => {
    renderPage();
    goToAudience();

    const recipientsQuery = () =>
      queries.mock.calls
        .filter(([name]) => name === 'MailSendRecipients')
        .at(-1)?.[1];

    expect(recipientsQuery().skip).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: 'mailSend.showRecipients' })
    );

    expect(recipientsQuery()).toEqual(
      expect.objectContaining({
        skip: false,
        variables: expect.objectContaining({ skip: 0, take: 50 }),
      })
    );
  });

  it('hands the audience over to the delivery channel wizard instead of switching here', () => {
    renderPage();
    goToAudience();
    pickBase('hasSubscription');
    fireEvent.click(screen.getByRole('button', { name: /mailSend\.next/ }));

    expect(
      screen.queryByRole('button', { name: 'deliveryMode.audience.open' })
    ).toBeNull();
    const handOff = screen.getByRole('link', {
      name: 'mailSend.deliveryChannelHandOff',
    });
    expect(handOff.getAttribute('href')).toBe('/deliverychannel/assign');

    fireEvent.click(handOff);

    expect(screen.getByText('handed-over:hasSubscription')).toBeTruthy();
  });

  it('says which placeholders the chosen audience can fill, below the picker', () => {
    renderPage();
    goToAudience();

    expect(
      screen.getByText('mailSend.base.placeholderNote.allUsers')
    ).toBeTruthy();
    pickBase('endedSubscription');
    expect(
      screen.getByText('mailSend.base.placeholderNote.endedSubscription')
    ).toBeTruthy();
  });

  it('sends from the last step after asking, cancel on the left', () => {
    renderPage();
    goToAudience();
    fireEvent.click(screen.getByRole('button', { name: /mailSend\.next/ }));

    const send = screen.getByRole('button', { name: /mailSend\.send$/ });
    expect(send.hasAttribute('disabled')).toBe(false);

    fireEvent.click(send);
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog)
        .getAllByRole('button')
        .map(button => button.textContent)
    ).toEqual(['mailSend.cancel', 'mailSend.confirm']);
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'mailSend.confirm' })
    );

    expect(mutate).toHaveBeenCalledWith('CreateMailSendJob', {
      variables: {
        input: {
          mailTemplateId: 'tpl-1',
          audience: { base: 'allUsers', emailSegments: undefined },
          channel: 'mail',
          print: undefined,
        },
      },
    });
  });
});

describe('MailSendPage (accessibility)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queries.mockImplementation((name: string) => answer(name));
  });

  afterEach(cleanup);

  it('names the audience choice', () => {
    renderPage();
    goToAudience();

    expect(
      screen.getByRole('radiogroup', { name: 'mailSend.base.label' })
    ).toBeTruthy();
  });

  it('announces the recipient count politely', () => {
    renderPage();
    goToAudience();

    expect(
      screen
        .getAllByRole('status')
        .some(status =>
          status.textContent?.startsWith('mailSend.recipientsCount')
        )
    ).toBe(true);
  });

  it('keeps the static preview hint out of the alert role', () => {
    renderPage();

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names the documents the chosen template attaches, in their order', () => {
    renderPage();

    pickTemplateNamed('Vertrag');

    expect(
      screen.getByText(
        `mailSend.attachments:${JSON.stringify({
          count: 2,
          names: 'agb.docx, Vertrag 2026',
        })}`
      )
    ).toBeTruthy();
  });

  it('names what a letter prints after its pages, not what the email attaches', () => {
    renderPage();

    pickTemplateNamed('Rechnung');

    expect(
      screen.queryByText(/^mailSend\.(attachments|letterPages)/)
    ).toBeNull();

    fireEvent.click(channelRadio('letter'));

    expect(
      screen.getByText(
        `mailSend.letterPages:${JSON.stringify({
          count: 1,
          names: 'Vertrag 2026',
        })}`
      )
    ).toBeTruthy();
  });

  // Nothing is attached while the feature is off, whatever the template has.
  it('names no attachments while the medium has them switched off', () => {
    letterChannel.paperLetters = false;
    letterChannel.letterAvailable = false;

    try {
      renderPage();

      pickTemplateNamed('Vertrag');

      expect(screen.queryByText(/^mailSend\.attachments/)).toBeNull();
    } finally {
      letterChannel.paperLetters = true;
      letterChannel.letterAvailable = true;
    }
  });

  it('previews the attachments the mail carries for the recipient', () => {
    queries.mockImplementation((name: string) =>
      name === 'MailSendPreview' ?
        {
          data: {
            mailSendPreview: {
              subject: 'Ihr Vertrag',
              html: '<p>Hallo</p>',
              pdf: null,
              attachments: [{ filename: 'Vertrag 2026.pdf', pdf: 'JVBERi0=' }],
              recipient: null,
            },
          },
          loading: false,
          refetch: vi.fn(async () => undefined),
        }
      : answer(name)
    );
    renderPage();
    goToAudience();
    fireEvent.click(screen.getByRole('button', { name: /mailSend\.next/ }));

    expect(
      screen.getByRole('button', { name: 'Vertrag 2026.pdf' })
    ).toBeTruthy();
  });

  // Its options are long (address · member plan); shrunk to its content the
  // picker shows only a sliver of the chosen one.
  it('lets the recipient picker take the width beside its label', () => {
    renderPage();
    goToAudience();
    fireEvent.click(screen.getByRole('button', { name: /mailSend\.next/ }));

    const picker = screen
      .getByRole('combobox', { name: 'mailSend.preview.recipient' })
      .closest<HTMLElement>('.MuiAutocomplete-root');
    const label = screen.getByText('mailSend.preview.recipient');

    expect(picker?.style.flexGrow).toBe('1');
    expect(label.style.flexShrink).toBe('0');
  });

  it('looks no documents up for a template without attachments', () => {
    renderPage();
    pickTemplate();

    expect(screen.queryByText(/^mailSend\.attachments/)).toBeNull();
    expect(
      queries.mock.calls.filter(
        ([name, options]) => name === 'DocumentList' && !options?.skip
      )
    ).toEqual([]);
  });

  it('names the template field after the channel the send goes out on', () => {
    renderPage();

    expect(
      screen.getByRole('group', { name: 'mailSend.templateFor.mail' })
    ).toBeTruthy();

    fireEvent.click(channelRadio('letter'));

    expect(
      screen.getByRole('group', { name: 'mailSend.templateFor.letter' })
    ).toBeTruthy();
  });

  it('moves focus to the next step', () => {
    renderPage();
    goToAudience();

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'mailSend.audience.title',
      })
    ).toHaveFocus();
  });

  it('labels each audience filter', () => {
    renderPage();
    goToAudience();
    pickBase('hasSubscription');

    expect(
      screen.getByRole('group', { name: 'mailSend.emailSegments.label' })
    ).toBeTruthy();

    for (const name of [
      'mailSend.memberPlans',
      'mailSend.state.label',
      'mailSend.autoRenew',
      'mailSend.paymentMethod',
      'mailSend.periodicity',
      'mailSend.isPaid',
      'mailSend.isCanceled',
      'mailSend.hasReplacedSubscription',
    ]) {
      expect(screen.getByRole('combobox', { name })).toBeTruthy();
    }
  });

  describe('the channel, chosen before the template', () => {
    it('asks for the channel first, then for the template', () => {
      renderPage();

      expect(
        channelRadio('mail').compareDocumentPosition(templateField()) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it('offers both channels before any template is chosen', () => {
      renderPage();

      expect(channelRadio('mail')).toBeChecked();
      expect(channelRadio('mail')).toBeEnabled();
      expect(channelRadio('letter')).toBeEnabled();
    });

    it('opens the chooser for the chosen channel, where a template is needed', () => {
      renderPage();

      expect(templateField().dataset.channel).toBe('mail');
      expect(templateField().dataset.allowNone).toBe('false');
      expect(screen.getByText('chosen:mailSend.selectTemplate')).toBeTruthy();

      fireEvent.click(channelRadio('letter'));

      expect(templateField().dataset.channel).toBe('letter');
      expect(lastPreviewAudience().channel).toBe('letter');
    });

    it('leaves creating a template to the chooser', () => {
      renderPage();

      expect(
        document.querySelector('a[href="/mailtemplates/create"]')
      ).toBeNull();
    });

    it('keeps the template over a change of channel it is written for', () => {
      renderPage();
      pickTemplateNamed('Rechnung');
      fireEvent.click(channelRadio('letter'));

      expect(screen.getByText('chosen:Rechnung')).toBeTruthy();
      expect(
        screen.queryByText(/^mailSend\.channel\.templateDropped/)
      ).toBeNull();
    });

    it('drops a template the new channel has no version of, and says so', () => {
      renderPage();
      pickTemplateNamed('Erinnerung');
      fireEvent.click(channelRadio('letter'));

      expect(screen.getByText('chosen:mailSend.selectTemplate')).toBeTruthy();
      expect(
        screen.getByText(
          `mailSend.channel.templateDropped.letter:${JSON.stringify({
            template: 'Erinnerung',
          })}`
        )
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: /mailSend\.next/ })
      ).toBeDisabled();

      // Said until another template is chosen.
      pickTemplateNamed('Begleitbrief');

      expect(
        screen.queryByText(/^mailSend\.channel\.templateDropped/)
      ).toBeNull();
    });

    it('has no channel to choose without a letter integration: the email it is', () => {
      letterChannel.paperLetters = false;
      letterChannel.letterAvailable = false;

      try {
        renderPage();

        expect(screen.queryByRole('radio')).toBeNull();
        expect(templateField().dataset.channel).toBe('mail');
      } finally {
        letterChannel.paperLetters = true;
        letterChannel.letterAvailable = true;
      }
    });

    it('checks the placeholders of the version being sent', () => {
      renderPage();
      pickTemplateNamed('Rechnung');

      expect(lastMissingPlaceholders()).toEqual(
        expect.objectContaining({ templateId: 'tpl-1', channel: 'mail' })
      );

      fireEvent.click(channelRadio('letter'));

      expect(lastMissingPlaceholders()).toEqual(
        expect.objectContaining({ templateId: 'tpl-1', channel: 'letter' })
      );
    });
  });
});
