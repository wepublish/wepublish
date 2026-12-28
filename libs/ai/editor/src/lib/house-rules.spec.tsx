import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type DecideEditorialAgentRulesMutation,
  type DecideEditorialAgentRulesMutationVariables,
  type EditorialAgentProviderFragment,
  type EditorialAgentRuleFragment,
  type EditorialHouseRuleRunFragment,
  type UpdateEditorialHouseRulesMutationVariables,
  AiProviderType,
  DecideEditorialAgentRulesDocument,
  EditorialAgentDocument,
  EditorialAgentProvidersDocument,
  EditorialHouseRuleEstimateDocument,
  EditorialHouseRuleRunStatus,
  EditorialHouseRulesDocument,
  EditorialHouseRulesSettingsDocument,
  ResumeEditorialHouseRuleRunDocument,
  StartEditorialHouseRuleRunDocument,
  StopEditorialHouseRuleRunDocument,
  UpdateEditorialHouseRulesDocument,
} from '@wepublish/editor/api';
import {
  drawerClosed,
  getFieldByLabel,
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

const rule = (
  overrides: Partial<EditorialAgentRuleFragment> = {}
): EditorialAgentRuleFragment => ({
  __typename: 'EditorialAgentRule',
  id: 'rule-own',
  createdAt: '2026-12-10T09:15:00.000Z',
  modifiedAt: '2026-12-10T09:15:00.000Z',
  text: '«Bund» muss niemand erklären.',
  active: true,
  proposed: false,
  seenInArticles: null,
  readArticles: null,
  examples: [],
  sourceSubAgentName: null,
  sourceQuote: null,
  sourceMessage: null,
  createdBy: null,
  createdByApiToken: null,
  modifiedBy: null,
  modifiedByApiToken: null,
  ...overrides,
});

const colon = rule({
  id: 'rule-colon',
  text: 'Gegendert wird mit Doppelpunkt.',
  active: false,
  proposed: true,
  seenInArticles: 132,
  readArticles: 480,
  examples: ['Leser:innen', 'Autor:innen'],
});
const numbers = rule({
  id: 'rule-numbers',
  text: 'Zahlen bis zwölf werden ausgeschrieben.',
  active: false,
  proposed: true,
  seenInArticles: 210,
  readArticles: 480,
});

const houseRuleRun = (
  overrides: Partial<EditorialHouseRuleRunFragment> = {}
): EditorialHouseRuleRunFragment => ({
  __typename: 'EditorialHouseRuleRun',
  id: 'run-1',
  createdAt: '2026-12-27T10:00:00.000Z',
  finishedAt: '2026-12-27T10:20:00.000Z',
  status: EditorialHouseRuleRunStatus.Completed,
  error: null,
  model: 'small-model',
  articleCount: 480,
  processedArticles: 480,
  skippedArticles: 0,
  ...overrides,
});

const cheap: EditorialAgentProviderFragment = {
  __typename: 'EditorialAgentProvider',
  id: 'cheap',
  name: 'We.Assist',
  type: AiProviderType.WeAssist,
  model: 'small-model',
  configured: true,
};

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

const started = vi.fn<() => void>();
const estimated = vi.fn<() => void>();
const decided =
  vi.fn<(variables: DecideEditorialAgentRulesMutationVariables) => void>();
const updated =
  vi.fn<(variables: UpdateEditorialHouseRulesMutationVariables) => void>();
const stopped = vi.fn();
const resumed = vi.fn();

type Stored = {
  rules: EditorialAgentRuleFragment[];
  run: EditorialHouseRuleRunFragment | null;
  providers: EditorialAgentProviderFragment[];
  articleCount: number;
};

const always = Number.POSITIVE_INFINITY;

const mocksFor = (stored: Stored): MockLink.MockedResponse[] =>
  [
    {
      request: { query: EditorialAgentDocument, variables: {} },
      maxUsageCount: always,
      result: () => ({
        data: {
          __typename: 'Query',
          editorialAgent: {
            __typename: 'EditorialAgent',
            id: 'agent',
            name: 'Redigier-Assistent',
            prompt: 'Prompt',
            defaultPrompt: 'Prompt',
            providerId: null,
            subAgents: [],
            rules: stored.rules,
          },
        },
      }),
    },
    {
      request: { query: EditorialAgentProvidersDocument, variables: {} },
      maxUsageCount: always,
      result: () => ({
        data: {
          __typename: 'Query',
          editorialAgentProviders: stored.providers,
        },
      }),
    },
    {
      request: { query: EditorialHouseRulesSettingsDocument, variables: {} },
      maxUsageCount: always,
      result: () => ({
        data: {
          __typename: 'Query',
          editorialHouseRules: {
            __typename: 'EditorialHouseRules',
            id: 'house',
            prompt: 'Finde Hausregeln.',
            defaultPrompt: 'Finde Hausregeln.',
            providerId: null,
          },
          editorialAgentProviders: stored.providers,
        },
      }),
    },
    {
      request: { query: EditorialHouseRulesDocument, variables: {} },
      maxUsageCount: always,
      result: () => ({
        data: {
          __typename: 'Query',
          editorialHouseRules: {
            __typename: 'EditorialHouseRules',
            id: 'house',
            name: 'Hausregel-Assistent',
            prompt: 'Finde Hausregeln.',
            defaultPrompt: 'Finde Hausregeln.',
            providerId: null,
            latestRun: stored.run,
          },
        },
      }),
    },
    {
      request: {
        query: EditorialHouseRuleEstimateDocument,
        variables: () => true,
      },
      maxUsageCount: always,
      result: () => {
        estimated();

        const articleCount = Math.min(stored.articleCount, 200);

        return {
          data: {
            __typename: 'Query',
            editorialHouseRuleEstimate: {
              __typename: 'EditorialHouseRuleEstimate',
              articleCount,
              publishedCount: stored.articleCount,
              since: '2025-01-07T10:00:00.000Z',
              requestCount: Math.ceil(articleCount / 12) + 1,
              inputTokens: articleCount * 1000,
            },
          },
        };
      },
    },
    {
      request: {
        query: StartEditorialHouseRuleRunDocument,
        variables: () => true,
      },
      maxUsageCount: always,
      result: () => {
        started();
        stored.run = houseRuleRun({
          status: EditorialHouseRuleRunStatus.Running,
          finishedAt: null,
          processedArticles: 0,
        });

        return {
          data: {
            __typename: 'Mutation',
            startEditorialHouseRuleRun: stored.run,
          },
        };
      },
    },
    {
      request: {
        query: StopEditorialHouseRuleRunDocument,
        variables: () => true,
      },
      result: (variables: { id: string }) => {
        stopped(variables);
        stored.run = {
          ...houseRuleRun(stored.run ?? {}),
          status: EditorialHouseRuleRunStatus.Stopped,
        };

        return {
          data: {
            __typename: 'Mutation',
            stopEditorialHouseRuleRun: stored.run,
          },
        };
      },
    },
    {
      request: {
        query: ResumeEditorialHouseRuleRunDocument,
        variables: () => true,
      },
      result: (variables: { id: string }) => {
        resumed(variables);
        stored.run = {
          ...houseRuleRun(stored.run ?? {}),
          status: EditorialHouseRuleRunStatus.Running,
          error: null,
        };

        return {
          data: {
            __typename: 'Mutation',
            resumeEditorialHouseRuleRun: stored.run,
          },
        };
      },
    },
    {
      request: {
        query: DecideEditorialAgentRulesDocument,
        variables: () => true,
      },
      maxUsageCount: always,
      result: ({ ids, accept }: DecideEditorialAgentRulesMutationVariables) => {
        decided({ ids, accept });
        stored.rules = stored.rules.map(candidate =>
          [ids].flat().includes(candidate.id) ?
            { ...candidate, proposed: false, active: accept }
          : candidate
        );

        const data: DecideEditorialAgentRulesMutation = {
          __typename: 'Mutation',
          decideEditorialAgentRules: stored.rules.filter(({ id }) =>
            [ids].flat().includes(id)
          ),
        };

        return { data };
      },
    },
    {
      request: {
        query: UpdateEditorialHouseRulesDocument,
        variables: () => true,
      },
      result: (variables: UpdateEditorialHouseRulesMutationVariables) => {
        updated(variables);

        return {
          data: {
            __typename: 'Mutation',
            updateEditorialHouseRules: {
              __typename: 'EditorialHouseRules',
              id: 'house',
              prompt: variables.prompt,
              providerId: variables.providerId ?? null,
            },
          },
        };
      },
    },
  ] as MockLink.MockedResponse[];

const renderRules = ({
  route = '/editorial-assistant/rules',
  session = editor,
  ...overrides
}: Partial<Stored> & {
  route?: string;
  session?: AuthContextState;
} = {}) => {
  const stored: Stored = {
    rules: [rule()],
    run: null,
    providers: [cheap],
    articleCount: 1240,
    ...overrides,
  };

  return {
    stored,
    ...renderFormRoutes(
      {
        '/editorial-assistant': <EditorialAgentList />,
        '/editorial-assistant/rules': <EditorialAgentList />,
        '/editorial-assistant/rules/settings': <EditorialAgentList />,
        '/editorial-assistant/rules/edit/:id': <EditorialAgentList />,
      },
      {
        route,
        mocks: mocksFor(stored),
        wrapper: ({ children }: { children: ReactNode }) => (
          <AuthContext.Provider value={session}>
            {children}
          </AuthContext.Provider>
        ),
      }
    ),
  };
};

const key = (name: string) => `editorialAgent.houseRules.${name}`;
const button = (name: string) =>
  screen.findByRole('button', { name: key(name) });
const suggestions = () =>
  screen.queryByRole('list', { name: key('proposals') });
const ownRules = () =>
  within(screen.getByRole('list', { name: 'editorialAgent.rule.title' }));

beforeEach(() => {
  localStorage.clear();
  for (const spy of [started, estimated, decided, updated, stopped, resumed]) {
    spy.mockClear();
  }
});

describe('house rules', () => {
  describe('the first time', () => {
    it('are offered on the page of the assistants, but never read by themselves', async () => {
      const { user, currentPath } = renderRules({
        route: '/editorial-assistant',
      });

      expect(await screen.findByText(key('hintNever'))).toBeVisible();
      await user.click(screen.getByRole('link', { name: key('hintOpen') }));

      expect(currentPath()).toBe('/editorial-assistant/rules');
      expect(await button('find')).toBeEnabled();
      expect(started).not.toHaveBeenCalled();
      expect(estimated).not.toHaveBeenCalled();
    });

    it('say what is read and what it takes before anything is sent', async () => {
      const { user } = renderRules();

      await user.click(await button('find'));
      const dialog = within(
        await screen.findByRole('dialog', { name: key('dialogTitle') })
      );

      expect(await dialog.findByText(key('readsSelection'))).toBeVisible();
      expect(dialog.getByText(key('readsSelectionInfo'))).toBeVisible();
      expect(dialog.getByText(key('estimate'))).toBeVisible();
      expect(started).not.toHaveBeenCalled();

      await user.click(dialog.getByRole('button', { name: key('start') }));

      await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
      expect(await screen.findByRole('progressbar')).toBeVisible();
    });

    it('come from every article of a small archive', async () => {
      const { user } = renderRules({ articleCount: 24 });

      await user.click(await button('find'));

      expect(await screen.findByText(key('readsAll'))).toBeVisible();
      expect(
        screen.queryByText(key('readsSelectionInfo'))
      ).not.toBeInTheDocument();
    });

    it('cannot be looked for without articles', async () => {
      const { user } = renderRules({ articleCount: 0 });

      await user.click(await button('find'));

      expect(await screen.findByText(key('readsNothing'))).toBeVisible();
      expect(await button('start')).toBeDisabled();
    });

    it('need an AI integration', async () => {
      renderRules({ providers: [{ ...cheap, configured: false }] });

      await waitFor(async () => expect(await button('find')).toBeDisabled());
    });
  });

  describe('while they are read', () => {
    const running = houseRuleRun({
      status: EditorialHouseRuleRunStatus.Running,
      finishedAt: null,
      processedArticles: 120,
    });

    it('show how far it is, and can be stopped', async () => {
      const { user } = renderRules({ run: running });

      expect(await screen.findByRole('progressbar')).toHaveAttribute(
        'aria-valuenow',
        '25'
      );
      expect(screen.getByText(key('progress'))).toBeVisible();

      await user.click(await button('stop'));

      await waitFor(() => expect(stopped).toHaveBeenCalled());
      expect(await screen.findByText(key('stopped'))).toBeVisible();
      expect(await button('resume')).toBeEnabled();
    });

    it('bring the suggestions in when it is done', async () => {
      const { stored } = renderRules({ run: running });

      await screen.findByRole('progressbar');
      stored.run = houseRuleRun();
      stored.rules = [rule(), colon];

      expect(
        await screen.findByText(colon.text, {}, { timeout: 5000 })
      ).toBeVisible();
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
  });

  it('go on where they broke off', async () => {
    const { user } = renderRules({
      run: houseRuleRun({
        status: EditorialHouseRuleRunStatus.Failed,
        processedArticles: 120,
        error: 'no credit left',
      }),
    });

    expect(await screen.findByText(/no credit left/)).toBeVisible();
    await user.click(await button('resume'));

    await waitFor(() => expect(resumed).toHaveBeenCalledWith({ id: 'run-1' }));
    expect(await screen.findByRole('progressbar')).toBeVisible();
  });

  it('are read again only by hand, and say when that was last', async () => {
    renderRules({ run: houseRuleRun({ skippedArticles: 12 }) });

    expect(await screen.findByText(key('last'))).toBeVisible();
    expect(screen.getByText(key('skipped'))).toBeVisible();
    expect(await button('findAgain')).toBeEnabled();
  });

  describe('suggestions', () => {
    const withSuggestions = {
      run: houseRuleRun(),
      rules: [rule(), colon, numbers],
    };

    it('stand apart from the rules, the most common one first, with their evidence', async () => {
      renderRules(withSuggestions);

      await waitFor(() => expect(suggestions()).toBeVisible());
      const items = within(suggestions() as HTMLElement).getAllByRole(
        'listitem'
      );

      expect(items.map(item => item.textContent)).toEqual([
        expect.stringContaining(numbers.text),
        expect.stringContaining(colon.text),
      ]);
      expect(within(items[1]).getByText(key('seenIn'))).toBeVisible();
      expect(within(items[1]).getByText('Leser:innen')).toBeVisible();
      expect(ownRules().getAllByRole('listitem')).toHaveLength(1);
    });

    it('are taken over one by one', async () => {
      const { user } = renderRules(withSuggestions);

      await user.click(
        await screen.findByRole('button', {
          name: `${key('accept')}: ${colon.text}`,
        })
      );

      await waitFor(() =>
        expect(decided).toHaveBeenCalledWith({
          ids: ['rule-colon'],
          accept: true,
        })
      );
      await waitFor(() =>
        expect(ownRules().getByText(colon.text)).toBeVisible()
      );
      expect(
        ownRules().getByRole('switch', { name: new RegExp(colon.text) })
      ).toBeChecked();
    });

    it('are declined', async () => {
      const { user } = renderRules(withSuggestions);

      await user.click(
        await screen.findByRole('button', {
          name: `${key('decline')}: ${colon.text}`,
        })
      );

      await waitFor(() =>
        expect(decided).toHaveBeenCalledWith({
          ids: ['rule-colon'],
          accept: false,
        })
      );
    });

    it('are taken over all at once', async () => {
      const { user } = renderRules(withSuggestions);

      await user.click(await button('acceptAll'));

      await waitFor(() =>
        expect(decided).toHaveBeenCalledWith({
          ids: ['rule-numbers', 'rule-colon'],
          accept: true,
        })
      );
      await waitFor(() => expect(suggestions()).not.toBeInTheDocument());
    });

    it('open for editing as a rule that will apply', async () => {
      renderRules({
        ...withSuggestions,
        route: '/editorial-assistant/rules/edit/rule-colon',
      });

      await waitFor(() =>
        expect(getFieldByLabel('editorialAgent.rule.text*')).toHaveValue(
          colon.text
        )
      );
      expect(
        screen.getByRole('switch', {
          name: /^editorialAgent\.rule\.active(?!:)/,
          hidden: false,
        })
      ).toBeChecked();
    });

    it('are announced on the page of the assistants', async () => {
      renderRules({ ...withSuggestions, route: '/editorial-assistant' });

      expect(await screen.findByText(key('hintProposals'))).toBeVisible();
      expect(screen.queryByText(key('hintNever'))).not.toBeInTheDocument();
    });
  });

  it('have a prompt and an AI integration of their own', async () => {
    const { user, currentPath } = renderRules({
      route: '/editorial-assistant/rules/settings',
    });

    await waitFor(() =>
      expect(getFieldByLabel(`${key('prompt')}*`)).toHaveValue(
        'Finde Hausregeln.'
      )
    );
    await user.type(getFieldByLabel(`${key('prompt')}*`), ' Kurz.');
    await user.click(
      screen.getByRole('combobox', { name: new RegExp(key('provider')) })
    );
    await user.click(await screen.findByRole('option', { name: /We\.Assist/ }));
    await user.click(screen.getByTestId('saveButton'));

    await waitFor(() =>
      expect(updated).toHaveBeenCalledWith({
        prompt: 'Finde Hausregeln. Kurz.',
        providerId: 'cheap',
      })
    );
    await user.click(screen.getByRole('button', { name: 'close' }));
    await drawerClosed();
    expect(currentPath()).toBe('/editorial-assistant/rules');
  });

  it('can be seen but not touched by a role that may not change them', async () => {
    renderRules({
      session: reader,
      run: houseRuleRun(),
      rules: [rule(), colon],
    });

    await waitFor(() => expect(suggestions()).toBeVisible());
    for (const name of ['findAgain', 'acceptAll', 'accept', 'decline']) {
      expect(
        screen.queryByRole('button', { name: new RegExp(`${key(name)}$`) })
      ).not.toBeInTheDocument();
    }
  });
});
