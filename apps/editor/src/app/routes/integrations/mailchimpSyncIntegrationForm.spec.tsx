import '@testing-library/jest-dom/vitest';

import { useMutation, useQuery } from '@apollo/client/react';
import { createTheme, ThemeProvider } from '@mui/material';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  MailchimpInterestGroupsDocument,
  MailchimpListsDocument,
  MailchimpMergeFieldsDocument,
  SyncProviderSettingsDocument,
  SyncProviderType,
  UpdateSyncProviderSettingDocument,
} from '@wepublish/editor/api';
import { useSyncExternalStore } from 'react';
import type { Mock } from 'vitest';

import { MailchimpSyncIntegrationForm } from './mailchimpSyncIntegrationForm';

const create = vi.fn();
/** What each query answers with; an `Error` makes the query fail. */
const queryStore = new Map<unknown, unknown>();
const queryListeners = new Set<() => void>();
const subscribeToQueryStore = (listener: () => void) => {
  queryListeners.add(listener);
  return () => queryListeners.delete(listener);
};

/**
 * Like Apollo, a new answer re-renders the component that asked. Re-rendering
 * the root would not reach it: the React Compiler memoises the card.
 */
function useStoredAnswer(document: unknown, options?: { skip?: boolean }) {
  const stored = useSyncExternalStore(subscribeToQueryStore, () =>
    queryStore.get(document)
  );
  const answer = options?.skip ? undefined : stored;

  return answer instanceof Error ?
      { data: undefined, error: answer, loading: false }
    : { data: answer, loading: false };
}

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(),
  useMutation: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

const setting = {
  id: 'mailchimp-sync',
  createdAt: '2026-01-01T00:00:00.000Z',
  modifiedAt: '2026-01-01T00:00:00.000Z',
  lastLoadedAt: '2026-01-01T00:00:00.000Z',
  type: SyncProviderType.Mailchimp,
  name: 'Mailchimp',
  enabled: false,
  mailchimp_listId: 'list-1',
  mailchimp_mergeFieldMappings: [
    { tag: 'FNAME', expression: 'user.firstName' },
  ],
  mailchimp_interestGroupMappings: [
    {
      groupId: 'grp-1',
      expression: 'slug:contains:abo',
      autoAdd: true,
      autoRemove: true,
    },
  ],
  mailchimp_defaultInterestGroupIds: [],
  mailchimp_extensions: {},
  lastSyncAt: null,
  lastSyncError: null,
};

const givenMailchimpLists = () =>
  queryStore.set(MailchimpListsDocument, {
    mailchimpLists: [
      { id: 'list-1', name: 'Newsletter', memberCount: 1200 },
      { id: 'list-2', name: 'Archive', memberCount: 3 },
    ],
  });

const givenMailchimpListDetails = () => {
  queryStore.set(MailchimpMergeFieldsDocument, {
    mailchimpMergeFields: [{ tag: 'FNAME', name: 'First name', type: 'text' }],
  });
  queryStore.set(MailchimpInterestGroupsDocument, {
    mailchimpInterestGroups: [{ id: 'grp-1', name: 'Topics: Politics' }],
  });
};

const renderForm = () => {
  const ui = () => (
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <MailchimpSyncIntegrationForm />
    </ThemeProvider>
  );
  render(ui());

  return {
    rerender: () => act(() => queryListeners.forEach(listener => listener())),
  };
};

beforeEach(() => {
  create.mockReset();
  queryStore.clear();
  (useMutation as unknown as Mock).mockReturnValue([
    create,
    { loading: false },
  ]);
  (useQuery as unknown as Mock).mockImplementation(useStoredAnswer);
});

