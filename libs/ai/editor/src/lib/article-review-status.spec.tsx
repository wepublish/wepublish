import type { MockLink } from '@apollo/client/testing';
import { useQuery } from '@apollo/client/react';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type EditorialAgentReviewStatesQuery,
  type EditorialAgentReviewStatesQueryVariables,
  type LatestEditorialAgentRunQuery,
  type StartEditorialAgentRunMutation,
  type StartEditorialAgentRunMutationVariables,
  type StopEditorialAgentRunMutation,
  type StopEditorialAgentRunMutationVariables,
  EditorialAgentFindingSeverity,
  EditorialAgentReviewStatesDocument,
  EditorialAgentRunStatus,
  LatestEditorialAgentRunDocument,
  StartEditorialAgentRunDocument,
  StopEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import { renderEditorForm } from '@wepublish/form/editor/testing';
import {
  type Permission,
  CanGetArticle,
  CanRunEditorialAgent,
} from '@wepublish/permissions';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';

import {
  ArticleReviewStatus,
  useArticleReviewStates,
} from './article-review-status';

type Run = EditorialAgentReviewStatesQuery['latestEditorialAgentRuns'][number];
type Finding = Run['subAgentRuns'][number]['findings'][number];

const { Completed, Failed, Running, Stopped } = EditorialAgentRunStatus;

const finding = (relevance: number, resolved = false): Finding => ({
  __typename: 'EditorialAgentFinding',
  id: `finding-${relevance}`,
  severity: EditorialAgentFindingSeverity.Warning,
  relevance,
  resolvedAt: resolved ? '2026-12-27T10:00:00.000Z' : null,
});

const run = (
  status: EditorialAgentRunStatus,
  findings: Finding[] = []
): Run => ({
  __typename: 'EditorialAgentRun',
  id: 'run-1',
  createdAt: '2026-12-27T09:00:00.000Z',
  finishedAt: '2026-12-27T09:01:00.000Z',
  status,
  articleId: 'article-1',
  subAgentRuns: [
    {
      __typename: 'EditorialSubAgentRun',
      id: 'sub-run-1',
      name: 'Faktencheck',
      status,
      findings,
    },
  ],
});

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

const full = ({
  subAgentRuns,
  ...review
}: Run): StartEditorialAgentRunMutation['startEditorialAgentRun'] => ({
  ...review,
  articleRevisionId: 'revision-1',
  summary: null,
  subAgentRuns: subAgentRuns.map(subAgentRun => ({
    ...subAgentRun,
    subAgentId: 'sub-1',
    summary: null,
    error: null,
    model: null,
    findings: [],
  })),
});

const started =
  vi.fn<(variables: StartEditorialAgentRunMutationVariables) => void>();
const stopped =
  vi.fn<(variables: StopEditorialAgentRunMutationVariables) => void>();
const asked = vi.fn<(variables: unknown) => void>();

const ids = ['article-1', 'article-2'];

function List({ articleIds }: { articleIds: string[] }) {
  const reviews = useArticleReviewStates(articleIds, { pollInterval: 20 });

  if (!reviews.allowed) {
    return <p>no column</p>;
  }

  return (
    <ul>
      {articleIds.map(id => (
        <li
          key={id}
          aria-label={id}
        >
          <ArticleReviewStatus
            articleId={id}
            title={`Titel ${id}`}
            reviews={reviews}
          />
        </li>
      ))}
    </ul>
  );
}

// What the article shows when it is opened from the list.
function OpenedArticle() {
  const { data } = useQuery(LatestEditorialAgentRunDocument, {
    variables: { articleId: 'article-1' },
  });

  return (
    <output>{data?.latestEditorialAgentRun?.status ?? 'no review'}</output>
  );
}

const renderList = (
  first: Run | null,
  {
    permissions = [CanGetArticle, CanRunEditorialAgent],
    articleIds = ids,
    fails = false,
    startError = '',
  } = {}
) => {
  const stored = { run: first };
  const mocks = [
    {
      request: {
        query: EditorialAgentReviewStatesDocument,
        variables: () => true,
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: EditorialAgentReviewStatesQueryVariables) => {
        asked(variables);

        if (fails) {
          return { errors: [{ message: 'nope' }] };
        }

        return {
          data: {
            __typename: 'Query',
            latestEditorialAgentRuns: stored.run ? [stored.run] : [],
          } satisfies EditorialAgentReviewStatesQuery,
        };
      },
    },
    {
      request: {
        query: LatestEditorialAgentRunDocument,
        variables: () => true,
      },
      result: {
        data: {
          __typename: 'Query',
          latestEditorialAgentRun: null,
        } satisfies LatestEditorialAgentRunQuery,
      },
    },
    {
      request: { query: StartEditorialAgentRunDocument, variables: () => true },
      result: (variables: StartEditorialAgentRunMutationVariables) => {
        started(variables);

        if (startError) {
          return { errors: [{ message: startError }] };
        }

        stored.run = { ...run(Running), id: 'run-2' };

        return {
          data: {
            __typename: 'Mutation',
            startEditorialAgentRun: full(stored.run),
          } satisfies StartEditorialAgentRunMutation,
        };
      },
    },
    {
      request: { query: StopEditorialAgentRunDocument, variables: () => true },
      result: (variables: StopEditorialAgentRunMutationVariables) => {
        stopped(variables);
        stored.run = run(Stopped);

        return {
          data: {
            __typename: 'Mutation',
            stopEditorialAgentRun: full(stored.run),
          } satisfies StopEditorialAgentRunMutation,
        };
      },
    },
  ] as MockLink.MockedResponse[];

  const { user } = renderEditorForm(
    <AuthContext.Provider value={sessionWith(permissions)}>
      <List articleIds={articleIds} />
      <OpenedArticle />
    </AuthContext.Provider>,
    { mocks }
  );

  return { stored, user };
};

