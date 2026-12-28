import type { MockLink } from '@apollo/client/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import {
  type CreateEditorialAgentRuleMutation,
  type CreateEditorialAgentRuleMutationVariables,
  type DraftEditorialAgentChangeMutation,
  type DraftEditorialAgentChangeMutationVariables,
  type DraftEditorialAgentRuleMutation,
  type DraftEditorialAgentRuleMutationVariables,
  type EditorialAgentRunFragment,
  type LatestEditorialAgentRunQuery,
  type LatestEditorialAgentRunQueryVariables,
  type ResolveEditorialAgentFindingMutation,
  type ResolveEditorialAgentFindingMutationVariables,
  type StartEditorialAgentRunMutation,
  type StartEditorialAgentRunMutationVariables,
  type StopEditorialAgentRunMutation,
  type StopEditorialAgentRunMutationVariables,
  CreateEditorialAgentRuleDocument,
  DraftEditorialAgentChangeDocument,
  DraftEditorialAgentRuleDocument,
  EditorialAgentFindingSeverity,
  EditorialAgentRunStatus,
  EditorialAgentRunPlacementDocument,
  EditorialAgentRunPlacementQuery,
  EditorialAgentRunPlacementQueryVariables,
  LatestEditorialAgentRunDocument,
  ResolveEditorialAgentFindingDocument,
  StartEditorialAgentRunDocument,
  StopEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import { renderEditorForm } from '@wepublish/form/editor/testing';
