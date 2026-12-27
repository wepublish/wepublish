import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import {
  type CreateEditorialAgentRuleMutation,
  type CreateEditorialAgentRuleMutationVariables,
  type CreateEditorialSubAgentMutation,
  type CreateEditorialSubAgentMutationVariables,
  type DeleteEditorialAgentRuleMutation,
  type DeleteEditorialAgentRuleMutationVariables,
  type DeleteEditorialSubAgentMutation,
  type DeleteEditorialSubAgentMutationVariables,
  type EditorialAgentProviderFragment,
  type EditorialAgentProvidersQuery,
  type EditorialAgentQuery,
  type EditorialAgentRuleFragment,
  type EditorialAgentSettingsQuery,
  type EditorialHouseRulesQuery,
  type EditorialSubAgentFragment,
  type UpdateEditorialAgentMutation,
  type UpdateEditorialAgentMutationVariables,
  type UpdateEditorialAgentRuleMutation,
  type UpdateEditorialAgentRuleMutationVariables,
  type UpdateEditorialSubAgentMutation,
  type UpdateEditorialSubAgentMutationVariables,
  AiProviderType,
  CreateEditorialAgentRuleDocument,
  CreateEditorialSubAgentDocument,
  DeleteEditorialAgentRuleDocument,
  DeleteEditorialSubAgentDocument,
  EditorialAgentDocument,
  EditorialAgentProvidersDocument,
  EditorialAgentSettingsDocument,
  EditorialHouseRulesDocument,
  UpdateEditorialAgentDocument,
  UpdateEditorialAgentRuleDocument,
  UpdateEditorialSubAgentDocument,
} from '@wepublish/editor/api';
import {
  drawerClosed,
  getFieldByLabel,
  queryFieldByLabel,
  renderFormRoutes,
} from '@wepublish/form/editor/testing';
import {
  type Permission,
  CanGetEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';

import { EditorialAgentList } from './editorial-agent-list';
import {
  EditorialAgentRuleCreateForm,
  EditorialAgentRuleEditForm,
} from './editorial-agent-rule-drawer';
import { EditorialAgentSettingsForm } from './editorial-agent-settings-drawer';
import {
  EditorialSubAgentCreateForm,
  EditorialSubAgentEditForm,
} from './editorial-sub-agent-drawer';
import { RestoreDefaultPrompt } from './restore-default-prompt';

const spelling: EditorialSubAgentFragment = {
  __typename: 'EditorialSubAgent',
  id: 'sub-spelling',
  key: 'spelling',
  name: 'Rechtschreibung und Grammatik',
  description: 'Tippfehler, Grammatik und Zeichensetzung',
  prompt: 'Prüfe Rechtschreibung und Grammatik.',
  defaultPrompt: 'Prüfe Rechtschreibung und Grammatik.',
  active: true,
  position: 0,
};

const facts: EditorialSubAgentFragment = {
  __typename: 'EditorialSubAgent',
  id: 'sub-facts',
  key: 'facts',
  name: 'Faktencheck',
  description: null,
  prompt: 'Unser eigener Faktencheck.',
  defaultPrompt: 'Prüfe Zahlen, Namen und Daten.',
  active: true,
  position: 1,
};

const tone: EditorialSubAgentFragment = {
  __typename: 'EditorialSubAgent',
  id: 'sub-tone',
  key: null,
  name: 'Tonalität',
  description: 'Passt der Ton zum Ressort?',
  prompt: 'Achte auf den Ton.',
  defaultPrompt: null,
  active: false,
  position: 2,
};

const claude: EditorialAgentProviderFragment = {
  __typename: 'EditorialAgentProvider',
  id: 'claude',
  name: 'Claude',
  type: AiProviderType.Anthropic,
  model: 'claude-opus-5-5',
  configured: true,
};

const weAssist: EditorialAgentProviderFragment = {
  __typename: 'EditorialAgentProvider',
  id: 'we-assist',
  name: 'We.Assist',
  type: AiProviderType.WeAssist,
  model: null,
  configured: false,
};

const bundRule: EditorialAgentRuleFragment = {
  __typename: 'EditorialAgentRule',
  id: 'rule-bund',
  createdAt: '2026-12-10T09:15:00.000Z',
  modifiedAt: '2026-12-12T16:30:00.000Z',
  text: '«Bund» und «BZ» muss niemand erklären.',
  active: true,
  proposed: false,
  seenInArticles: null,
  readArticles: null,
  examples: [],
  sourceSubAgentName: 'Faktencheck',
  sourceQuote: 'Bund/BZ',
  sourceMessage: 'Die Abkürzung wird nicht erklärt.',
  createdBy: {
    __typename: 'EditorialAgentRuleUser',
    id: 'user-anna',
    name: 'Muster',
    firstName: 'Anna',
  },
  createdByApiToken: null,
  modifiedBy: {
    __typename: 'EditorialAgentRuleUser',
    id: 'user-beat',
    name: 'Keller',
    firstName: null,
  },
  modifiedByApiToken: null,
};

const genderRule: EditorialAgentRuleFragment = {
  __typename: 'EditorialAgentRule',
  id: 'rule-gender',
  createdAt: '2026-12-14T11:00:00.000Z',
  modifiedAt: '2026-12-14T11:00:00.000Z',
  text: 'Der Genderstern ist bei uns erlaubt.',
  active: false,
  proposed: false,
  seenInArticles: null,
  readArticles: null,
  examples: [],
  sourceSubAgentName: null,
  sourceQuote: null,
  sourceMessage: null,
  createdBy: null,
  createdByApiToken: {
    __typename: 'EditorialAgentRuleApiToken',
    id: 'token-import',
    name: 'Import',
  },
  modifiedBy: null,
  modifiedByApiToken: null,
};

const sharedPrompt = 'Du redigierst für eine Schweizer Redaktion.';
const defaultSharedPrompt = 'Du bist der Redigier-Assistent.';

const sessionWith = (permissions: Permission[]): AuthContextState => ({
  session: {
    email: 'editor@example.com',
    sessionToken: 'session-token',
    sessionRoles: [
      {
        __typename: 'UserRole',
        id: 'desk',
        name: 'desk',
        description: null,
        systemRole: false,
        permissions: permissions.map(permission => ({
          __typename: 'Permission' as const,
          ...permission,
        })),
      },
    ],
  },
});

const editor = sessionWith([CanGetEditorialAgent, CanUpdateEditorialAgent]);
const reader = sessionWith([CanGetEditorialAgent]);

const agentRequests = vi.fn();
const created =
  vi.fn<(variables: CreateEditorialSubAgentMutationVariables) => void>();
const updated =
  vi.fn<(variables: UpdateEditorialSubAgentMutationVariables) => void>();
const deleted =
  vi.fn<(variables: DeleteEditorialSubAgentMutationVariables) => void>();
const agentUpdated =
  vi.fn<(variables: UpdateEditorialAgentMutationVariables) => void>();
const ruleCreated =
  vi.fn<(variables: CreateEditorialAgentRuleMutationVariables) => void>();
const ruleUpdated =
  vi.fn<(variables: UpdateEditorialAgentRuleMutationVariables) => void>();
const ruleDeleted =
  vi.fn<(variables: DeleteEditorialAgentRuleMutationVariables) => void>();

type Stored = {
  rules: EditorialAgentRuleFragment[];
  subAgents: EditorialSubAgentFragment[];
  providers: EditorialAgentProviderFragment[];
  providerId: string | null;
  deleteError?: string;
};

const mocksFor = (stored: Stored): MockLink.MockedResponse[] => [
  {
    request: { query: EditorialHouseRulesDocument, variables: {} },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: () => {
      const data: EditorialHouseRulesQuery = {
        __typename: 'Query',
        editorialHouseRules: {
          __typename: 'EditorialHouseRules',
          id: 'house-rules',
          name: 'Hausregel-Assistent',
          prompt: 'Finde Hausregeln.',
          defaultPrompt: 'Finde Hausregeln.',
          providerId: null,
          latestRun: null,
        },
      };

      return { data };
    },
  },
  {
    request: { query: EditorialAgentDocument, variables: {} },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: () => {
      agentRequests();

      const data: EditorialAgentQuery = {
        __typename: 'Query',
        editorialAgent: {
          __typename: 'EditorialAgent',
          id: 'agent',
          name: 'Redigier-Assistent',
          prompt: sharedPrompt,
          defaultPrompt: defaultSharedPrompt,
          providerId: stored.providerId,
          subAgents: stored.subAgents,
          rules: stored.rules,
        },
      };

      return { data };
    },
  },
  {
    request: { query: EditorialAgentProvidersDocument, variables: {} },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: () => {
      const data: EditorialAgentProvidersQuery = {
        __typename: 'Query',
        editorialAgentProviders: stored.providers,
      };

      return { data };
    },
  },
  {
    request: { query: EditorialAgentSettingsDocument, variables: {} },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: () => {
      const data: EditorialAgentSettingsQuery = {
        __typename: 'Query',
        editorialAgent: {
          __typename: 'EditorialAgent',
          id: 'agent',
          prompt: sharedPrompt,
          defaultPrompt: defaultSharedPrompt,
          providerId: stored.providerId,
        },
        editorialAgentProviders: stored.providers,
      };

      return { data };
    },
  },
  {
    request: { query: CreateEditorialSubAgentDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: CreateEditorialSubAgentMutationVariables) => {
      created(JSON.parse(JSON.stringify(variables)));

      const subAgent: EditorialSubAgentFragment = {
        __typename: 'EditorialSubAgent',
        id: 'sub-new',
        key: null,
        defaultPrompt: null,
        position: stored.subAgents.length,
        ...variables,
        description: variables.description ?? null,
      };
      stored.subAgents = [...stored.subAgents, subAgent];

      const data: CreateEditorialSubAgentMutation = {
        __typename: 'Mutation',
        createEditorialSubAgent: subAgent,
      };

      return { data };
    },
  },
  {
    request: { query: UpdateEditorialSubAgentDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: UpdateEditorialSubAgentMutationVariables) => {
      updated(JSON.parse(JSON.stringify(variables)));

      const before = stored.subAgents.find(({ id }) => id === variables.id);
      const current = before ?? spelling;
      const subAgent: EditorialSubAgentFragment = {
        ...current,
        name: variables.name ?? current.name,
        description:
          variables.description === undefined ?
            current.description
          : variables.description,
        prompt: variables.prompt ?? current.prompt,
        active: variables.active ?? current.active,
      };
      stored.subAgents = stored.subAgents.map(candidate =>
        candidate.id === subAgent.id ? subAgent : candidate
      );

      const data: UpdateEditorialSubAgentMutation = {
        __typename: 'Mutation',
        updateEditorialSubAgent: subAgent,
      };

      return { data };
    },
  },
  {
    request: { query: DeleteEditorialSubAgentDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: DeleteEditorialSubAgentMutationVariables) => {
      deleted(JSON.parse(JSON.stringify(variables)));

      if (stored.deleteError) {
        return { errors: [{ message: stored.deleteError }] };
      }

      stored.subAgents = stored.subAgents.filter(
        ({ id }) => id !== variables.id
      );

      const data: DeleteEditorialSubAgentMutation = {
        __typename: 'Mutation',
        deleteEditorialSubAgent: {
          __typename: 'EditorialSubAgent',
          id: variables.id,
        },
      };

      return { data };
    },
  },
  {
    request: { query: UpdateEditorialAgentDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: UpdateEditorialAgentMutationVariables) => {
      agentUpdated(JSON.parse(JSON.stringify(variables)));
      stored.providerId = variables.providerId ?? null;

      const data: UpdateEditorialAgentMutation = {
        __typename: 'Mutation',
        updateEditorialAgent: {
          __typename: 'EditorialAgent',
          id: 'agent',
          prompt: variables.prompt,
          providerId: variables.providerId ?? null,
        },
      };

      return { data };
    },
  },
  {
    request: { query: CreateEditorialAgentRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: CreateEditorialAgentRuleMutationVariables) => {
      ruleCreated(JSON.parse(JSON.stringify(variables)));

      const rule: EditorialAgentRuleFragment = {
        ...genderRule,
        id: 'rule-new',
        createdAt: '2026-12-15T08:00:00.000Z',
        modifiedAt: '2026-12-15T08:00:00.000Z',
        text: variables.text,
        active: true,
        createdBy: bundRule.createdBy,
        createdByApiToken: null,
      };
      stored.rules = [...stored.rules, rule];

      const data: CreateEditorialAgentRuleMutation = {
        __typename: 'Mutation',
        createEditorialAgentRule: rule,
      };

      return { data };
    },
  } as MockLink.MockedResponse,
  {
    request: { query: UpdateEditorialAgentRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: UpdateEditorialAgentRuleMutationVariables) => {
      ruleUpdated(JSON.parse(JSON.stringify(variables)));

      const before =
        stored.rules.find(({ id }) => id === variables.id) ?? bundRule;
      const rule: EditorialAgentRuleFragment = {
        ...before,
        text: variables.text ?? before.text,
        active: variables.active ?? before.active,
        modifiedBy: bundRule.createdBy,
      };
      stored.rules = stored.rules.map(candidate =>
        candidate.id === rule.id ? rule : candidate
      );

      const data: UpdateEditorialAgentRuleMutation = {
        __typename: 'Mutation',
        updateEditorialAgentRule: rule,
      };

      return { data };
    },
  },
  {
    request: { query: DeleteEditorialAgentRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: DeleteEditorialAgentRuleMutationVariables) => {
      ruleDeleted(JSON.parse(JSON.stringify(variables)));

      if (stored.deleteError) {
        return { errors: [{ message: stored.deleteError }] };
      }

      stored.rules = stored.rules.filter(({ id }) => id !== variables.id);

      const data: DeleteEditorialAgentRuleMutation = {
        __typename: 'Mutation',
        deleteEditorialAgentRule: {
          __typename: 'EditorialAgentRule',
          id: variables.id,
        },
      };

      return { data };
    },
  },
];

const withSession =
  (session: AuthContextState) =>
  ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
  );

