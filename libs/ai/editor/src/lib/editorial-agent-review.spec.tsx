import type { MockLink } from '@apollo/client/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import {
  type CreateEditorialAgentRuleMutation,
  type CreateEditorialAgentRuleMutationVariables,
  type DraftEditorialAgentChangeMutation,
  type DraftEditorialAgentChangeMutationVariables,
  type EditorialAgentRunFragment,
  type LatestEditorialAgentRunQuery,
  type ResolveEditorialAgentFindingMutation,
  type ResolveEditorialAgentFindingMutationVariables,
  type StartEditorialAgentRunMutation,
  type StartEditorialAgentRunMutationVariables,
  CreateEditorialAgentRuleDocument,
  DraftEditorialAgentChangeDocument,
  EditorialAgentFindingSeverity,
  EditorialAgentRunStatus,
  LatestEditorialAgentRunDocument,
  ResolveEditorialAgentFindingDocument,
  StartEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import { renderEditorForm } from '@wepublish/form/editor/testing';
import {
  type Permission,
  CanGetAISettings,
  CanGetArticle,
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import {
  type AuthContextState,
  AuthContext,
  BlockAnnotationBadge,
  useBlockAnnotation,
} from '@wepublish/ui/editor';

import { useState } from 'react';

import { EditorialAgentAnnotations } from './editorial-agent-annotations';
import { EditorialAgentButton } from './editorial-agent-button';
import { EditorialAgentPanel } from './editorial-agent-panel';
import { FindingCard } from './finding-card';
import { FindingFilterControls } from './finding-filter';
import { useEditorialAgentReview } from './use-editorial-agent-review';

type SubAgentRun = EditorialAgentRunFragment['subAgentRuns'][number];
type Finding = SubAgentRun['findings'][number];

const typo: Finding = {
  __typename: 'EditorialAgentFinding',
  id: 'finding-typo',
  severity: EditorialAgentFindingSeverity.Warning,
  relevance: 60,
  blockIndex: 1,
  quote: 'zurük',
  message: 'Tippfehler im zweiten Absatz.',
  suggestion: 'zurück',
  replacement: 'zurück',
  resolvedAt: null,
};

const source: Finding = {
  __typename: 'EditorialAgentFinding',
  id: 'finding-source',
  severity: EditorialAgentFindingSeverity.Critical,
  relevance: 90,
  blockIndex: 2,
  quote: 'laut Insidern',
  message: 'Die Quelle der Zahl fehlt.',
  suggestion: null,
  replacement: null,
  resolvedAt: null,
};

const overall: Finding = {
  __typename: 'EditorialAgentFinding',
  id: 'finding-overall',
  severity: EditorialAgentFindingSeverity.Info,
  relevance: 30,
  blockIndex: null,
  quote: null,
  message: 'Der Text ist sehr lang.',
  suggestion: 'Den Mittelteil kürzen.',
  replacement: null,
  resolvedAt: null,
};

const subAgentRun = (overrides: Partial<SubAgentRun>): SubAgentRun => ({
  __typename: 'EditorialSubAgentRun',
  id: 'sub-run',
  subAgentId: 'sub',
  name: 'Rechtschreibung',
  status: EditorialAgentRunStatus.Completed,
  summary: null,
  error: null,
  model: 'claude-opus-5-5',
  findings: [],
  ...overrides,
});

const completedRun: EditorialAgentRunFragment = {
  __typename: 'EditorialAgentRun',
  id: 'run-1',
  createdAt: '2026-12-15T12:00:00.000Z',
  finishedAt: '2026-12-15T12:01:00.000Z',
  status: EditorialAgentRunStatus.Completed,
  articleId: 'article-1',
  articleRevisionId: 'revision-1',
  summary: 'Du steigst stark ein. Belege noch die Zahl.',
  subAgentRuns: [
    subAgentRun({
      id: 'sub-run-spelling',
      name: 'Rechtschreibung',
      summary: 'Ein Tippfehler, sonst sauber.',
      findings: [typo],
    }),
    subAgentRun({
      id: 'sub-run-facts',
      name: 'Faktencheck',
      findings: [source, overall],
    }),
    subAgentRun({ id: 'sub-run-style', name: 'Stil', findings: [] }),
    subAgentRun({
      id: 'sub-run-press',
      name: 'Presserat',
      status: EditorialAgentRunStatus.Failed,
      error: 'We.Assist antwortet nicht (429).',
    }),
  ],
};

const runningRun: EditorialAgentRunFragment = {
  __typename: 'EditorialAgentRun',
  id: 'run-2',
  createdAt: '2026-12-15T13:00:00.000Z',
  finishedAt: null,
  status: EditorialAgentRunStatus.Running,
  articleId: 'article-1',
  articleRevisionId: 'revision-1',
  summary: null,
  subAgentRuns: [
    subAgentRun({
      id: 'sub-run-2-spelling',
      name: 'Rechtschreibung',
      findings: [{ ...typo, id: 'finding-typo-2' }],
    }),
    subAgentRun({
      id: 'sub-run-2-facts',
      name: 'Faktencheck',
      status: EditorialAgentRunStatus.Running,
    }),
  ],
};

const finishedSecondRun: EditorialAgentRunFragment = {
  ...runningRun,
  status: EditorialAgentRunStatus.Completed,
  finishedAt: '2026-12-15T13:01:00.000Z',
  summary: 'Ein runder Text.',
  subAgentRuns: runningRun.subAgentRuns.map(subAgent => ({
    ...subAgent,
    status: EditorialAgentRunStatus.Completed,
  })),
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

const latestRequests = vi.fn();
const started =
  vi.fn<(variables: StartEditorialAgentRunMutationVariables) => void>();
const resolved =
  vi.fn<(variables: ResolveEditorialAgentFindingMutationVariables) => void>();
const ruled =
  vi.fn<(variables: CreateEditorialAgentRuleMutationVariables) => void>();
const drafted =
  vi.fn<(variables: DraftEditorialAgentChangeMutationVariables) => void>();
const save = vi.fn<() => Promise<boolean>>();
const scrolledTo = vi.fn<(mark: Element) => void>();

const blockTexts: Record<string, string> = {
  title: 'Bern spart',
  first: 'Die Stadt geht zurük.',
  second: 'Das kostet laut Insidern viel.',
};

type Change = Omit<
  DraftEditorialAgentChangeMutation['draftEditorialAgentChange'],
  '__typename' | 'edits'
> & { edits: { block: number; original: string; replacement: string }[] };

type Stored = {
  run: EditorialAgentRunFragment | null;
  startError?: string;
  latestDelay?: number;
  change?: Change | Error;
};

const findingsOf = (run: EditorialAgentRunFragment | null) =>
  (run?.subAgentRuns ?? []).flatMap(({ findings }) => findings);

const mocksFor = (stored: Stored): MockLink.MockedResponse[] => [
  {
    request: {
      query: LatestEditorialAgentRunDocument,
      variables: { articleId: 'article-1' },
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    delay: stored.latestDelay,
    result: () => {
      latestRequests();

      const data: LatestEditorialAgentRunQuery = {
        __typename: 'Query',
        latestEditorialAgentRun: stored.run,
      };

      return { data };
    },
  },
  {
    request: { query: StartEditorialAgentRunDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: StartEditorialAgentRunMutationVariables) => {
      started(JSON.parse(JSON.stringify(variables)));

      if (stored.startError) {
        return { errors: [{ message: stored.startError }] };
      }

      stored.run = runningRun;

      const data: StartEditorialAgentRunMutation = {
        __typename: 'Mutation',
        startEditorialAgentRun: runningRun,
      };

      return { data };
    },
  } as MockLink.MockedResponse,
  {
    request: {
      query: ResolveEditorialAgentFindingDocument,
      variables: () => true,
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: ResolveEditorialAgentFindingMutationVariables) => {
      resolved(JSON.parse(JSON.stringify(variables)));

      const finding = findingsOf(stored.run).find(
        ({ id }) => id === variables.id
      );
      const data: ResolveEditorialAgentFindingMutation = {
        __typename: 'Mutation',
        resolveEditorialAgentFinding: {
          ...(finding ?? typo),
          resolvedAt: variables.resolved ? '2026-12-15T12:05:00.000Z' : null,
        },
      };

      return { data };
    },
  },
  {
    request: { query: CreateEditorialAgentRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: CreateEditorialAgentRuleMutationVariables) => {
      ruled(JSON.parse(JSON.stringify(variables)));

      const data: CreateEditorialAgentRuleMutation = {
        __typename: 'Mutation',
        createEditorialAgentRule: {
          __typename: 'EditorialAgentRule',
          id: 'rule-1',
          createdAt: '2026-12-15T12:06:00.000Z',
          modifiedAt: '2026-12-15T12:06:00.000Z',
          text: variables.text,
          active: true,
          sourceSubAgentName: 'Faktencheck',
          sourceQuote: 'laut Insidern',
          sourceMessage: 'Die Quelle der Zahl fehlt.',
          createdBy: null,
          createdByApiToken: null,
          modifiedBy: null,
          modifiedByApiToken: null,
        },
      };

      return { data };
    },
  } as MockLink.MockedResponse,
  {
    request: {
      query: DraftEditorialAgentChangeDocument,
      variables: () => true,
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    delay: 30,
    result: (variables: DraftEditorialAgentChangeMutationVariables) => {
      drafted(JSON.parse(JSON.stringify(variables)));

      if (stored.change instanceof Error) {
        return { errors: [{ message: stored.change.message }] };
      }

      const { edits, note } = stored.change ?? { edits: [], note: null };
      const data: DraftEditorialAgentChangeMutation = {
        __typename: 'Mutation',
        draftEditorialAgentChange: {
          __typename: 'EditorialAgentChange',
          edits: edits.map(edit => ({
            __typename: 'EditorialAgentEdit',
            ...edit,
          })),
          note,
        },
      };

      return { data };
    },
  } as MockLink.MockedResponse,
];

function Block({
  blockKey,
  disabled,
}: {
  blockKey: string;
  disabled: boolean;
}) {
  const annotation = useBlockAnnotation(blockKey);

  return (
    <div
      data-block-key={blockKey}
      data-testid={`block-${blockKey}`}
    >
      {annotation && <BlockAnnotationBadge annotation={annotation} />}
      <textarea
        aria-label={`text-${blockKey}`}
        defaultValue={blockTexts[blockKey.replace('-saved', '')] ?? ''}
        disabled={disabled}
      />
    </div>
  );
}

type HarnessProps = {
  revisionId?: string;
  hasChanged?: boolean;
  blockKeys?: string[];
  readOnly?: boolean;
};

function Harness({
  revisionId = 'revision-1',
  hasChanged: initiallyChanged = false,
  blockKeys: initialBlockKeys = ['title', 'first', 'second'],
  readOnly = false,
}: HarnessProps) {
  const [{ hasChanged, blockKeys }, setArticle] = useState({
    hasChanged: initiallyChanged,
    blockKeys: initialBlockKeys,
  });
  const review = useEditorialAgentReview({
    articleId: 'article-1',
    revisionId,
    hasChanged,
    blockKeys,
    readOnly,
    save,
    pollInterval: 20,
  });

  return (
    <>
      <button
        type="button"
        data-testid="moveBlocks"
        onClick={() =>
          setArticle({
            hasChanged: true,
            blockKeys: ['first', 'new', 'title', 'second'],
          })
        }
      />
      <button
        type="button"
        data-testid="saveArticle"
        onClick={() =>
          setArticle({
            hasChanged: false,
            blockKeys: blockKeys.map(blockKey => `${blockKey}-saved`),
          })
        }
      />
      <span data-testid="loaded">{String(!review.loading)}</span>
      <EditorialAgentButton review={review} />
      <EditorialAgentAnnotations review={review}>
        {blockKeys.map(blockKey => (
          <Block
            key={blockKey}
            blockKey={blockKey}
            disabled={readOnly}
          />
        ))}
      </EditorialAgentAnnotations>
      <EditorialAgentPanel review={review} />
    </>
  );
}

const renderReview = ({
  permissions = [CanGetArticle, CanRunEditorialAgent],
  run = completedRun,
  startError,
  latestDelay,
  change,
  ...props
}: HarnessProps &
  Partial<Stored> & {
    permissions?: Permission[];
  } = {}) => {
  const stored: Stored = { run, startError, latestDelay, change };
  const result = renderEditorForm(
    <AuthContext.Provider value={sessionWith(permissions)}>
      <Harness {...props} />
    </AuthContext.Provider>,
    { mocks: mocksFor(stored) }
  );

  return { ...result, stored };
};

const button = (name: string | RegExp = /^editorialAgent\.button/) =>
  screen.findByRole('button', { name });

const panel = () =>
  document.querySelector<HTMLElement>('.MuiDrawer-paper') as HTMLElement;

const shownMessages = () =>
  [...panel().querySelectorAll('article')].map(
    card => card.querySelector('[data-finding-message]')?.textContent
  );

const relevanceSlider = (drawer: ReturnType<typeof within>) =>
  drawer.getByRole('slider', { name: 'editorialAgent.review.relevanceFrom' });

const marks = () => [
  ...document.querySelectorAll<HTMLElement>('[data-block-text-mark]'),
];

const textOf = (blockKey: string) =>
  screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: `text-${blockKey}`,
    hidden: true,
  });

const cardOf = (drawer: ReturnType<typeof within>, message: string) =>
  within(drawer.getByText(message).closest('article') as HTMLElement);

const withFindings = (...findings: Finding[]): EditorialAgentRunFragment => ({
  ...completedRun,
  subAgentRuns: [
    subAgentRun({ id: 'sub-run-facts', name: 'Faktencheck', findings }),
  ],
});

const wideScreen = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    query =>
      ({
        matches: query.includes('min-width'),
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList
  );

const reviewedButton = 'editorialAgent.button, editorialAgent.review.openCount';

const openPanel = async (
  user: UserEvent,
  name: string | RegExp = reviewedButton
) => {
  await user.click(await button(name));
  await waitFor(() => expect(panel()).toBeInTheDocument());

  return within(panel());
};

const marker = (blockKey: string) =>
  within(screen.getByTestId(`block-${blockKey}`)).queryByRole('button', {
    name: 'editorialAgent.review.blockLabel',
    hidden: true,
  });

beforeEach(() => {
  latestRequests.mockClear();
  started.mockClear();
  resolved.mockClear();
  ruled.mockClear();
  drafted.mockClear();
  scrolledTo.mockClear();
  save.mockReset();
  save.mockResolvedValue(true);
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    if (this.hasAttribute('data-block-text-mark')) {
      scrolledTo(this);
    }
  };
  Range.prototype.getClientRects = function getClientRects(this: Range) {
    return [
      {
        top: 40,
        left: 10 * this.startOffset,
        width: 8 * this.toString().length,
        height: 20,
      },
    ] as unknown as DOMRectList;
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('style');
});

describe('editorial agent review', () => {
  it.each([
    EditorialAgentButton,
    EditorialAgentPanel,
    EditorialAgentAnnotations,
    FindingCard,
    FindingFilterControls,
  ])('is memoised by the React Compiler (%o)', component => {
    expect(component.toString()).toMatch(/\$\[\d+\]/);
  });

  it('counts the open findings the filter shows on the button', async () => {
    renderReview();

    const reviewButton = await button(reviewedButton);

    expect(
      reviewButton.closest('.MuiBadge-root')?.querySelector('.MuiBadge-badge')
    ).toHaveTextContent('2');
  });

  it('shows no count for an article that was never reviewed', async () => {
    renderReview({ run: null });

    const reviewButton = await button('editorialAgent.button');

    await waitFor(() => expect(latestRequests).toHaveBeenCalled());
    expect(
      reviewButton.closest('.MuiBadge-root')?.querySelector('.MuiBadge-badge')
    ).toHaveClass('MuiBadge-invisible');
  });

  it('is hidden from a role that may not run it, and asks the API nothing', async () => {
    renderReview({ permissions: [CanGetArticle] });

    await waitFor(() =>
      expect(screen.getByTestId('block-first')).toBeInTheDocument()
    );
    expect(
      screen.queryByRole('button', { name: /^editorialAgent\.button/ })
    ).not.toBeInTheDocument();
    expect(latestRequests).not.toHaveBeenCalled();
  });

  it('marks the blocks that have open findings and shows them on the spot', async () => {
    const { user } = renderReview();

    await waitFor(() => expect(marker('first')).toBeInTheDocument());

    expect(marker('title')).not.toBeInTheDocument();
    expect(marker('first')).toHaveTextContent('1');
    expect(marker('first')).toHaveAttribute('data-tone', 'warning');
    expect(marker('second')).toHaveAttribute('data-tone', 'error');

    await user.click(marker('first') as HTMLElement);

    const popover = within(
      screen.getByRole('dialog', { name: 'editorialAgent.review.blockLabel' })
    );

    expect(popover.getByText('Tippfehler im zweiten Absatz.')).toBeVisible();
    expect(popover.getByText('zurük')).toBeVisible();
    expect(popover.getByText('zurück')).toBeVisible();
    expect(popover.getByText('Rechtschreibung')).toBeVisible();
    expect(popover.getByText('editorialAgent.severity.warning')).toBeVisible();
    expect(
      popover.queryByText('Die Quelle der Zahl fehlt.')
    ).not.toBeInTheDocument();
  });

  it('waits for the last review before it offers to review', async () => {
    const { user } = renderReview({ latestDelay: 150 });
    const drawer = await openPanel(user, 'editorialAgent.button');

    expect(
      drawer.getByRole('button', { name: 'editorialAgent.review.start' })
    ).toBeDisabled();
    expect(
      drawer.queryByText('editorialAgent.review.empty')
    ).not.toBeInTheDocument();
    expect(await drawer.findByText('Die Quelle der Zahl fehlt.')).toBeVisible();
    expect(started).not.toHaveBeenCalled();
  });

  it('opens with the feedback to the author and the most relevant half, sorted by relevance', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    expect(
      drawer.getByRole('heading', { level: 2, name: 'editorialAgent.title' })
    ).toBeInTheDocument();
    expect(
      within(
        drawer.getByRole('region', { name: 'editorialAgent.review.feedback' })
      ).getByText('Du steigst stark ein. Belege noch die Zahl.')
    ).toBeVisible();
    expect(shownMessages()).toEqual([
      'Die Quelle der Zahl fehlt.',
      'Tippfehler im zweiten Absatz.',
    ]);
    expect(drawer.getByText('editorialAgent.review.shown')).toBeVisible();

    const card = cardOf(drawer, 'Die Quelle der Zahl fehlt.');

    expect(card.getByText('Faktencheck')).toBeVisible();
    expect(card.getByText('editorialAgent.review.relevance')).toBeVisible();
    expect(card.getByText('editorialAgent.severity.error')).toBeVisible();
    expect(started).not.toHaveBeenCalled();
  });

  it('shows less relevant findings when the filter is lowered, in the text as well', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    expect(relevanceSlider(drawer)).toHaveValue('50');

    fireEvent.change(relevanceSlider(drawer), { target: { value: '0' } });

    expect(shownMessages()).toEqual([
      'Die Quelle der Zahl fehlt.',
      'Tippfehler im zweiten Absatz.',
      'Der Text ist sehr lang.',
    ]);
    expect(drawer.getByText('editorialAgent.review.wholeText')).toBeVisible();

    fireEvent.change(relevanceSlider(drawer), { target: { value: '80' } });

    expect(shownMessages()).toEqual(['Die Quelle der Zahl fehlt.']);
    expect(marker('first')).not.toBeInTheDocument();
    expect(marker('second')).toBeInTheDocument();
    expect(
      document.querySelector('.MuiBadge-badge:not(.MuiBadge-invisible)')
    ).toHaveTextContent('1');

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.showAll' })
    );

    expect(shownMessages()).toHaveLength(3);
    expect(
      drawer.queryByRole('button', { name: 'editorialAgent.review.showAll' })
    ).not.toBeInTheDocument();
  });

  it('narrows the list down to the chosen sub-agents', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);
    const filter = within(
      drawer.getByRole('group', { name: 'editorialAgent.review.filter' })
    );
    const subAgents = filter.getByRole('combobox', {
      name: 'editorialAgent.review.filterSubAgents',
    });
    const choose = async (name: RegExp) =>
      user.click(await screen.findByRole('option', { name }));

    await user.click(subAgents);

    expect(
      screen.getAllByRole('option').map(option => option.textContent)
    ).toEqual(['Rechtschreibung (1)', 'Faktencheck (1)']);

    await choose(/^Rechtschreibung/);

    expect(shownMessages()).toEqual(['Tippfehler im zweiten Absatz.']);

    await choose(/^Faktencheck/);

    expect(shownMessages()).toHaveLength(2);

    await choose(/^Rechtschreibung/);

    expect(shownMessages()).toEqual(['Die Quelle der Zahl fehlt.']);

    await choose(/^Faktencheck/);

    expect(shownMessages()).toHaveLength(2);
  });

  it('says so when the filter hides everything', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    fireEvent.change(relevanceSlider(drawer), { target: { value: '100' } });

    expect(shownMessages()).toEqual([]);
    expect(
      drawer.getByText('editorialAgent.review.nothingShown')
    ).toBeVisible();
  });

  it('needs no filter for a review without findings', async () => {
    const { user } = renderReview({ run: withFindings() });
    const drawer = await openPanel(user, 'editorialAgent.button');

    expect(
      await drawer.findByText('editorialAgent.review.noFindings')
    ).toBeVisible();
    expect(drawer.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('keeps what every sub-agent thinks of the text at hand', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.opinions' })
    );

    const opinions = within(
      drawer.getByRole('region', { name: 'editorialAgent.review.opinions' })
    );

    expect(
      await opinions.findByText('Ein Tippfehler, sonst sauber.')
    ).toBeInTheDocument();
    expect(opinions.getByText('Rechtschreibung')).toBeInTheDocument();
    expect(opinions.queryByText('Stil')).not.toBeInTheDocument();
  });

  it('says that a review from before has no feedback yet', async () => {
    const { user } = renderReview({ run: { ...completedRun, summary: null } });
    const drawer = await openPanel(user);

    expect(drawer.getByText('editorialAgent.review.noFeedback')).toBeVisible();
  });

  it('names the sub-agent that could not finish and why', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);
    const alert = drawer.getByRole('alert');

    expect(alert).toHaveTextContent('editorialAgent.review.subAgentFailed');
    expect(alert).toHaveTextContent('We.Assist antwortet nicht (429).');
  });

  it('explains a rejected API key once and leads to the integration', async () => {
    const failed = (id: string, name: string) =>
      subAgentRun({
        id,
        name,
        status: EditorialAgentRunStatus.Failed,
        error: 'We.Assist answered 401: Invalid API key provided.',
      });
    const { user } = renderReview({
      permissions: [CanGetArticle, CanRunEditorialAgent, CanGetAISettings],
      run: {
        ...completedRun,
        status: EditorialAgentRunStatus.Failed,
        summary: null,
        subAgentRuns: [failed('1', 'Stil'), failed('2', 'Presserat')],
      },
    });
    const drawer = await openPanel(user, 'editorialAgent.button');
    const alert = await drawer.findByRole('alert');

    expect(alert).toHaveTextContent('editorialAgent.review.keyRejected');
    expect(alert).toHaveTextContent('We.Assist answered 401');
    expect(
      within(alert).getByRole('link', {
        name: 'editorialAgent.review.openIntegrations',
      })
    ).toHaveAttribute('href', '/integrations/ai');
    expect(
      drawer.queryByText('editorialAgent.review.noFindings')
    ).not.toBeInTheDocument();
    expect(
      drawer.queryByText('editorialAgent.review.noFeedback')
    ).not.toBeInTheDocument();
  });

  it('says that it is summing up once every sub-agent has answered', async () => {
    const { user } = renderReview({
      run: {
        ...finishedSecondRun,
        status: EditorialAgentRunStatus.Running,
        finishedAt: null,
        summary: null,
      },
    });
    const drawer = await openPanel(user, /^editorialAgent\.button/);

    expect(
      await drawer.findByRole('progressbar', {
        name: 'editorialAgent.review.summingUp',
      })
    ).toBeInTheDocument();
  });

  it('reviews an article that was never reviewed as soon as the button is pressed', async () => {
    const { user, stored } = renderReview({ run: null });

    await waitFor(() => expect(latestRequests).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId('loaded')).toHaveTextContent('true')
    );

    const drawer = await openPanel(user, 'editorialAgent.button');

    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(started.mock.calls[0][0]).toStrictEqual({ articleId: 'article-1' });
    expect(save).not.toHaveBeenCalled();
    expect(
      await drawer.findByRole('progressbar', {
        name: 'editorialAgent.review.progress',
      })
    ).toHaveAttribute('aria-valuenow', '50');
    expect(
      drawer.getByRole('button', { name: 'editorialAgent.review.running' })
    ).toBeDisabled();
    expect(
      await drawer.findByText('Tippfehler im zweiten Absatz.')
    ).toBeVisible();

    stored.run = finishedSecondRun;

    await waitFor(() =>
      expect(
        drawer.getByRole('button', { name: 'editorialAgent.review.restart' })
      ).toBeEnabled()
    );
    expect(
      drawer.queryByRole('progressbar', {
        name: 'editorialAgent.review.progress',
      })
    ).not.toBeInTheDocument();
    expect(marker('first')).toBeInTheDocument();
  });

  it('reviews again only when asked to', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    expect(started).not.toHaveBeenCalled();

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.restart' })
    );

    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        drawer.queryByText('Die Quelle der Zahl fehlt.')
      ).not.toBeInTheDocument()
    );
  });

  it('saves unsaved changes before it reviews, and does not review what could not be saved', async () => {
    save.mockResolvedValueOnce(false);

    const { user } = renderReview({ hasChanged: true });
    const drawer = await openPanel(user);

    expect(drawer.getByText('editorialAgent.review.savesFirst')).toBeVisible();

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.restart' })
    );

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(started).not.toHaveBeenCalled();

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.restart' })
    );

    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('tells in plain words when no AI integration can answer', async () => {
    const { user } = renderReview({
      startError: 'No AI integration is configured.',
    });
    const drawer = await openPanel(user);

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.restart' })
    );

    expect(
      await drawer.findByText('editorialAgent.review.noProvider')
    ).toBeVisible();
    expect(
      drawer.getByRole('button', { name: 'editorialAgent.review.restart' })
    ).toBeEnabled();
  });

  it('ticks a finding off and takes it out of the counts', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);
    const spelling = cardOf(drawer, 'Tippfehler im zweiten Absatz.');

    await user.click(
      spelling.getByRole('checkbox', { name: 'editorialAgent.review.resolved' })
    );

    await waitFor(() => expect(resolved).toHaveBeenCalledTimes(1));
    expect(resolved.mock.calls[0][0]).toStrictEqual({
      id: 'finding-typo',
      resolved: true,
    });
    await waitFor(() =>
      expect(shownMessages()).toEqual(['Die Quelle der Zahl fehlt.'])
    );
    expect(
      document.querySelector('.MuiBadge-badge:not(.MuiBadge-invisible)')
    ).toHaveTextContent('1');
    expect(marker('first')).not.toBeInTheDocument();
    expect(marker('second')).toBeInTheDocument();
  });

  it('hides what is done, and brings it back only when asked to', async () => {
    const done = {
      ...source,
      relevance: typo.relevance,
      resolvedAt: '2026-12-15T12:05:00.000Z',
    };
    const { user } = renderReview({ run: withFindings(typo, done) });
    const drawer = await openPanel(user);
    const showResolved = drawer.getByRole('checkbox', {
      name: 'editorialAgent.review.showResolved',
    });

    expect(showResolved).not.toBeChecked();
    expect(shownMessages()).toEqual([typo.message]);
    expect(
      drawer.queryByRole('button', { name: 'editorialAgent.review.showAll' })
    ).not.toBeInTheDocument();

    await user.click(showResolved);

    expect(shownMessages()).toEqual([typo.message, done.message]);

    await user.click(showResolved);

    expect(shownMessages()).toEqual([typo.message]);
  });

  it('offers no such filter while nothing is done', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    expect(
      drawer.queryByRole('checkbox', {
        name: 'editorialAgent.review.showResolved',
      })
    ).not.toBeInTheDocument();
  });

  it('says so when everything is done', async () => {
    const { user } = renderReview({
      run: withFindings({ ...typo, resolvedAt: '2026-12-15T12:05:00.000Z' }),
    });
    const drawer = await openPanel(user, 'editorialAgent.button');

    expect(drawer.getByText('editorialAgent.review.allResolved')).toBeVisible();
    expect(shownMessages()).toEqual([]);
  });

  it('leads from a finding to the very place in the text', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    await user.click(
      cardOf(drawer, 'Die Quelle der Zahl fehlt.').getByRole('button', {
        name: 'editorialAgent.review.showInText',
      })
    );

    await waitFor(() => expect(marks()).toHaveLength(1));
    expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'text');
    expect(marks()[0]).toHaveAttribute('data-tone', 'error');
    expect(marks()[0]).toHaveStyle({
      width: `${8 * 'laut Insidern'.length}px`,
    });
    await waitFor(() => expect(scrolledTo).toHaveBeenCalledWith(marks()[0]));
    await waitFor(() =>
      expect(document.querySelector('.MuiDrawer-root')).not.toBeInTheDocument()
    );
  });

  it('leads there from anywhere on the card, and marks the card on the way back', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    await user.click(drawer.getByText('Tippfehler im zweiten Absatz.'));

    await waitFor(() => expect(marks()).toHaveLength(1));
    expect(marks()[0]).toHaveAttribute('data-tone', 'warning');

    const again = await openPanel(user);

    expect(
      again.getByText('Tippfehler im zweiten Absatz.').closest('article')
    ).toHaveAttribute('aria-current', 'true');
    expect(
      again.getByText('Die Quelle der Zahl fehlt.').closest('article')
    ).not.toHaveAttribute('aria-current');
  });

  it('finds a quote in another block than the reviewer named', async () => {
    const { user } = renderReview({
      run: withFindings({ ...source, blockIndex: 0 }),
    });
    const drawer = await openPanel(user);

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.showInText' })
    );

    await waitFor(() => expect(marks()).toHaveLength(1));
    expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'text');
  });

  it('frames the block when the quoted words are not in the text', async () => {
    const { user } = renderReview({
      run: withFindings({ ...source, quote: 'nach Angaben von Insidern' }),
    });
    const drawer = await openPanel(user);

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.showInText' })
    );

    await waitFor(() => expect(marks()).toHaveLength(1));
    expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'block');
  });

  it('says so when the place is nowhere in the text, and stays in the panel', async () => {
    const { user } = renderReview({
      revisionId: 'revision-2',
      run: withFindings({ ...source, quote: 'nach Angaben von Insidern' }),
    });
    const drawer = await openPanel(user);

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.showInText' })
    );

    expect(
      await screen.findByText('editorialAgent.review.placeNotFound')
    ).toBeInTheDocument();
    expect(marks()).toHaveLength(0);
    expect(panel()).toBeInTheDocument();
  });

  it('offers no place for a finding about the whole text', async () => {
    const { user } = renderReview({ run: withFindings(overall) });
    const drawer = await openPanel(user);

    await user.click(drawer.getByText('Der Text ist sehr lang.'));

    expect(
      drawer.queryByRole('button', { name: 'editorialAgent.review.showInText' })
    ).not.toBeInTheDocument();
    expect(marks()).toHaveLength(0);
    expect(panel()).toBeInTheDocument();
  });

  it('lets go of the marked place on Escape', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    await user.click(drawer.getByText('Die Quelle der Zahl fehlt.'));
    await waitFor(() => expect(marks()).toHaveLength(1));
    await waitFor(() =>
      expect(document.querySelector('.MuiDrawer-root')).not.toBeInTheDocument()
    );

    await user.keyboard('{Escape}');

    await waitFor(() => expect(marks()).toHaveLength(0));
  });

  it('stays next to the text on a wide screen and lets go of the place when closed', async () => {
    wideScreen();

    const { user } = renderReview();
    const drawer = await openPanel(user);

    expect(
      screen.getByRole('complementary', { name: 'editorialAgent.title' })
    ).toBe(panel());
    expect(document.querySelector('.MuiBackdrop-root')).not.toBeInTheDocument();
    expect(
      document.documentElement.style.getPropertyValue(
        '--wep-docked-panel-width'
      )
    ).toBe('440px');

    await user.click(drawer.getByText('Die Quelle der Zahl fehlt.'));

    await waitFor(() => expect(marks()).toHaveLength(1));
    expect(
      drawer.getByText('Die Quelle der Zahl fehlt.').closest('article')
    ).toHaveAttribute('aria-current', 'true');

    await user.click(drawer.getByText('Tippfehler im zweiten Absatz.'));

    await waitFor(() =>
      expect(marks()[0]).toHaveAttribute('data-tone', 'warning')
    );
    expect(marks()).toHaveLength(1);

    await user.click(drawer.getByRole('button', { name: 'close' }));

    await waitFor(() => expect(marks()).toHaveLength(0));
    await waitFor(() =>
      expect(
        document.documentElement.style.getPropertyValue(
          '--wep-docked-panel-width'
        )
      ).toBe('')
    );
  });

  it('puts a suggested wording into the text with one click, and takes it back', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);
    const card = cardOf(drawer, 'Tippfehler im zweiten Absatz.');

    expect(card.getByText('editorialAgent.review.replaceWith')).toBeVisible();
    expect(card.getAllByText('zurück')).toHaveLength(1);
    expect(
      card.queryByText('editorialAgent.review.suggestion')
    ).not.toBeInTheDocument();

    await user.click(
      card.getByRole('button', { name: 'editorialAgent.review.accept' })
    );

    expect(textOf('first')).toHaveValue('Die Stadt geht zurück.');
    await waitFor(() =>
      expect(resolved).toHaveBeenLastCalledWith({
        id: 'finding-typo',
        resolved: true,
      })
    );
    expect(panel()).toBeInTheDocument();
    expect(
      await screen.findByText('editorialAgent.review.accepted')
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(shownMessages()).not.toContain('Tippfehler im zweiten Absatz.')
    );

    await user.click(
      screen.getByRole('button', { name: 'editorialAgent.review.undo' })
    );

    expect(textOf('first')).toHaveValue('Die Stadt geht zurük.');
    await waitFor(() =>
      expect(resolved).toHaveBeenLastCalledWith({
        id: 'finding-typo',
        resolved: false,
      })
    );
  });

  it('does not guess where a suggestion goes when the place is there twice', async () => {
    const { user } = renderReview({
      run: withFindings({
        ...source,
        quote: 'Insider',
        replacement: 'Fachleute',
      }),
      blockKeys: ['title', 'first', 'second'],
    });
    const drawer = await openPanel(user);

    textOf('second').value = 'Insider sagen, was Insider wissen.';

    await user.click(
      drawer.getByRole('button', { name: 'editorialAgent.review.accept' })
    );

    expect(
      await screen.findByText('editorialAgent.review.acceptByHand')
    ).toBeInTheDocument();
    expect(textOf('second')).toHaveValue('Insider sagen, was Insider wissen.');
    expect(resolved).not.toHaveBeenCalled();
    await waitFor(() => expect(marks()).toHaveLength(2));
  });

  it('offers a suggested wording to read, but not to accept, in a text that cannot be edited', async () => {
    const { user } = renderReview({ readOnly: true });
    const drawer = await openPanel(user);
    const card = cardOf(drawer, 'Tippfehler im zweiten Absatz.');

    expect(card.getByText('zurück')).toBeVisible();
    expect(
      drawer.queryByRole('button', { name: 'editorialAgent.review.accept' })
    ).not.toBeInTheDocument();
  });

  describe('a suggestion the AI carries out', () => {
    const vague: Finding = {
      ...source,
      id: 'finding-vague',
      suggestion: 'Den Satz straffen und die Quelle neutral nennen.',
    };
    const change: Change = {
      edits: [
        { block: 2, original: 'laut Insidern viel', replacement: 'viel' },
        { block: 0, original: 'spart', replacement: 'zahlt' },
      ],
      note: null,
    };
    const apply = { name: 'editorialAgent.review.apply' };
    const undo = { name: 'editorialAgent.review.undo' };

    it('goes into the text with one click, and can be taken back', async () => {
      const { user } = renderReview({ run: withFindings(vague), change });
      const drawer = await openPanel(user);
      const card = cardOf(drawer, vague.message);

      textOf('first').value = 'Noch nicht gespeichert.';
      await user.click(card.getByRole('button', apply));

      expect(card.getByRole('button', { name: /applying/ })).toBeDisabled();
      await waitFor(() =>
        expect(textOf('second')).toHaveValue('Das kostet viel.')
      );
      expect(drafted).toHaveBeenCalledExactlyOnceWith({
        findingId: 'finding-vague',
        blocks: [
          'Bern spart',
          'Noch nicht gespeichert.',
          'Das kostet laut Insidern viel.',
        ],
        block: 2,
      });
      await waitFor(() => expect(textOf('title')).toHaveValue('Bern zahlt'));
      await waitFor(() =>
        expect(resolved).toHaveBeenLastCalledWith({
          id: 'finding-vague',
          resolved: true,
        })
      );
      expect(
        await screen.findByText('editorialAgent.review.applied')
      ).toBeInTheDocument();
      await waitFor(() => expect(shownMessages()).toEqual([]));

      await user.click(screen.getByRole('button', undo));

      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
      expect(textOf('title')).toHaveValue('Bern spart');
      await waitFor(() =>
        expect(resolved).toHaveBeenLastCalledWith({
          id: 'finding-vague',
          resolved: false,
        })
      );
      expect(await drawer.findByRole('button', apply)).toBeEnabled();
    });

    it('is only offered where there is a suggestion without a wording, in a text that can be edited', async () => {
      const { user, unmount } = renderReview({
        run: withFindings(typo, source, { ...vague, relevance: 95 }),
      });
      const drawer = await openPanel(user);

      expect(drawer.getAllByRole('button', apply)).toHaveLength(1);
      unmount();

      const second = renderReview({
        run: withFindings(vague),
        readOnly: true,
      });

      expect(
        (await openPanel(second.user)).queryByRole('button', apply)
      ).not.toBeInTheDocument();
    });

    it('says what a person has to do when the AI cannot do it', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: { edits: [], note: 'Frag beim Stadtsprecher nach.' },
      });
      const drawer = await openPanel(user);

      await user.click(drawer.getByRole('button', apply));

      expect(
        await drawer.findByText('Frag beim Stadtsprecher nach.')
      ).toBeVisible();
      expect(drawer.getByText('editorialAgent.review.declined')).toBeVisible();
      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
      expect(resolved).not.toHaveBeenCalled();
    });

    it('leaves the finding open while something is left to do', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: { ...change, note: 'Die Zahl fehlt noch.' },
      });
      const drawer = await openPanel(user);

      await user.click(drawer.getByRole('button', apply));

      expect(await drawer.findByText('Die Zahl fehlt noch.')).toBeVisible();
      expect(textOf('title')).toHaveValue('Bern zahlt');
      expect(drawer.getByText('laut Insidern viel').tagName).toBe('DEL');
      expect(drawer.getByText('viel').tagName).toBe('INS');
      expect(drawer.getByRole('button', undo)).toBeVisible();
      expect(resolved).not.toHaveBeenCalled();
    });

    it('changes nothing at all when one of the edits has no clear place', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: {
          edits: [
            ...change.edits,
            { block: 1, original: 'steht nicht da', replacement: 'egal' },
          ],
          note: null,
        },
      });
      const drawer = await openPanel(user);

      await user.click(drawer.getByRole('button', apply));

      expect(
        await drawer.findByText('editorialAgent.review.applyByHand')
      ).toBeVisible();
      expect(drawer.getByText('egal')).toBeVisible();
      expect(textOf('title')).toHaveValue('Bern spart');
      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
      expect(resolved).not.toHaveBeenCalled();
    });

    it('finds the place when the article was saved in the meantime', async () => {
      const { user } = renderReview({ run: withFindings(vague), change });
      const drawer = await openPanel(user);

      await user.click(drawer.getByRole('button', apply));
      fireEvent.click(screen.getByTestId('saveArticle'));

      await waitFor(() =>
        expect(textOf('second-saved')).toHaveValue('Das kostet viel.')
      );
      await waitFor(() =>
        expect(textOf('title-saved')).toHaveValue('Bern zahlt')
      );
    });

    it('says so when the AI fails, and can be tried again', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: new Error('The model did not answer with the expected JSON.'),
      });
      const drawer = await openPanel(user);

      await user.click(drawer.getByRole('button', apply));

      expect(
        await screen.findByText('editorialAgent.review.applyFailed')
      ).toBeInTheDocument();
      expect(drawer.getByRole('button', apply)).toBeEnabled();
    });
  });

  it('turns a finding into a rule for future reviews', async () => {
    const { user } = renderReview({
      permissions: [
        CanGetArticle,
        CanRunEditorialAgent,
        CanUpdateEditorialAgent,
      ],
    });
    const drawer = await openPanel(user);

    await user.click(
      cardOf(drawer, 'Die Quelle der Zahl fehlt.').getByRole('button', {
        name: 'editorialAgent.review.ignore',
      })
    );

    const form = within(
      await screen.findByRole('dialog', {
        name: 'editorialAgent.rule.titleFromFinding',
      })
    );
    const text = form.getByRole('textbox', {
      name: /editorialAgent\.rule\.text/,
    });

    expect(text).toHaveValue('editorialAgent.rule.prefillWithQuote');

    await user.clear(text);
    await user.type(text, 'Bund und BZ muss niemand erklären.');
    await user.click(
      form.getByRole('button', { name: 'editorialAgent.rule.save' })
    );

    await waitFor(() => expect(ruled).toHaveBeenCalledTimes(1));
    expect(ruled.mock.calls[0][0]).toStrictEqual({
      text: 'Bund und BZ muss niemand erklären.',
      findingId: 'finding-source',
    });
    await waitFor(() =>
      expect(resolved).toHaveBeenLastCalledWith({
        id: 'finding-source',
        resolved: true,
      })
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: 'editorialAgent.rule.titleFromFinding',
        })
      ).not.toBeInTheDocument()
    );
    expect(
      await screen.findByText('editorialAgent.rule.created')
    ).toBeInTheDocument();
  });

  it('leaves the rules to those who may change the agent', async () => {
    const { user } = renderReview();
    const drawer = await openPanel(user);

    expect(drawer.getByText('Die Quelle der Zahl fehlt.')).toBeVisible();
    expect(
      drawer.queryByRole('button', { name: 'editorialAgent.review.ignore' })
    ).not.toBeInTheDocument();
  });

  it('follows a block that was moved after the review', async () => {
    const { user } = renderReview();

    await waitFor(() => expect(marker('first')).toBeInTheDocument());
    await user.click(screen.getByTestId('moveBlocks'));

    expect(
      [...document.querySelectorAll('[data-block-key]')].map(block =>
        block.getAttribute('data-block-key')
      )
    ).toEqual(['first', 'new', 'title', 'second']);
    expect(marker('first')).toHaveAttribute('data-tone', 'warning');
    expect(marker('new')).not.toBeInTheDocument();
    expect(marker('second')).toHaveAttribute('data-tone', 'error');

    const drawer = await openPanel(user);

    expect(drawer.getByText('editorialAgent.review.stale')).toBeVisible();
  });

  it('does not mark blocks for a review of another version of the text', async () => {
    const { user } = renderReview({ revisionId: 'revision-2' });
    const drawer = await openPanel(user);

    expect(drawer.getByText('editorialAgent.review.stale')).toBeVisible();
    expect(drawer.getByText('Die Quelle der Zahl fehlt.')).toBeVisible();
    expect(
      drawer.queryByText('editorialAgent.review.block')
    ).not.toBeInTheDocument();
    expect(marker('first')).not.toBeInTheDocument();
    expect(marker('second')).not.toBeInTheDocument();
  });

  it('says so when a review finishes while the panel is closed', async () => {
    const { user, stored } = renderReview({ run: null });

    await waitFor(() =>
      expect(screen.getByTestId('loaded')).toHaveTextContent('true')
    );

    const drawer = await openPanel(user, 'editorialAgent.button');

    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    await drawer.findByRole('progressbar', {
      name: 'editorialAgent.review.progress',
    });
    await user.click(drawer.getByRole('button', { name: 'close' }));
    await waitFor(() =>
      expect(document.querySelector('.MuiDrawer-root')).not.toBeInTheDocument()
    );

    stored.run = finishedSecondRun;

    expect(
      await screen.findByText('editorialAgent.review.finished')
    ).toBeInTheDocument();
  });
});