import {
  type Permission,
  CanGetAISettings,
  CanGetArticle,
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';

import { type ComponentProps, useState } from 'react';

import { EditorialAgentButton } from './editorial-agent-button';
import { EditorialAgentComments } from './editorial-agent-comments';
import { EditorialAgentOverview } from './editorial-agent-overview';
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

const stoppedRun: EditorialAgentRunFragment = {
  ...runningRun,
  status: EditorialAgentRunStatus.Stopped,
  finishedAt: '2026-12-15T13:00:30.000Z',
  subAgentRuns: runningRun.subAgentRuns.map(subAgent => ({
    ...subAgent,
    status:
      subAgent.status === EditorialAgentRunStatus.Running ?
        EditorialAgentRunStatus.Stopped
      : subAgent.status,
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
const placementRequests =
  vi.fn<(variables: EditorialAgentRunPlacementQueryVariables) => void>();
const started =
  vi.fn<(variables: StartEditorialAgentRunMutationVariables) => void>();
const stopped =
  vi.fn<(variables: StopEditorialAgentRunMutationVariables) => void>();
const ruleDrafted =
  vi.fn<(variables: DraftEditorialAgentRuleMutationVariables) => void>();
const resolved =
  vi.fn<(variables: ResolveEditorialAgentFindingMutationVariables) => void>();
const ruled =
  vi.fn<(variables: CreateEditorialAgentRuleMutationVariables) => void>();
const drafted =
  vi.fn<(variables: DraftEditorialAgentChangeMutationVariables) => void>();
const save = vi.fn<() => Promise<boolean>>();
const showText = vi.fn<() => void>();
const scrolledTo = vi.fn<(mark: Element) => void>();

// Long enough to see what is on screen before the answer, on any machine.
const SLOW = 3000;

const RULE_DRAFT = 'Zahlen aus Insiderkreisen brauchen keine Quellenangabe.';

const blockTexts: Record<string, string> = {
  title: 'Bern spart',
  first: 'Die Stadt geht zurük.',
  second: 'Das kostet laut Insidern viel.',
};

type Change = Omit<
  DraftEditorialAgentChangeMutation['draftEditorialAgentChange'],
  '__typename' | 'edits'
> & { edits: { block: number; original: string; replacement: string }[] };

type Placement = Omit<
  EditorialAgentRunPlacementQuery['editorialAgentRunPlacement'],
  '__typename' | 'runId'
>;

const unchanged: Placement = {
  positions: [0, 1, 2],
  changedFindingIds: [],
  newTextShare: 0,
};

type Stored = {
  placement?: Placement;
  run: EditorialAgentRunFragment | null;
  startError?: string;
  latestDelay?: number;
  latestError?: string;
  change?: Change | Error;
  ruleDraft?: string | Error;
  ruleDraftDelay?: number;
  stopError?: string;
};

const findingsOf = (run: EditorialAgentRunFragment | null) =>
  (run?.subAgentRuns ?? []).flatMap(({ findings }) => findings);

const mocksFor = (stored: Stored): MockLink.MockedResponse[] => [
  {
    request: {
      query: LatestEditorialAgentRunDocument,
      variables: () => true,
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    delay: stored.latestDelay,
    result: ({ articleId }: LatestEditorialAgentRunQueryVariables) => {
      latestRequests();

      if (stored.latestError) {
        return { errors: [{ message: stored.latestError }] };
      }

      const data: LatestEditorialAgentRunQuery = {
        __typename: 'Query',
        latestEditorialAgentRun: articleId === 'article-1' ? stored.run : null,
      };

      return { data };
    },
  } as MockLink.MockedResponse,
  {
    request: {
      query: EditorialAgentRunPlacementDocument,
      variables: () => true,
    },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (variables: EditorialAgentRunPlacementQueryVariables) => {
      placementRequests(JSON.parse(JSON.stringify(variables)));

      const data: EditorialAgentRunPlacementQuery = {
        __typename: 'Query',
        editorialAgentRunPlacement: {
          __typename: 'EditorialAgentRunPlacement',
          runId: variables.runId,
          ...(stored.placement ?? unchanged),
        },
      };

      return { data };
    },
  } as MockLink.MockedResponse,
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
    request: { query: StopEditorialAgentRunDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    delay: SLOW / 2,
    result: (variables: StopEditorialAgentRunMutationVariables) => {
      stopped(JSON.parse(JSON.stringify(variables)));

      if (stored.stopError) {
        return { errors: [{ message: stored.stopError }] };
      }

      stored.run = stoppedRun;

      const data: StopEditorialAgentRunMutation = {
        __typename: 'Mutation',
        stopEditorialAgentRun: stoppedRun,
      };

      return { data };
    },
  } as MockLink.MockedResponse,
  {
    request: { query: DraftEditorialAgentRuleDocument, variables: () => true },
    maxUsageCount: Number.POSITIVE_INFINITY,
    delay: stored.ruleDraftDelay ?? 30,
    result: (variables: DraftEditorialAgentRuleMutationVariables) => {
      ruleDrafted(JSON.parse(JSON.stringify(variables)));

      if (stored.ruleDraft instanceof Error) {
        return { errors: [{ message: stored.ruleDraft.message }] };
      }

      const data: DraftEditorialAgentRuleMutation = {
        __typename: 'Mutation',
        draftEditorialAgentRule: stored.ruleDraft ?? RULE_DRAFT,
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
          proposed: false,
          seenInArticles: null,
          readArticles: null,
          examples: [],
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
  ...text
}: {
  blockKey: string;
  disabled: boolean;
} & Pick<
  ComponentProps<'textarea'>,
  'defaultValue' | 'value' | 'onChange'
>) {
  return (
    <div
      data-block-key={blockKey}
      data-testid={`block-${blockKey}`}
    >
      <textarea
        aria-label={`text-${blockKey}`}
        disabled={disabled}
        {...text}
      />
    </div>
  );
}

type HarnessProps = {
  revisionId?: string;
  hasChanged?: boolean;
  blockKeys?: string[];
  readOnly?: boolean;
  /** The blocks are one state, as in the editor of an article. */
  controlled?: boolean;
};

function Harness({
  revisionId: openedRevisionId = 'revision-1',
  hasChanged: initiallyChanged = false,
  blockKeys: initialBlockKeys = ['title', 'first', 'second'],
  readOnly = false,
  controlled = false,
}: HarnessProps) {
  const [texts, setTexts] = useState(blockTexts);
  const [articleId, setArticleId] = useState('article-1');
  const [revisionId, setRevisionId] = useState(openedRevisionId);
  const [textVersion, setTextVersion] = useState(0);
  const [{ hasChanged, blockKeys }, setArticle] = useState({
    hasChanged: initiallyChanged,
    blockKeys: initialBlockKeys,
  });
  const review = useEditorialAgentReview({
    articleId,
    revisionId,
    textVersion,
    hasChanged,
    blockKeys,
    readOnly,
    save,
    showText,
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
      <button
        type="button"
        data-testid="autosave"
        onClick={() => {
          setArticle({ hasChanged: false, blockKeys });
          setRevisionId(id => `${id}+`);
        }}
      />
      <button
        type="button"
        data-testid="restoreVersion"
        onClick={() => {
          setArticle({
            hasChanged: false,
            blockKeys: ['r-new', 'r-title', 'r-first', 'r-second'],
          });
          setRevisionId('revision-restored');
          setTextVersion(version => version + 1);
        }}
      />
      <button
        type="button"
        data-testid="switchArticle"
        onClick={() =>
          setArticleId(id => (id === 'article-1' ? 'article-2' : 'article-1'))
        }
      />
      <span data-testid="loaded">{String(!review.loading)}</span>
      <EditorialAgentButton review={review} />
      <EditorialAgentComments review={review}>
        {blockKeys.map(blockKey => (
          <Block
            key={blockKey}
            blockKey={blockKey}
            disabled={readOnly}
            {...(controlled ?
              {
                value: texts[blockKey] ?? '',
                onChange: ({ target }) =>
                  setTexts({ ...texts, [blockKey]: target.value }),
              }
            : {
                defaultValue:
                  blockTexts[blockKey.replace('-saved', '')] ?? '',
              })}
          />
        ))}
      </EditorialAgentComments>
    </>
  );
}

const renderReview = ({
  permissions = [CanGetArticle, CanRunEditorialAgent],
  run = completedRun,
  startError,
  latestDelay,
  latestError,
  change,
  placement,
  ruleDraft,
  ruleDraftDelay,
  stopError,
  ...props
}: HarnessProps &
  Partial<Stored> & {
    permissions?: Permission[];
  } = {}) => {
  const stored: Stored = {
    run,
    startError,
    latestDelay,
    latestError,
    change,
    placement,
    ruleDraft,
    ruleDraftDelay,
    stopError,
  };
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

const relevanceSlider = (overview: ReturnType<typeof within>) =>
  overview.getByRole('slider', { name: 'editorialAgent.review.relevanceFrom' });

const marks = () => [
  ...document.querySelectorAll<HTMLElement>('[data-block-text-mark]'),
];

const textOf = (blockKey: string) =>
  screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: `text-${blockKey}`,
    hidden: true,
  });

const withFindings = (...findings: Finding[]): EditorialAgentRunFragment => ({
  ...completedRun,
  subAgentRuns: [
    subAgentRun({ id: 'sub-run-facts', name: 'Faktencheck', findings }),
  ],
});

const reviewedButton = 'editorialAgent.button, editorialAgent.review.openCount';

const overviewDialog = { name: 'editorialAgent.title' };
const commentDialog = { name: 'editorialAgent.review.comment' };

const openOverview = async (
  user: UserEvent,
  name: string | RegExp = reviewedButton
) => {
  await user.click(await button(name));

  return within(await screen.findByRole('dialog', overviewDialog));
};

// Every block is 100px high; a pin is centred on the line it belongs to.
const BLOCK_HEIGHT = 100;

const pins = () =>
  screen.queryAllByRole('button', {
    name: 'editorialAgent.review.commentLabel',
    hidden: true,
  });

const pinTop = (pin: HTMLElement) => Number.parseFloat(pin.style.top);

const blockTop = (blockKey: string) =>
  [...document.querySelectorAll('[data-block-key]')].findIndex(
    block => block.getAttribute('data-block-key') === blockKey
  ) *
    BLOCK_HEIGHT +
  BLOCK_HEIGHT;

const marker = (blockKey: string) =>
  pins().find(
    pin =>
      pinTop(pin) >= blockTop(blockKey) &&
      pinTop(pin) < blockTop(blockKey) + BLOCK_HEIGHT
  ) ?? null;

const wholeTextPin = () => pins().find(pin => pinTop(pin) < BLOCK_HEIGHT);

const comment = () => screen.findByRole('dialog', commentDialog);

const openComment = async (
  user: UserEvent,
  pin: () => HTMLElement | null | undefined
) => {
  await waitFor(() => expect(pin()).toBeTruthy());
  await user.click(pin() as HTMLElement);

  return within(await comment());
};

const at = (blockKey: string) => () => marker(blockKey);

beforeEach(() => {
  latestRequests.mockClear();
  placementRequests.mockClear();
  started.mockClear();
  resolved.mockClear();
  stopped.mockClear();
  ruleDrafted.mockClear();
  ruled.mockClear();
  drafted.mockClear();
  scrolledTo.mockClear();
  save.mockReset();
  save.mockResolvedValue(true);
  showText.mockClear();
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolledTo(this);
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function getBoundingClientRect(this: Element) {
      const block = this.closest('[data-block-key]');

      return block ?
          new DOMRect(
            0,
            blockTop(block.getAttribute('data-block-key') ?? ''),
            400,
            BLOCK_HEIGHT
          )
        : new DOMRect(0, 0, 600, 900);
    }
  );
  // The text of a field is measured in a mirror placed over the field.
  Range.prototype.getClientRects = function getClientRects(this: Range) {
    return [
      new DOMRect(
        10 * this.startOffset,
        Number.parseFloat(this.startContainer.parentElement?.style.top ?? '') +
          40,
        8 * this.toString().length,
        20
      ),
    ] as unknown as DOMRectList;
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('editorial assistant review', () => {
  it.each([
    EditorialAgentButton,
    EditorialAgentOverview,
    EditorialAgentComments,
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

  describe('in the overview', () => {
    it('waits for the last review before it offers to review', async () => {
      const { user } = renderReview({ latestDelay: 60_000 });
      const overview = await openOverview(user, 'editorialAgent.button');

      expect(
        overview.getByRole('button', { name: 'editorialAgent.review.start' })
      ).toBeDisabled();
      expect(
        overview.queryByText('editorialAgent.review.empty')
      ).not.toBeInTheDocument();
      expect(started).not.toHaveBeenCalled();
    });

    it('gives the feedback in short, and in depth when asked for', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);
      const feedback = within(
        overview.getByRole('region', { name: 'editorialAgent.review.feedback' })
      );

      expect(
        feedback.getByText('Du steigst stark ein. Belege noch die Zahl.')
      ).toBeVisible();
      expect(
        feedback.queryByText('Ein Tippfehler, sonst sauber.')
      ).not.toBeInTheDocument();

      const inDepth = feedback.getByRole('button', {
        name: 'editorialAgent.review.inDepth',
      });

      expect(inDepth).toHaveAttribute('aria-expanded', 'false');

      await user.click(inDepth);

      expect(inDepth).toHaveAttribute('aria-expanded', 'true');
      expect(
        await feedback.findByText('Ein Tippfehler, sonst sauber.')
      ).toBeInTheDocument();
      expect(feedback.getByText(/^Rechtschreibung/)).toBeInTheDocument();
      expect(feedback.getByText(/^Faktencheck/)).toBeInTheDocument();
      expect(feedback.queryByText(/^Stil/)).not.toBeInTheDocument();
      expect(started).not.toHaveBeenCalled();
    });

    it('starts in depth when a review has no feedback in short', async () => {
      const { user } = renderReview({
        run: { ...completedRun, summary: null },
      });
      const overview = await openOverview(user);

      expect(
        overview.getByText('editorialAgent.review.noFeedback')
      ).toBeVisible();
      expect(
        overview.getByText('Ein Tippfehler, sonst sauber.')
      ).toBeInTheDocument();
    });

    it('lists no findings; they are in the text', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);

      expect(
        overview.queryByText('Die Quelle der Zahl fehlt.')
      ).not.toBeInTheDocument();
      expect(document.querySelector('.MuiDrawer-root')).not.toBeInTheDocument();

      await user.click(
        overview.getByRole('button', {
          name: 'editorialAgent.review.walkThrough',
        })
      );

      expect(
        within(await comment()).getByText('Tippfehler im zweiten Absatz.')
      ).toBeInTheDocument();
      expect(showText).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', overviewDialog)
        ).not.toBeInTheDocument()
      );
    });

    it('shows less relevant findings in the text when the filter is lowered', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);

      expect(relevanceSlider(overview)).toHaveValue('50');
      await waitFor(() => expect(pins()).toHaveLength(2));

      fireEvent.change(relevanceSlider(overview), { target: { value: '0' } });

      await waitFor(() => expect(wholeTextPin()).toBeInTheDocument());
      expect(pins()).toHaveLength(3);

      fireEvent.change(relevanceSlider(overview), { target: { value: '80' } });

      await waitFor(() => expect(pins()).toHaveLength(1));
      expect(marker('second')).toBeInTheDocument();
      expect(
        document.querySelector('.MuiBadge-badge:not(.MuiBadge-invisible)')
      ).toHaveTextContent('1');

      await user.click(
        overview.getByRole('button', { name: 'editorialAgent.review.showAll' })
      );

      await waitFor(() => expect(pins()).toHaveLength(3));
      expect(
        overview.queryByRole('button', {
          name: 'editorialAgent.review.showAll',
        })
      ).not.toBeInTheDocument();
    });

    it('narrows the findings down to the chosen sub-agents', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);
      const filter = within(
        overview.getByRole('group', { name: 'editorialAgent.review.filter' })
      );
      const choose = async (name: RegExp) =>
        user.click(await screen.findByRole('option', { name }));

      await user.click(
        filter.getByRole('combobox', {
          name: 'editorialAgent.review.filterSubAgents',
        })
      );

      expect(
        screen.getAllByRole('option').map(option => option.textContent)
      ).toEqual(['Rechtschreibung (1)', 'Faktencheck (1)']);

      await choose(/^Rechtschreibung/);
      await waitFor(() => expect(marker('second')).not.toBeInTheDocument());
      expect(marker('first')).toBeInTheDocument();

      await choose(/^Faktencheck/);
      await waitFor(() => expect(pins()).toHaveLength(2));

      await choose(/^Rechtschreibung/);
      await waitFor(() => expect(marker('first')).not.toBeInTheDocument());
      expect(marker('second')).toBeInTheDocument();
    });

    it('says so when the filter hides everything', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);

      fireEvent.change(relevanceSlider(overview), { target: { value: '100' } });

      await waitFor(() => expect(pins()).toHaveLength(0));
      expect(
        overview.getByText('editorialAgent.review.nothingShown')
      ).toBeVisible();
      expect(
        overview.queryByRole('button', {
          name: 'editorialAgent.review.walkThrough',
        })
      ).not.toBeInTheDocument();
    });

    it('needs no filter for a review without findings', async () => {
      const { user } = renderReview({ run: withFindings() });
      const overview = await openOverview(user, 'editorialAgent.button');

      expect(
        await overview.findByText('editorialAgent.review.noFindings')
      ).toBeVisible();
      expect(overview.queryByRole('slider')).not.toBeInTheDocument();
    });

    it('hides what is done, and brings it back only when asked to', async () => {
      const done = {
        ...source,
        relevance: typo.relevance,
        resolvedAt: '2026-12-15T12:05:00.000Z',
      };
      const { user } = renderReview({ run: withFindings(typo, done) });
      const overview = await openOverview(user);
      const showResolved = overview.getByRole('checkbox', {
        name: 'editorialAgent.review.showResolved',
      });

      expect(showResolved).not.toBeChecked();
      await waitFor(() => expect(pins()).toHaveLength(1));
      expect(
        overview.queryByRole('button', {
          name: 'editorialAgent.review.showAll',
        })
      ).not.toBeInTheDocument();

      await user.click(showResolved);

      await waitFor(() => expect(marker('second')).toBeInTheDocument());
      expect(marker('second')).toHaveAttribute('data-muted');
      expect(marker('first')).not.toHaveAttribute('data-muted');

      await user.click(showResolved);

      await waitFor(() => expect(pins()).toHaveLength(1));
    });

    it('offers no such filter while nothing is done', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);

      expect(
        overview.queryByRole('checkbox', {
          name: 'editorialAgent.review.showResolved',
        })
      ).not.toBeInTheDocument();
    });

    it('says so when everything is done', async () => {
      const { user } = renderReview({
        run: withFindings({ ...typo, resolvedAt: '2026-12-15T12:05:00.000Z' }),
      });
      const overview = await openOverview(user, 'editorialAgent.button');

      expect(
        await overview.findByText('editorialAgent.review.allResolved')
      ).toBeVisible();
      expect(pins()).toHaveLength(0);
    });

    it('names the sub-agent that could not finish and why', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);
      const alert = overview.getByRole('alert');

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
      const overview = await openOverview(user, 'editorialAgent.button');
      const alert = await overview.findByRole('alert');

      expect(alert).toHaveTextContent('editorialAgent.review.keyRejected');
      expect(alert).toHaveTextContent('We.Assist answered 401');
      expect(
        within(alert).getByRole('link', {
          name: 'editorialAgent.review.openIntegrations',
        })
      ).toHaveAttribute('href', '/integrations/ai');
      expect(
        overview.queryByText('editorialAgent.review.noFindings')
      ).not.toBeInTheDocument();
      expect(
        overview.queryByText('editorialAgent.review.noFeedback')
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
      const overview = await openOverview(user, /^editorialAgent\.button/);

      expect(
        await overview.findByRole('progressbar', {
          name: 'editorialAgent.review.summingUp',
        })
      ).toBeInTheDocument();
    });

    describe('stopping', () => {
      const stop = { name: 'editorialAgent.review.stop' };

      it('ends a review and keeps what was found until then', async () => {
        const { user } = renderReview({ run: runningRun });
        const overview = await openOverview(user, /^editorialAgent\.button/);

        await user.click(await overview.findByRole('button', stop));

        expect(
          overview.getByRole('button', {
            name: 'editorialAgent.review.stopping',
          })
        ).toBeDisabled();
        expect(
          await overview.findByText(
            'editorialAgent.review.stoppedAt',
            {},
            { timeout: 2 * SLOW }
          )
        ).toBeInTheDocument();
        expect(stopped.mock.calls).toEqual([[{ id: 'run-2' }]]);
        expect(overview.queryByRole('progressbar')).not.toBeInTheDocument();
        expect(overview.queryByRole('alert')).not.toBeInTheDocument();
        expect(
          overview.getByRole('button', {
            name: 'editorialAgent.review.restart',
          })
        ).toBeEnabled();
        expect(marker('first')).toBeInTheDocument();
      });

      it('does not say that the review is finished', async () => {
        const { user, stored } = renderReview({ run: runningRun });

        await button();
        await waitFor(() =>
          expect(latestRequests.mock.calls.length).toBeGreaterThan(1)
        );

        // Someone else stopped it.
        stored.run = stoppedRun;

        await openOverview(user, reviewedButton);
        expect(
          screen.queryByText('editorialAgent.review.finished')
        ).not.toBeInTheDocument();
      });

      it('says so when it did not work', async () => {
        const { user } = renderReview({
          run: runningRun,
          stopError: 'Kein Zugriff',
        });
        const overview = await openOverview(user, /^editorialAgent\.button/);

        await user.click(await overview.findByRole('button', stop));

        expect(
          await screen.findByText(/Kein Zugriff/, {}, { timeout: 2 * SLOW })
        ).toBeInTheDocument();
        expect(overview.getByRole('button', stop)).toBeEnabled();
      });
    });

    it('reviews an article that was never reviewed as soon as the button is pressed', async () => {
      const { user, stored } = renderReview({ run: null });

      await waitFor(() =>
        expect(screen.getByTestId('loaded')).toHaveTextContent('true')
      );

      const overview = await openOverview(user, 'editorialAgent.button');

      await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
      expect(started.mock.calls[0][0]).toStrictEqual({
        articleId: 'article-1',
      });
      expect(save).not.toHaveBeenCalled();
      expect(
        await overview.findByRole('progressbar', {
          name: 'editorialAgent.review.progress',
        })
      ).toHaveAttribute('aria-valuenow', '50');
      await waitFor(() => expect(marker('first')).toBeInTheDocument());

      stored.run = finishedSecondRun;

      await waitFor(() =>
        expect(
          overview.getByRole('button', {
            name: 'editorialAgent.review.restart',
          })
        ).toBeEnabled()
      );
      expect(overview.getByText('Ein runder Text.')).toBeVisible();
      expect(overview.queryByRole('progressbar')).not.toBeInTheDocument();
      expect(marker('first')).toBeInTheDocument();
    });

    it('starts nothing by itself when it does not know whether there is a review', async () => {
      const { user, stored } = renderReview({
        latestError: 'The API is restarting.',
      });

      await waitFor(() =>
        expect(screen.getByTestId('loaded')).toHaveTextContent('true')
      );

      stored.latestError = undefined;
      const overview = await openOverview(user, 'editorialAgent.button');

      expect(
        await overview.findByText('Du steigst stark ein. Belege noch die Zahl.')
      ).toBeVisible();
      expect(latestRequests).toHaveBeenCalledTimes(2);
      expect(started).not.toHaveBeenCalled();
    });

    it('reviews again only when asked to', async () => {
      const { user } = renderReview();
      const overview = await openOverview(user);

      expect(started).not.toHaveBeenCalled();

      await user.click(
        overview.getByRole('button', { name: 'editorialAgent.review.restart' })
      );

      await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(marker('second')).not.toBeInTheDocument());
    });

    it('saves unsaved changes before it reviews, and does not review what could not be saved', async () => {
      save.mockResolvedValueOnce(false);

      const { user } = renderReview({ hasChanged: true });
      const overview = await openOverview(user);
      const restart = overview.getByRole('button', {
        name: 'editorialAgent.review.restart',
      });

      expect(
        screen.queryByText('editorialAgent.review.savesFirst')
      ).not.toBeInTheDocument();

      await user.hover(restart);

      expect(
        await screen.findByText('editorialAgent.review.savesFirst')
      ).toBeInTheDocument();

      await user.click(restart);

      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      expect(started).not.toHaveBeenCalled();

      await user.click(restart);

      await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
      expect(save).toHaveBeenCalledTimes(2);
    });

    it('tells in plain words when no AI integration can answer', async () => {
      const { user } = renderReview({
        startError: 'No AI integration is configured.',
      });
      const overview = await openOverview(user);

      await user.click(
        overview.getByRole('button', { name: 'editorialAgent.review.restart' })
      );

      expect(
        await overview.findByText('editorialAgent.review.noProvider')
      ).toBeVisible();
      expect(
        overview.getByRole('button', { name: 'editorialAgent.review.restart' })
      ).toBeEnabled();
    });
  });

  describe('in the text', () => {
    it('puts an icon next to every passage and opens the finding there', async () => {
      const { user } = renderReview();
      const card = await openComment(user, at('first'));

      expect(marker('title')).not.toBeInTheDocument();
      expect(marker('first')).toHaveAttribute('data-tone', 'warning');
      expect(marker('second')).toHaveAttribute('data-tone', 'error');
      expect(card.getByText('Tippfehler im zweiten Absatz.')).toBeVisible();
      expect(card.getByText('zurück')).toBeVisible();
      expect(card.getByText('Rechtschreibung')).toBeVisible();
      expect(card.getByText('editorialAgent.review.relevance')).toBeVisible();
      expect(card.getByText('editorialAgent.severity.warning')).toBeVisible();
      // The passage itself is marked, so the card does not repeat it.
      expect(card.queryByText('zurük')).not.toBeInTheDocument();
      expect(marks()).toHaveLength(2);
      expect(
        marks().filter(mark => mark.hasAttribute('data-active'))
      ).toHaveLength(1);
      expect(document.querySelector('.MuiBackdrop-root')).toBeNull();
    });

    it('leads from one finding to the next and back', async () => {
      const { user } = renderReview();
      const card = await openComment(user, at('first'));

      expect(card.getByText('editorialAgent.review.position')).toBeVisible();

      await user.click(
        card.getByRole('button', { name: 'editorialAgent.review.next' })
      );

      expect(
        await card.findByText('Die Quelle der Zahl fehlt.')
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(scrolledTo).toHaveBeenLastCalledWith(marker('second'))
      );

      await user.click(
        card.getByRole('button', { name: 'editorialAgent.review.previous' })
      );

      expect(
        await card.findByText('Tippfehler im zweiten Absatz.')
      ).toBeInTheDocument();
    });

    it('ticks a finding off, takes it out of the counts and goes on to the next', async () => {
      const { user } = renderReview();
      const card = await openComment(user, at('first'));

      await user.click(
        card.getByRole('button', { name: 'editorialAgent.review.resolved' })
      );

      await waitFor(() => expect(resolved).toHaveBeenCalledTimes(1));
      expect(resolved.mock.calls[0][0]).toStrictEqual({
        id: 'finding-typo',
        resolved: true,
      });
      expect(
        await within(await comment()).findByText('Die Quelle der Zahl fehlt.')
      ).toBeInTheDocument();
      expect(
        document.querySelector('.MuiBadge-badge:not(.MuiBadge-invisible)')
      ).toHaveTextContent('1');
      await waitFor(() => expect(marker('first')).not.toBeInTheDocument());

      await user.click(
        within(await comment()).getByRole('button', {
          name: 'editorialAgent.review.resolved',
        })
      );

      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', commentDialog)
        ).not.toBeInTheDocument()
      );
      await waitFor(() => expect(pins()).toHaveLength(0));
    });

    it('reopens a finding that was done', async () => {
      const { user } = renderReview({
        run: withFindings({ ...typo, resolvedAt: '2026-12-15T12:05:00.000Z' }),
      });
      const overview = await openOverview(user, 'editorialAgent.button');

      await user.click(
        await overview.findByRole('checkbox', {
          name: 'editorialAgent.review.showResolved',
        })
      );
      await user.click(
        overview.getByRole('button', {
          name: 'editorialAgent.review.walkThrough',
        })
      );
      await user.click(
        within(await comment()).getByRole('button', {
          name: 'editorialAgent.review.reopen',
        })
      );

      await waitFor(() =>
        expect(resolved).toHaveBeenLastCalledWith({
          id: 'finding-typo',
          resolved: false,
        })
      );
    });

    it('finds a quote in another block than the reviewer named', async () => {
      renderReview({ run: withFindings({ ...source, blockIndex: 0 }) });

      await waitFor(() => expect(marker('second')).toBeInTheDocument());
      expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'text');
    });

    it('stays at the block and quotes the passage when it is not in the text', async () => {
      const { user } = renderReview({
        run: withFindings({ ...source, quote: 'nach Angaben von Insidern' }),
      });
      const card = await openComment(user, at('second'));

      expect(
        await card.findByText('nach Angaben von Insidern')
      ).toBeInTheDocument();
      await waitFor(() => expect(marks()).toHaveLength(1));
      expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'block');
    });

    it('keeps a finding about the whole text, or about a block that is gone, at the top', async () => {
      const { user } = renderReview({
        revisionId: 'revision-2',
        placement: { ...unchanged, positions: [0, 1, null] },
        run: withFindings(
          { ...source, quote: 'nach Angaben von Insidern' },
          { ...overall, relevance: source.relevance }
        ),
      });
      const card = await openComment(user, wholeTextPin);

      expect(pins()).toHaveLength(1);
      expect(wholeTextPin()).toHaveTextContent('2');
      expect(marks()).toHaveLength(0);
      expect(card.getByText('Die Quelle der Zahl fehlt.')).toBeInTheDocument();

      await user.click(
        card.getByRole('button', { name: 'editorialAgent.review.next' })
      );

      expect(
        await card.findByText('Der Text ist sehr lang.')
      ).toBeInTheDocument();
    });

    it('closes the finding on Escape', async () => {
      const { user } = renderReview();

      await openComment(user, at('second'));
      await user.keyboard('{Escape}');

      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', commentDialog)
        ).not.toBeInTheDocument()
      );
    });
  });

  describe('a suggested wording', () => {
    const accept = { name: 'editorialAgent.review.accept' };
    const undo = { name: 'editorialAgent.review.undo' };

    it('goes into the text with one click, and can be taken back', async () => {
      const { user } = renderReview();
      const card = await openComment(user, at('first'));

      expect(card.getByText('editorialAgent.review.replaceWith')).toBeVisible();
      expect(card.getAllByText('zurück')).toHaveLength(1);
      expect(
        card.queryByText('editorialAgent.review.suggestion')
      ).not.toBeInTheDocument();

      await user.click(card.getByRole('button', accept));

      expect(textOf('first')).toHaveValue('Die Stadt geht zurück.');
      await waitFor(() =>
        expect(resolved).toHaveBeenLastCalledWith({
          id: 'finding-typo',
          resolved: true,
        })
      );
      expect(
        await card.findByText('editorialAgent.review.appliedChanges')
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(marker('first')).toHaveAttribute('data-tone', 'success')
      );

      await user.click(card.getByRole('button', undo));

      expect(textOf('first')).toHaveValue('Die Stadt geht zurük.');
      await waitFor(() =>
        expect(resolved).toHaveBeenLastCalledWith({
          id: 'finding-typo',
          resolved: false,
        })
      );
      expect(await card.findByRole('button', accept)).toBeEnabled();
    });

    it('leads on to the next finding once it is in the text', async () => {
      const { user } = renderReview();
      const card = await openComment(user, at('first'));

      await user.click(card.getByRole('button', accept));
      await user.click(
        await card.findByRole('button', {
          name: 'editorialAgent.review.continue',
        })
      );

      expect(
        await within(await comment()).findByText('Die Quelle der Zahl fehlt.')
      ).toBeInTheDocument();
      await waitFor(() => expect(marker('first')).not.toBeInTheDocument());
    });

    it('is not guessed into place when the passage is there twice', async () => {
      const { user } = renderReview({
        run: withFindings({
          ...source,
          quote: 'Insider',
          replacement: 'Fachleute',
        }),
      });

      fireEvent.input(textOf('second'), {
        target: { value: 'Insider sagen, was Insider wissen.' },
      });

      const card = await openComment(user, at('second'));

      await user.click(card.getByRole('button', accept));

      expect(
        await screen.findByText('editorialAgent.review.acceptByHand')
      ).toBeInTheDocument();
      expect(textOf('second')).toHaveValue(
        'Insider sagen, was Insider wissen.'
      );
      expect(resolved).not.toHaveBeenCalled();
      await waitFor(() => expect(marks()).toHaveLength(2));
    });

    it('can be read, but not accepted, in a text that cannot be edited', async () => {
      const { user } = renderReview({ readOnly: true });
      const card = await openComment(user, at('first'));

      expect(card.getByText('zurück')).toBeVisible();
      expect(card.queryByRole('button', accept)).not.toBeInTheDocument();
    });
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
      const card = await openComment(user, at('second'));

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
        await card.findByText('editorialAgent.review.appliedChanges')
      ).toBeInTheDocument();

      await user.click(card.getByRole('button', undo));

      await waitFor(() =>
        expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.')
      );
      expect(textOf('title')).toHaveValue('Bern spart');
      await waitFor(() =>
        expect(resolved).toHaveBeenLastCalledWith({
          id: 'finding-vague',
          resolved: false,
        })
      );
      expect(await card.findByRole('button', apply)).toBeEnabled();
    });

    it('takes every edit back in an article that keeps its blocks in one state', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change,
        controlled: true,
      });
      const card = await openComment(user, at('second'));

      await user.click(card.getByRole('button', apply));
      await waitFor(() => expect(textOf('title')).toHaveValue('Bern zahlt'));
      expect(textOf('second')).toHaveValue('Das kostet viel.');

      await user.click(await card.findByRole('button', undo));

      await waitFor(() =>
        expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.')
      );
      expect(textOf('title')).toHaveValue('Bern spart');
    });

    it('reports back when someone has moved on in the meantime', async () => {
      const { user } = renderReview({ run: withFindings(vague), change });
      const card = await openComment(user, at('second'));

      fireEvent.click(card.getByRole('button', apply));
      fireEvent.click(card.getByRole('button', { name: 'close' }));

      expect(
        await screen.findByText('editorialAgent.review.applied')
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('dialog', commentDialog)
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', undo));

      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
    });

    it('is only offered where there is a suggestion without a wording, in a text that can be edited', async () => {
      const { user, unmount } = renderReview();

      expect(
        (await openComment(user, at('first'))).queryByRole('button', apply)
      ).not.toBeInTheDocument();
      unmount();

      const second = renderReview({
        run: withFindings(vague),
        readOnly: true,
      });

      expect(
        (await openComment(second.user, at('second'))).queryByRole(
          'button',
          apply
        )
      ).not.toBeInTheDocument();
    });

    it('says what a person has to do when the AI cannot do it', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: { edits: [], note: 'Frag beim Stadtsprecher nach.' },
      });
      const card = await openComment(user, at('second'));

      await user.click(card.getByRole('button', apply));

      expect(
        await card.findByText('Frag beim Stadtsprecher nach.')
      ).toBeVisible();
      expect(card.getByText('editorialAgent.review.declined')).toBeVisible();
      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
      expect(resolved).not.toHaveBeenCalled();
    });

    it('leaves the finding open while something is left to do', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: { ...change, note: 'Die Zahl fehlt noch.' },
      });
      const card = await openComment(user, at('second'));

      await user.click(card.getByRole('button', apply));

      expect(await card.findByText('Die Zahl fehlt noch.')).toBeVisible();
      expect(textOf('title')).toHaveValue('Bern zahlt');
      expect(card.getByText('laut Insidern viel').tagName).toBe('DEL');
      expect(card.getByText('viel').tagName).toBe('INS');
      expect(card.getByRole('button', undo)).toBeVisible();
      expect(
        card.getByRole('button', { name: 'editorialAgent.review.resolved' })
      ).toBeVisible();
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
      const card = await openComment(user, at('second'));

      await user.click(card.getByRole('button', apply));

      expect(
        await card.findByText('editorialAgent.review.applyByHand')
      ).toBeVisible();
      expect(card.getByText('egal')).toBeVisible();
      expect(textOf('title')).toHaveValue('Bern spart');
      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
      expect(resolved).not.toHaveBeenCalled();
    });

    it('finds the place when the article was saved in the meantime', async () => {
      const { user } = renderReview({ run: withFindings(vague), change });
      const card = await openComment(user, at('second'));

      // At once, so the save comes before the answer.
      fireEvent.click(card.getByRole('button', apply));
      fireEvent.click(screen.getByTestId('saveArticle'));

      await waitFor(() =>
        expect(textOf('second-saved')).toHaveValue('Das kostet viel.')
      );
      await waitFor(() =>
        expect(textOf('title-saved')).toHaveValue('Bern zahlt')
      );
    });

    it('can be tried again when the answer came while another article was open', async () => {
      const { user } = renderReview({ run: withFindings(vague), change });
      const card = await openComment(user, at('second'));

      fireEvent.click(card.getByRole('button', apply));
      fireEvent.click(screen.getByTestId('switchArticle'));
      await waitFor(() => expect(drafted).toHaveBeenCalledOnce());
      await waitFor(() => expect(pins()).toHaveLength(0));
      fireEvent.click(screen.getByTestId('switchArticle'));

      expect(
        await within(await comment()).findByRole('button', apply)
      ).toBeEnabled();
      expect(textOf('second')).toHaveValue('Das kostet laut Insidern viel.');
    });

    it('says so when the AI fails, and can be tried again', async () => {
      const { user } = renderReview({
        run: withFindings(vague),
        change: new Error('The model did not answer with the expected JSON.'),
      });
      const card = await openComment(user, at('second'));

      await user.click(card.getByRole('button', apply));

      expect(
        await screen.findByText('editorialAgent.review.applyFailed')
      ).toBeInTheDocument();
      expect(card.getByRole('button', apply)).toBeEnabled();
    });
  });

  const openRule = async (overrides: Partial<Stored> = {}) => {
    const { user } = renderReview({
      permissions: [
        CanGetArticle,
        CanRunEditorialAgent,
        CanUpdateEditorialAgent,
      ],
      ...overrides,
    });
    const card = await openComment(user, at('second'));

    await user.click(
      card.getByRole('button', { name: 'editorialAgent.review.ignore' })
    );

    const form = within(
      await screen.findByRole('dialog', {
        name: 'editorialAgent.rule.titleFromFinding',
      })
    );
    const text = form.getByRole('textbox', {
      name: /editorialAgent\.rule\.text/,
    });

    return { user, form, text };
  };

  const useDraft = 'editorialAgent.rule.useDraft';

  it('lets the AI word a rule for a finding, and saves nothing by itself', async () => {
    const { user, form, text } = await openRule({ ruleDraftDelay: SLOW });

    expect(form.getByRole('status')).toHaveTextContent(
      'editorialAgent.rule.drafting'
    );
    expect(form.getByText('Die Quelle der Zahl fehlt.')).toBeInTheDocument();
    expect(text).toHaveValue('');

    await waitFor(() => expect(text).toHaveValue(RULE_DRAFT), {
      timeout: 2 * SLOW,
    });
    expect(ruleDrafted.mock.calls).toEqual([[{ findingId: 'finding-source' }]]);
    expect(form.getByRole('status')).toHaveTextContent(
      'editorialAgent.rule.drafted'
    );
    expect(
      form.queryByRole('button', { name: useDraft })
    ).not.toBeInTheDocument();
    expect(ruled).not.toHaveBeenCalled();

    await user.click(form.getByRole('button', { name: 'close' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: 'editorialAgent.rule.titleFromFinding',
        })
      ).not.toBeInTheDocument()
    );
    expect(ruled).not.toHaveBeenCalled();
  });

  it('keeps what someone writes while the AI is still thinking', async () => {
    const { user, form, text } = await openRule({ ruleDraftDelay: SLOW });

    fireEvent.change(text, { target: { value: 'Meine Regel.' } });

    const suggestion = await form.findByRole(
      'button',
      { name: useDraft },
      { timeout: 2 * SLOW }
    );

    expect(text).toHaveValue('Meine Regel.');
    expect(form.getByText(RULE_DRAFT)).toBeInTheDocument();

    await user.click(suggestion);

    expect(text).toHaveValue(RULE_DRAFT);
  });

  it('leaves the wording to the person when the AI fails', async () => {
    const { user, form, text } = await openRule({
      ruleDraft: new Error('We.Assist answered 502'),
    });

    expect(
      await form.findByText('editorialAgent.rule.draftFailed')
    ).toBeInTheDocument();
    expect(text).toHaveValue('');

    await user.type(text, 'Meine Regel.');
    await user.click(
      form.getByRole('button', { name: 'editorialAgent.rule.save' })
    );

    await waitFor(() =>
      expect(ruled).toHaveBeenCalledWith({
        text: 'Meine Regel.',
        findingId: 'finding-source',
      })
    );
  });

  it('turns a finding into a rule for future reviews', async () => {
    const { user, form, text } = await openRule();

    await waitFor(() => expect(text).toHaveValue(RULE_DRAFT));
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

  it('leaves the rules to those who may change the assistant', async () => {
    const { user } = renderReview();
    const card = await openComment(user, at('second'));

    expect(card.getByText('Die Quelle der Zahl fehlt.')).toBeVisible();
    expect(
      card.queryByRole('button', { name: 'editorialAgent.review.ignore' })
    ).not.toBeInTheDocument();
  });

  it('follows a block that was moved after the review', async () => {
    const { user } = renderReview({
      run: withFindings({ ...source, quote: 'nach Angaben von Insidern' }),
    });

    await waitFor(() => expect(marker('second')).toBeInTheDocument());
    await user.click(screen.getByTestId('moveBlocks'));

    await waitFor(() => expect(blockTop('second')).toBe(4 * BLOCK_HEIGHT));
    await waitFor(() => expect(marker('second')).toBeInTheDocument());
    expect(pins()).toHaveLength(1);
  });

  it('finds the blocks again when the article is opened after later saves', async () => {
    renderReview({
      revisionId: 'revision-9',
      blockKeys: ['second', 'new', 'title', 'first'],
      placement: { ...unchanged, positions: [2, 3, 0] },
      run: withFindings(
        { ...typo, relevance: source.relevance, quote: 'nicht mehr da' },
        { ...source, quote: 'auch nicht' }
      ),
    });

    await waitFor(() => expect(marker('first')).toBeInTheDocument());
    expect(marker('first')).toHaveAttribute('data-tone', 'warning');
    expect(marker('second')).toHaveAttribute('data-tone', 'error');
    expect(marker('new')).not.toBeInTheDocument();
    expect(placementRequests).toHaveBeenCalledExactlyOnceWith({
      runId: 'run-1',
      revisionId: 'revision-9',
    });
  });

  it('ties the findings anew when another version of the text is loaded', async () => {
    const { user } = renderReview({
      placement: { ...unchanged, positions: [1, 2, 3] },
      run: withFindings({ ...typo, quote: null }),
    });

    await waitFor(() => expect(marker('first')).toBeInTheDocument());
    await user.click(screen.getByTestId('restoreVersion'));

    await waitFor(() => expect(marker('r-first')).toBeInTheDocument());
    expect(pins()).toHaveLength(1);
  });

  it('does not ask for places while the reviewed version is on screen', async () => {
    renderReview();

    await waitFor(() => expect(marker('first')).toBeInTheDocument());
    expect(placementRequests).not.toHaveBeenCalled();
  });

  it('stays quiet through edits and autosaves, and only flags the finding whose passage changed', async () => {
    const { user, stored } = renderReview();
    const card = await openComment(user, at('second'));
    const flag = 'editorialAgent.review.passageChanged';

    stored.placement = {
      ...unchanged,
      changedFindingIds: ['finding-source'],
      newTextShare: 4,
    };
    fireEvent.input(textOf('second'), {
      target: { value: 'Das kostet viel.' },
    });
    await user.click(screen.getByTestId('autosave'));

    expect(await card.findByText(flag)).toBeInTheDocument();
    expect(marker('first')).toBeInTheDocument();
    expect(marker('second')).toBeInTheDocument();

    await user.click(
      card.getByRole('button', { name: 'editorialAgent.review.previous' })
    );

    expect(
      await card.findByText('Tippfehler im zweiten Absatz.')
    ).toBeInTheDocument();
    expect(card.queryByText(flag)).not.toBeInTheDocument();

    const overview = await openOverview(user);

    expect(
      overview.queryByText(/savesFirst|muchIsNew/)
    ).not.toBeInTheDocument();
  });

  it('suggests another review once much of the text is new to it', async () => {
    const { user } = renderReview({
      revisionId: 'revision-9',
      placement: { ...unchanged, newTextShare: 35 },
    });
    const overview = await openOverview(user);

    expect(
      await overview.findByText('editorialAgent.review.muchIsNew')
    ).toBeVisible();
  });

  it('says so when a review finishes while the overview is closed', async () => {
    const { user, stored } = renderReview({ run: null });

    await waitFor(() =>
      expect(screen.getByTestId('loaded')).toHaveTextContent('true')
    );

    const overview = await openOverview(user, 'editorialAgent.button');

    await overview.findByRole('progressbar', {
      name: 'editorialAgent.review.progress',
    });
    await user.click(overview.getByRole('button', { name: 'close' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', overviewDialog)
      ).not.toBeInTheDocument()
    );

    stored.run = finishedSecondRun;

    expect(
      await screen.findByText('editorialAgent.review.finished')
    ).toBeInTheDocument();
  });
});