const renderAgent = (
  route: string,
  {
    session = editor,
    ...stored
  }: Partial<Stored> & { session?: AuthContextState } = {}
) =>
  renderFormRoutes(
    {
      '/editorial-assistant': <EditorialAgentList />,
      '/editorial-assistant/create': <EditorialAgentList />,
      '/editorial-assistant/edit/:id': <EditorialAgentList />,
      '/editorial-assistant/settings': <EditorialAgentList />,
      '/editorial-assistant/rules': <EditorialAgentList />,
      '/editorial-assistant/rules/create': <EditorialAgentList />,
      '/editorial-assistant/rules/edit/:id': <EditorialAgentList />,
    },
    {
      route,
      mocks: mocksFor({
        rules: [bundRule, genderRule],
        subAgents: [spelling, facts, tone],
        providers: [claude, weAssist],
        providerId: null,
        ...stored,
      }),
      wrapper: withSession(session),
    }
  );

const drawer = () =>
  document.querySelector<HTMLElement>('.MuiDrawer-paper') as HTMLElement;

const nameLabel = 'editorialAgent.subAgent.name*';
const descriptionLabel = 'editorialAgent.subAgent.description';
const promptLabel = 'editorialAgent.subAgent.prompt*';
const sharedPromptLabel = 'editorialAgent.prompt*';
const ruleLabel = 'editorialAgent.rule.text*';