describe('MailchimpSyncIntegrationForm', () => {
  it('sets up the Mailchimp sync while none exists', () => {
    queryStore.set(SyncProviderSettingsDocument, { syncProviderSettings: [] });
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: 'integrations.setUp' }));

    expect(create).toHaveBeenCalledWith({
      variables: {
        id: 'mailchimp-sync',
        type: SyncProviderType.Mailchimp,
        name: 'Mailchimp',
      },
    });
  });

  it('names the fields and nests the section headings under the page title', () => {
    queryStore.set(SyncProviderSettingsDocument, {
      syncProviderSettings: [setting],
    });
    givenMailchimpLists();
    givenMailchimpListDetails();
    renderForm();

    expect(screen.getByRole('textbox', { name: 'name' })).toBeInTheDocument();
    expect(
      screen.getByLabelText('integrations.mailchimpSyncSettings.apiKey', {
        selector: 'input',
      })
    ).toHaveAttribute('name', 'mailchimp_apiKey');
    expect(
      screen.getByRole('combobox', {
        name: 'integrations.mailchimpSyncSettings.listId',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', {
        name: 'integrations.mailchimpSyncSettings.defaultInterestGroups',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'integrations.mailchimpSyncSettings.mergeFieldMappings',
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'integrations.mailchimpSyncSettings.extensions',
      })
    ).toBeInTheDocument();
  });

  it('names the saved merge field and interest group as soon as Mailchimp answers', () => {
    queryStore.set(SyncProviderSettingsDocument, {
      syncProviderSettings: [setting],
    });
    givenMailchimpLists();
    const { rerender } = renderForm();

    expect(screen.getByDisplayValue('Newsletter (list-1)')).toBeTruthy();
    expect(screen.getByDisplayValue('FNAME')).toBeTruthy();

    givenMailchimpListDetails();
    rerender();

    expect(screen.getByDisplayValue('First name (FNAME)')).toBeTruthy();
    expect(screen.getByDisplayValue('Topics: Politics (grp-1)')).toBeTruthy();
  });

  it('keeps a typed list ID as typed and names it once the field is left', () => {
    queryStore.set(SyncProviderSettingsDocument, {
      syncProviderSettings: [setting],
    });
    givenMailchimpLists();
    givenMailchimpListDetails();
    renderForm();

    const listInput = screen.getByDisplayValue(
      'Newsletter (list-1)'
    ) as HTMLInputElement;
    fireEvent.focus(listInput);
    fireEvent.change(listInput, { target: { value: 'list-2' } });

    expect(listInput.value).toBe('list-2');

    fireEvent.blur(listInput);

    expect(listInput.value).toBe('Archive (list-2)');
  });

  it('edits the ID itself, not its name, while the field has focus', () => {
    queryStore.set(SyncProviderSettingsDocument, {
      syncProviderSettings: [setting],
    });
    givenMailchimpLists();
    givenMailchimpListDetails();
    renderForm();

    const listInput = screen.getByDisplayValue(
      'Newsletter (list-1)'
    ) as HTMLInputElement;
    act(() => listInput.focus());

    expect(listInput.value).toBe('list-1');

    fireEvent.mouseDown(listInput);

    expect(screen.getAllByRole('option')).toHaveLength(2);

    act(() => listInput.blur());

    expect(listInput.value).toBe('Newsletter (list-1)');
  });

  describe('while the saved API key does not work', () => {
    beforeEach(() => {
      queryStore.set(SyncProviderSettingsDocument, {
        syncProviderSettings: [setting],
      });
      queryStore.set(
        MailchimpListsDocument,
        new Error('API Key Invalid: Your API key may be invalid.')
      );
      givenMailchimpListDetails();
    });

    it('keeps the saved audience, merge fields and interest groups editable and says why they are not named', () => {
      renderForm();

      expect(
        screen.getByText(
          'integrations.mailchimpSyncSettings.mailchimpNamesUnavailable'
        )
      ).toBeTruthy();
      expect(
        screen.getByText('API Key Invalid: Your API key may be invalid.')
      ).toBeTruthy();
      expect(screen.getByDisplayValue('list-1')).toBeTruthy();
      expect(screen.getByDisplayValue('FNAME')).toBeTruthy();
      expect(screen.getByDisplayValue('grp-1')).toBeTruthy();
      expect(
        screen.getByRole('heading', {
          name: 'integrations.mailchimpSyncSettings.extensions',
        })
      ).toBeInTheDocument();
    });

    it('asks Mailchimp again on save, so a fixed key names the saved IDs', () => {
      const { rerender } = renderForm();

      expect(useMutation).toHaveBeenCalledWith(
        UpdateSyncProviderSettingDocument,
        expect.objectContaining({
          refetchQueries: expect.arrayContaining([MailchimpListsDocument]),
        })
      );

      givenMailchimpLists();
      rerender();

      expect(screen.getByDisplayValue('Newsletter (list-1)')).toBeTruthy();
      expect(screen.getByDisplayValue('First name (FNAME)')).toBeTruthy();
      expect(screen.getByDisplayValue('Topics: Politics (grp-1)')).toBeTruthy();
    });
  });

  describe('interest group mappings', () => {
    const AUTO_ADD = 'integrations.mailchimpSyncSettings.interestGroupAutoAdd';
    const AUTO_REMOVE =
      'integrations.mailchimpSyncSettings.interestGroupAutoRemove';

    beforeEach(() => {
      queryStore.set(SyncProviderSettingsDocument, {
        syncProviderSettings: [setting],
      });
      givenMailchimpLists();
      givenMailchimpListDetails();
    });

    it('adds and removes interest groups automatically unless told otherwise', () => {
      renderForm();

      fireEvent.click(
        screen.getByRole('button', {
          name: 'integrations.mailchimpSyncSettings.addInterestGroup',
        })
      );

      const checkboxes = [
        ...screen.getAllByRole('checkbox', { name: AUTO_ADD }),
        ...screen.getAllByRole('checkbox', { name: AUTO_REMOVE }),
      ];
      expect(checkboxes).toHaveLength(4);
      for (const checkbox of checkboxes) {
        expect(checkbox).toBeChecked();
      }
    });

    it('saves an interest group stored without the automatic flags as neither adding nor removing automatically', async () => {
      queryStore.set(SyncProviderSettingsDocument, {
        syncProviderSettings: [
          {
            ...setting,
            mailchimp_mergeFieldMappings: [],
            mailchimp_interestGroupMappings: [
              { groupId: 'grp-1', expression: 'slug:contains:abo' },
            ],
          },
        ],
      });
      renderForm();

      expect(
        screen.getByRole('checkbox', { name: AUTO_ADD })
      ).not.toBeChecked();
      expect(
        screen.getByRole('checkbox', { name: AUTO_REMOVE })
      ).not.toBeChecked();

      fireEvent.change(screen.getByRole('textbox', { name: 'name' }), {
        target: { value: 'Mailchimp Newsletter' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'save' }));

      await waitFor(() =>
        expect(create).toHaveBeenCalledWith({
          variables: expect.objectContaining({
            mailchimp_interestGroupMappings: [
              {
                groupId: 'grp-1',
                expression: 'slug:contains:abo',
                autoAdd: false,
                autoRemove: false,
              },
            ],
          }),
        })
      );
    });

    it('saves an interest group that is no longer removed automatically', async () => {
      renderForm();

      fireEvent.click(screen.getByRole('checkbox', { name: AUTO_REMOVE }));
      fireEvent.click(screen.getByRole('button', { name: 'save' }));

      await waitFor(() =>
        expect(create).toHaveBeenCalledWith({
          variables: expect.objectContaining({
            mailchimp_interestGroupMappings: [
              {
                groupId: 'grp-1',
                expression: 'slug:contains:abo',
                autoAdd: true,
                autoRemove: false,
              },
            ],
          }),
        })
      );
    });
  });
});