const cell = (id: string) => screen.getByRole('listitem', { name: id });
const key = (name: string) => `editorialAgent.status.${name}`;

describe('review status in the list of articles', () => {
  beforeEach(() => {
    asked.mockClear();
    started.mockClear();
    stopped.mockClear();
  });

  it('asks once for the whole page and tells reviewed from unreviewed articles', async () => {
    renderList(run(Completed, [finding(80)]));

    await waitFor(() =>
      expect(cell('article-1')).toHaveTextContent(
        'editorialAgent.review.openCount'
      )
    );
    expect(cell('article-2')).toHaveTextContent(key('never'));
    expect(asked.mock.calls).toEqual([[{ articleIds: ids }]]);
  });

  it.each([
    ['done', run(Completed, [finding(80, true)])],
    ['done', run(Completed)],
    ['running', run(Running)],
    ['stopped', run(Stopped)],
    ['failed', run(Failed)],
  ])('says %s', async (name, review) => {
    renderList(review);

    await waitFor(() => expect(cell('article-1')).toHaveTextContent(key(name)));
  });

  it('follows a review that is still running', async () => {
    const { stored } = renderList(run(Running));

    await waitFor(() =>
      expect(cell('article-1')).toHaveTextContent(key('running'))
    );

    stored.run = run(Completed);

    await waitFor(() =>
      expect(cell('article-1')).toHaveTextContent(key('done'))
    );
  });

  describe('reviewing from the list', () => {
    const action = (name: string) =>
      within(cell('article-1')).findByRole('button', {
        name: `editorialAgent.review.${name}: Titel article-1`,
      });

    it('starts a review of an article that was never reviewed', async () => {
      const { user } = renderList(null);

      expect(await screen.findByText('no review')).toBeInTheDocument();
      await user.click(await action('start'));

      await waitFor(() =>
        expect(cell('article-1')).toHaveTextContent(key('running'))
      );
      expect(started.mock.calls).toEqual([[{ articleId: 'article-1' }]]);
      expect(cell('article-2')).toHaveTextContent(key('never'));
      // The article itself knows about it, too.
      expect(screen.getByText(Running)).toBeInTheDocument();
    });

    it('reviews again', async () => {
      const { user } = renderList(run(Completed, [finding(80)]));

      await user.click(await action('restart'));

      await waitFor(() =>
        expect(cell('article-1')).toHaveTextContent(key('running'))
      );
      expect(started).toHaveBeenCalledTimes(1);
    });

    it('stops a review', async () => {
      const { user } = renderList(run(Running));

      await user.click(await action('stop'));

      await waitFor(() =>
        expect(cell('article-1')).toHaveTextContent(key('stopped'))
      );
      expect(stopped.mock.calls).toEqual([[{ id: 'run-1' }]]);
    });

    it('tells in plain words why a review could not start', async () => {
      const { user } = renderList(null, {
        startError: 'The article has no text to review.',
      });

      await user.click(await action('start'));

      expect(
        await screen.findByText('editorialAgent.review.noText')
      ).toBeInTheDocument();
      expect(cell('article-1')).toHaveTextContent(key('never'));
    });
  });

  it('claims nothing while loading or when it cannot be read', async () => {
    renderList(null, { fails: true });

    expect(cell('article-1')).toBeEmptyDOMElement();
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await waitFor(() => expect(cell('article-1')).toBeEmptyDOMElement());
    expect(screen.queryByText(key('never'))).not.toBeInTheDocument();
  });

  it('is not there for a role that may not review, and asks the API nothing', async () => {
    renderList(null, { permissions: [CanGetArticle] });

    expect(screen.getByText('no column')).toBeInTheDocument();
    expect(asked).not.toHaveBeenCalled();
  });

  it('asks nothing for an empty list', () => {
    renderList(null, { articleIds: [] });

    expect(asked).not.toHaveBeenCalled();
  });
});