const rules = () =>
  within(
    screen.getByRole('list', { name: 'editorialAgent.rule.title' })
  ).getAllByRole('listitem');

const ruleSwitch = (text: string) =>
  screen.findByRole('switch', {
    name: `editorialAgent.rule.active: ${text}`,
  });

const activeSwitch = (name: string) =>
  screen.findByRole('switch', {
    name: `editorialAgent.subAgent.active: ${name}`,
  });

const formSwitch = (label: string) =>
  within(drawer()).getByRole('switch', { name: new RegExp(`^${label}`) });

const providerPicker = () =>
  screen.getByRole<HTMLInputElement>('combobox', {
    name: /^editorialAgent\.provider/,
  });

const restoreButton = () =>
  screen.queryByRole('button', { name: 'editorialAgent.restoreDefaultPrompt' });

const pick = async (user: UserEvent, input: HTMLElement, option: RegExp) => {
  await user.click(input);
  await user.click(await screen.findByRole('option', { name: option }));
};

const loaded = (label: string, value: string) =>
  waitFor(() => expect(getFieldByLabel(label)).toHaveValue(value));

beforeEach(() => {
  localStorage.clear();
  agentRequests.mockClear();
  created.mockClear();
  updated.mockClear();
  deleted.mockClear();
  agentUpdated.mockClear();
  ruleCreated.mockClear();
  ruleUpdated.mockClear();
  ruleDeleted.mockClear();
});

describe('EditorialAgentList', () => {
  it.each([
    EditorialSubAgentCreateForm,
    EditorialSubAgentEditForm,
    EditorialAgentSettingsForm,
    EditorialAgentRuleCreateForm,
    EditorialAgentRuleEditForm,
    RestoreDefaultPrompt,
  ])('is memoised by the React Compiler (%o)', component => {
    expect(component.toString()).toMatch(/\$\[\d+\]/);
  });

  it('lists the sub-agents with their description and whether they run', async () => {
    renderAgent('/editorial-assistant');

    expect(
      screen.getByRole('heading', { level: 1, name: 'editorialAgent.title' })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Rechtschreibung und Grammatik' })
    ).toHaveAttribute('href', '/editorial-assistant/edit/sub-spelling');
    expect(
      screen.getByText('Tippfehler, Grammatik und Zeichensetzung')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tonalität' })).toHaveAttribute(
      'href',
      '/editorial-assistant/edit/sub-tone'
    );
    expect(await activeSwitch('Rechtschreibung und Grammatik')).toBeChecked();
    expect(await activeSwitch('Tonalität')).not.toBeChecked();
  });

  it('links to the settings and to a new sub-agent', async () => {
    renderAgent('/editorial-assistant');

    expect(
      await screen.findByRole('link', { name: 'editorialAgent.settings' })
    ).toHaveAttribute('href', '/editorial-assistant/settings');
    expect(
      screen.getByRole('link', { name: 'editorialAgent.subAgent.create' })
    ).toHaveAttribute('href', '/editorial-assistant/create');
  });

  it('points to the AI integrations while none can answer', async () => {
    renderAgent('/editorial-assistant', { providers: [weAssist] });

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent('editorialAgent.noProvider');
    expect(
      within(alert).getByRole('link', {
        name: 'editorialAgent.openIntegrations',
      })
    ).toHaveAttribute('href', '/integrations/ai');
  });

  it('does not warn once an AI integration can answer', async () => {
    renderAgent('/editorial-assistant');

    await activeSwitch('Tonalität');

    expect(
      screen.queryByText('editorialAgent.noProvider')
    ).not.toBeInTheDocument();
  });

  it('switches a sub-agent off without touching the rest of it', async () => {
    const { user } = renderAgent('/editorial-assistant');

    await user.click(await activeSwitch('Rechtschreibung und Grammatik'));

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0]).toStrictEqual({
      id: 'sub-spelling',
      active: false,
    });
    await waitFor(async () =>
      expect(
        await activeSwitch('Rechtschreibung und Grammatik')
      ).not.toBeChecked()
    );
  });

  it('creates a sub-agent that runs and opens it', async () => {
    const { user, currentPath } = renderAgent('/editorial-assistant/create');

    expect(
      within(drawer()).getByRole('heading', {
        level: 2,
        name: 'editorialAgent.subAgent.titleCreate',
      })
    ).toBeInTheDocument();
    expect(formSwitch('editorialAgent.subAgent.active')).toBeChecked();
    expect(restoreButton()).not.toBeInTheDocument();

    await user.type(getFieldByLabel(nameLabel), 'Gendergerechte Sprache');
    await user.type(getFieldByLabel(promptLabel), 'Achte auf den Genderstern.');
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    expect(created.mock.calls[0][0]).toStrictEqual({
      name: 'Gendergerechte Sprache',
      description: null,
      prompt: 'Achte auf den Genderstern.',
      active: true,
    });
    await waitFor(() =>
      expect(currentPath()).toBe('/editorial-assistant/edit/sub-new')
    );
    await loaded(nameLabel, 'Gendergerechte Sprache');
    expect(
      await screen.findByRole('link', {
        name: 'Gendergerechte Sprache',
        hidden: true,
      })
    ).toHaveAttribute('href', '/editorial-assistant/edit/sub-new');
  });

  it('asks for a name and a prompt', async () => {
    const { user } = renderAgent('/editorial-assistant/create');

    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() =>
      expect(getFieldByLabel(nameLabel)).toHaveAttribute('aria-invalid', 'true')
    );
    expect(getFieldByLabel(promptLabel)).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(created).not.toHaveBeenCalled();
  });

  it('updates a sub-agent and closes', async () => {
    const { user, currentPath } = renderAgent(
      '/editorial-assistant/edit/sub-tone'
    );

    await loaded(nameLabel, 'Tonalität');
    expect(getFieldByLabel(descriptionLabel)).toHaveValue(
      'Passt der Ton zum Ressort?'
    );
    expect(formSwitch('editorialAgent.subAgent.active')).not.toBeChecked();

    await user.clear(getFieldByLabel(descriptionLabel));
    await user.type(getFieldByLabel(promptLabel), ' Kein Boulevard.');
    await user.click(formSwitch('editorialAgent.subAgent.active'));
    await user.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0]).toStrictEqual({
      id: 'sub-tone',
      name: 'Tonalität',
      description: null,
      prompt: 'Achte auf den Ton. Kein Boulevard.',
      active: true,
    });
    await drawerClosed();
    expect(currentPath()).toBe('/editorial-assistant');
  });

  it('restores the prompt a shipped sub-agent came with', async () => {
    const { user } = renderAgent('/editorial-assistant/edit/sub-facts');

    await loaded(promptLabel, 'Unser eigener Faktencheck.');
    await user.click(
      screen.getByRole('button', {
        name: 'editorialAgent.restoreDefaultPrompt',
      })
    );

    expect(getFieldByLabel(promptLabel)).toHaveValue(
      'Prüfe Zahlen, Namen und Daten.'
    );
    await waitFor(() => expect(restoreButton()).not.toBeInTheDocument());

    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(updated.mock.calls[0][0].prompt).toBe(
      'Prüfe Zahlen, Namen und Daten.'
    );
  });

  it('offers no restore while the prompt is the shipped one or the sub-agent is the medium’s own', async () => {
    const shipped = renderAgent('/editorial-assistant/edit/sub-spelling');

    await loaded(promptLabel, 'Prüfe Rechtschreibung und Grammatik.');
    expect(restoreButton()).not.toBeInTheDocument();
    shipped.unmount();

    renderAgent('/editorial-assistant/edit/sub-tone');

    await loaded(promptLabel, 'Achte auf den Ton.');
    expect(restoreButton()).not.toBeInTheDocument();
  });

  it('saves the AI integration and the shared prompt', async () => {
    const { user } = renderAgent('/editorial-assistant/settings');

    await loaded(sharedPromptLabel, sharedPrompt);
    expect(
      within(drawer()).getByRole('heading', {
        level: 2,
        name: 'editorialAgent.settingsTitle',
      })
    ).toBeInTheDocument();
    expect(providerPicker()).toHaveValue('');

    await pick(user, providerPicker(), /^Claude/);
    await user.click(
      screen.getByRole('button', {
        name: 'editorialAgent.restoreDefaultPrompt',
      })
    );
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(agentUpdated).toHaveBeenCalledTimes(1));
    expect(agentUpdated.mock.calls[0][0]).toStrictEqual({
      prompt: defaultSharedPrompt,
      providerId: 'claude',
    });
  });

  it('shows the stored AI integration and lets the agent fall back to the first one', async () => {
    const { user } = renderAgent('/editorial-assistant/settings', {
      providerId: 'claude',
    });

    await loaded(sharedPromptLabel, sharedPrompt);
    expect(providerPicker()).toHaveValue('Claude (claude-opus-5-5)');

    await user.clear(providerPicker());
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(agentUpdated).toHaveBeenCalledTimes(1));
    expect(agentUpdated.mock.calls[0][0]).toStrictEqual({
      prompt: sharedPrompt,
      providerId: null,
    });
  });

  it('closes the settings back to the list', async () => {
    const { user, currentPath } = renderAgent('/editorial-assistant/settings');

    await loaded(sharedPromptLabel, sharedPrompt);
    await user.click(within(drawer()).getByRole('button', { name: 'close' }));

    await drawerClosed();
    expect(currentPath()).toBe('/editorial-assistant');
  });

  it('deletes a sub-agent after a confirmation', async () => {
    const { user } = renderAgent('/editorial-assistant');

    await user.click(
      await screen.findByRole('button', { name: 'delete Tonalität' })
    );

    const dialog = screen.getByRole('dialog', {
      name: 'editorialAgent.subAgent.deleteTitle',
    });

    expect(dialog).toHaveTextContent('Tonalität');
    expect(deleted).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'delete' }));

    await waitFor(() => expect(deleted).toHaveBeenCalledTimes(1));
    expect(deleted.mock.calls[0][0]).toStrictEqual({ id: 'sub-tone' });
    await waitFor(() =>
      expect(
        screen.queryByRole('link', { name: 'Tonalität' })
      ).not.toBeInTheDocument()
    );
  });

  it.each([
    ['/editorial-assistant', /^delete Tonalität/],
    ['/editorial-assistant/rules', /^delete:.*Bund/],
  ])('says so on %s when deleting did not work', async (route, name) => {
    const { user } = renderAgent(route, { deleteError: 'Kein Zugriff' });

    await user.click(await screen.findByRole('button', { name }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'delete' })
    );

    expect(await screen.findByText(/Kein Zugriff/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('only shows a prompt to a role that may not change it', async () => {
    renderAgent('/editorial-assistant/edit/sub-facts', { session: reader });

    await loaded(nameLabel, 'Faktencheck');

    expect(
      within(drawer()).getByText('form.view.readOnly')
    ).toBeInTheDocument();
    expect(getFieldByLabel(promptLabel)).toBeDisabled();
    expect(screen.queryByTestId('saveButton')).not.toBeInTheDocument();
    expect(restoreButton()).not.toBeInTheDocument();
    expect(queryFieldByLabel(sharedPromptLabel)).not.toBeInTheDocument();
  });

  it('lists the sub-agents without controls for a role that may not change them', async () => {
    renderAgent('/editorial-assistant', { session: reader });

    expect(await activeSwitch('Tonalität')).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'delete Tonalität' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'editorialAgent.subAgent.create' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'editorialAgent.settings' })
    ).toBeInTheDocument();
  });

  it('leads from the sub-agents to the rules and back', async () => {
    const { user, currentPath } = renderAgent('/editorial-assistant');

    const rulesTab = await screen.findByRole('tab', {
      name: 'editorialAgent.rule.tab',
    });

    expect(
      screen.getByRole('tab', { name: 'editorialAgent.subAgent.tab' })
    ).toHaveAttribute('aria-selected', 'true');
    expect(rulesTab).toHaveAttribute('aria-selected', 'false');

    await user.click(rulesTab);

    expect(currentPath()).toBe('/editorial-assistant/rules');
    expect(
      screen.getByRole('tab', { name: 'editorialAgent.rule.tab' })
    ).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(rules()).toHaveLength(2));
    expect(
      screen.queryByRole('link', { name: 'Tonalität' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'editorialAgent.rule.create' })
    ).toHaveAttribute('href', '/editorial-assistant/rules/create');
  });

  it('lists the rules newest first with who added and changed them and what they came from', async () => {
    renderAgent('/editorial-assistant/rules');

    await waitFor(() => expect(rules()).toHaveLength(2));

    const [newest, oldest] = rules().map(rule => within(rule));

    expect(
      newest.getByText('Der Genderstern ist bei uns erlaubt.')
    ).toBeVisible();
    expect(newest.getByText(/^editorialAgent\.rule\.added/)).toBeVisible();
    expect(
      newest.queryByText(/^editorialAgent\.rule\.modified/)
    ).not.toBeInTheDocument();
    expect(
      newest.queryByText(/^editorialAgent\.rule\.source/)
    ).not.toBeInTheDocument();
    expect(
      await ruleSwitch('Der Genderstern ist bei uns erlaubt.')
    ).not.toBeChecked();

    expect(
      oldest.getByText('«Bund» und «BZ» muss niemand erklären.')
    ).toBeVisible();
    expect(oldest.getByText(/^editorialAgent\.rule\.added/)).toBeVisible();
    expect(oldest.getByText(/^editorialAgent\.rule\.modified/)).toBeVisible();
    expect(oldest.getByText(/^editorialAgent\.rule\.source/)).toBeVisible();
    expect(oldest.getByText('Die Abkürzung wird nicht erklärt.')).toBeVisible();
    expect(
      await ruleSwitch('«Bund» und «BZ» muss niemand erklären.')
    ).toBeChecked();
    expect(oldest.getByRole('link', { name: /^edit:/ })).toHaveAttribute(
      'href',
      '/editorial-assistant/rules/edit/rule-bund'
    );
  });

  it('says how rules come about while there are none', async () => {
    renderAgent('/editorial-assistant/rules', { rules: [] });

    expect(await screen.findByText('editorialAgent.rule.empty')).toBeVisible();
  });

  it('switches a rule off without touching its text', async () => {
    const { user } = renderAgent('/editorial-assistant/rules');

    await user.click(
      await ruleSwitch('«Bund» und «BZ» muss niemand erklären.')
    );

    await waitFor(() => expect(ruleUpdated).toHaveBeenCalledTimes(1));
    expect(ruleUpdated.mock.calls[0][0]).toStrictEqual({
      id: 'rule-bund',
      active: false,
    });
    await waitFor(async () =>
      expect(
        await ruleSwitch('«Bund» und «BZ» muss niemand erklären.')
      ).not.toBeChecked()
    );
  });

  it('adds a rule and goes back to the rules', async () => {
    const { user, currentPath } = renderAgent(
      '/editorial-assistant/rules/create'
    );

    expect(
      within(drawer()).getByRole('heading', {
        level: 2,
        name: 'editorialAgent.rule.titleCreate',
      })
    ).toBeInTheDocument();

    await user.type(
      getFieldByLabel(ruleLabel),
      'Zahlen bis zwölf schreiben wir aus.'
    );
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() => expect(ruleCreated).toHaveBeenCalledTimes(1));
    expect(ruleCreated.mock.calls[0][0]).toStrictEqual({
      text: 'Zahlen bis zwölf schreiben wir aus.',
    });
    await drawerClosed();
    expect(currentPath()).toBe('/editorial-assistant/rules');
    await waitFor(() => expect(rules()).toHaveLength(3));
    expect(
      within(rules()[0]).getByText('Zahlen bis zwölf schreiben wir aus.')
    ).toBeVisible();
  });

  it('asks for the text of a rule and refuses one that is too long', async () => {
    const { user } = renderAgent('/editorial-assistant/rules/create');

    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() =>
      expect(getFieldByLabel(ruleLabel)).toHaveAttribute('aria-invalid', 'true')
    );

    await user.click(getFieldByLabel(ruleLabel));
    await user.paste('x'.repeat(1001));
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() =>
      expect(getFieldByLabel(ruleLabel)).toHaveAttribute('aria-invalid', 'true')
    );
    expect(ruleCreated).not.toHaveBeenCalled();
  });

  it('changes a rule and closes', async () => {
    const { user, currentPath } = renderAgent(
      '/editorial-assistant/rules/edit/rule-gender'
    );

    await loaded(ruleLabel, 'Der Genderstern ist bei uns erlaubt.');
    expect(formSwitch('editorialAgent.rule.active')).not.toBeChecked();

    await user.type(getFieldByLabel(ruleLabel), ' Der Doppelpunkt auch.');
    await user.click(formSwitch('editorialAgent.rule.active'));
    await user.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() => expect(ruleUpdated).toHaveBeenCalledTimes(1));
    expect(ruleUpdated.mock.calls[0][0]).toStrictEqual({
      id: 'rule-gender',
      text: 'Der Genderstern ist bei uns erlaubt. Der Doppelpunkt auch.',
      active: true,
    });
    await drawerClosed();
    expect(currentPath()).toBe('/editorial-assistant/rules');
  });

  it('deletes a rule after a confirmation', async () => {
    const { user } = renderAgent('/editorial-assistant/rules');

    await waitFor(() => expect(rules()).toHaveLength(2));
    await user.click(
      within(rules()[1]).getByRole('button', { name: /^delete:/ })
    );

    const dialog = screen.getByRole('dialog', {
      name: 'editorialAgent.rule.deleteTitle',
    });

    expect(dialog).toHaveTextContent('«Bund» und «BZ» muss niemand erklären.');
    expect(ruleDeleted).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'delete' }));

    await waitFor(() => expect(ruleDeleted).toHaveBeenCalledTimes(1));
    expect(ruleDeleted.mock.calls[0][0]).toStrictEqual({ id: 'rule-bund' });
    await waitFor(() => expect(rules()).toHaveLength(1));
  });

  it('lists the rules without controls for a role that may not change them', async () => {
    renderAgent('/editorial-assistant/rules', { session: reader });

    await waitFor(() => expect(rules()).toHaveLength(2));

    expect(
      await ruleSwitch('Der Genderstern ist bei uns erlaubt.')
    ).toBeDisabled();
    expect(
      screen.queryByRole('link', { name: 'editorialAgent.rule.create' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^delete:/ })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^edit:/ })
    ).not.toBeInTheDocument();
  });
});
