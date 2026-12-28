import { CombinedGraphQLErrors } from '@apollo/client';
import { createTheme, ThemeProvider } from '@mui/material';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ReactNode, useState, useSyncExternalStore } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { ArticleEditor } from './articleEditor';

const updateArticleCalls = vi.hoisted(() => [] as (() => void)[]);
const mutationCalls = vi.hoisted(() => [] as (string | undefined)[]);
const updates = vi.hoisted(() => ({
  variables: [] as Record<string, unknown>[],
  refusals: [] as unknown[],
  revision: 1,
  // What a mutation writes into the cache before its caller goes on.
  onDiscard: undefined as undefined | (() => void),
}));

function useFakeMutation(name: string | undefined, resolveLater = false) {
  const [loading, setLoading] = useState(false);

  const mutate = ({
    variables,
  }: { variables?: Record<string, unknown> } = {}) => {
    mutationCalls.push(name);
    setLoading(true);

    const refusal = resolveLater ? updates.refusals.shift() : undefined;

    if (resolveLater) {
      updates.variables.push(variables ?? {});
    }

    return new Promise((resolve, reject) => {
      const finish = () => {
        setLoading(false);

        if (refusal) {
          reject(refusal);
          return;
        }

        resolve({
          data: {
            updateArticle: {
              id: 'article-1',
              latest: { id: `rev-${++updates.revision}` },
            },
          },
        });
      };

      if (resolveLater) {
        updateArticleCalls.push(finish);
      } else {
        if (name === 'DiscardArticleDraft') {
          updates.onDiscard?.();
        }

        finish();
      }
    });
  };

  return [mutate, { loading }] as const;
}

const article = {
  id: 'article-1',
  slug: 'slug',
  url: 'https://example.com/a/slug',
  previewUrl: 'https://example.com/a/slug?preview',
  shared: false,
  hidden: false,
  disableComments: false,
  likes: 0,
  paywallId: null,
  trackingPixels: [],
  tags: [],
  draft: { id: 'rev-1' },
  published: null,
  pending: null,
  peer: null,
  latest: {
    id: 'rev-1',
    createdAt: '2026-09-30T10:00:00.000Z',
    publishedAt: null,
    preTitle: '',
    title: 'Title',
    lead: '',
    seoTitle: '',
    seoDescription: '',
    breaking: false,
    authors: [],
    image: null,
    blocks: [],
    properties: [],
    hideAuthor: false,
    canonicalUrl: '',
    socialMediaTitle: '',
    socialMediaDescription: '',
    socialMediaAuthors: [],
    socialMediaImage: null,
  },
};

const articleQueryResult = {
  data: { article },
  loading: false,
  refetch: vi.fn(),
};

// The React Compiler memoises the fake `useQuery`, so a new answer has to reach
// its reader as a store update.
const articleListeners = new Set<() => void>();

const listenToArticle = (listener: () => void) => {
  articleListeners.add(listener);

  return () => articleListeners.delete(listener);
};

const answerWith = (data: typeof articleQueryResult.data) => {
  articleQueryResult.data = data;
  articleListeners.forEach(listener => listener());
};

const revisionListQueryResult = {
  data: undefined,
  loading: false,
  refetch: vi.fn(),
  fetchMore: vi.fn(),
};

const latestReviewQueryResult = {
  data: {
    latestEditorialAgentRun: {
      __typename: 'EditorialAgentRun',
      id: 'run-1',
      createdAt: '2026-12-15T12:00:00.000Z',
      finishedAt: '2026-12-15T12:01:00.000Z',
      summary: null,
      status: 'COMPLETED',
      articleId: 'article-1',
      articleRevisionId: 'rev-1',
      subAgentRuns: [
        {
          __typename: 'EditorialSubAgentRun',
          id: 'sub-run-1',
          subAgentId: 'sub-1',
          name: 'Rechtschreibung',
          status: 'COMPLETED',
          summary: null,
          error: null,
          model: 'claude-opus-5-5',
          findings: [
            {
              __typename: 'EditorialAgentFinding',
              id: 'finding-1',
              severity: 'WARNING',
              relevance: 60,
              blockIndex: null,
              quote: null,
              message: 'Tippfehler im Lead.',
              suggestion: null,
              resolvedAt: null,
            },
          ],
        },
      ],
    },
  },
  loading: false,
  startPolling: vi.fn(),
  stopPolling: vi.fn(),
};

// The editor drives Apollo through the generated documents, so the fakes are
// picked by operation name. Importing the documents here would deadlock: they
// live in a module that itself imports the module being mocked.
const operationName = (document: unknown) =>
  (
    document as {
      definitions?: {
        kind: string;
        name?: { value: string };
      }[];
    }
  )?.definitions?.find(definition => definition.kind === 'OperationDefinition')
    ?.name?.value;

vi.mock('@apollo/client/react', async importOriginal => {
  const actual = await importOriginal<typeof import('@apollo/client/react')>();

  return {
    ...actual,
    useQuery: (document: unknown) => {
      const articleData = useSyncExternalStore(
        listenToArticle,
        () => articleQueryResult.data
      );

      switch (operationName(document)) {
        case 'Article':
          return { ...articleQueryResult, data: articleData };

        case 'ArticleRevisionList':
          return revisionListQueryResult;

        case 'LatestEditorialAgentRun':
          return latestReviewQueryResult;

        default:
          return {};
      }
    },
    useLazyQuery: () => [vi.fn(), { data: undefined }],
    // Only the update is kept in flight; the rest resolve immediately.
    useMutation: (document: unknown) =>
      useFakeMutation(
        operationName(document),
        operationName(document) === 'UpdateArticle'
      ),
  };
});

const blockListProps = vi.hoisted(() => ({
  disabled: [] as boolean[],
  onChange: undefined as undefined | ((blocks: unknown[]) => void),
}));

const validation = vi.hoisted(() => ({
  fail: false,
  snackbar: vi.fn(),
  focus: vi.fn(),
}));

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...((await importOriginal()) as object),
  createCheckedPermissionComponent:
    () =>
    <T,>(component: T) =>
      component,
  PermissionControl: ({ children }: { children?: unknown }) => children,
  useAuthorisation: () => true,
  useUnsavedChangesDialog: () => undefined,
  BlockList: ({
    disabled,
    onChange,
  }: {
    disabled?: boolean;
    onChange: (blocks: unknown[]) => void;
  }) => {
    blockListProps.disabled.push(!!disabled);
    blockListProps.onChange = onChange;
    return null;
  },
  EditorValidationProvider: ({
    runAllRef,
    children,
  }: {
    runAllRef: { current: () => unknown };
    children?: unknown;
  }) => {
    if (validation.fail) {
      runAllRef.current = () => ({
        ok: false,
        failures: [
          { id: 'block', summary: 'Broken block', focus: validation.focus },
        ],
      });
    }
    return children;
  },
  enqueueSnackbar: validation.snackbar,
  ArticleMetadataPanel: () => null,
  VersionHistory: () => null,
  PublishArticlePanel: () => null,
  RevisionContentPreview: () => null,
}));

const autosave = vi.hoisted(() => ({
  onAutosave: undefined as undefined | (() => Promise<unknown>),
  enabled: [] as boolean[],
}));

const reviewedVersions = vi.hoisted(() => [] as (number | undefined)[]);

vi.mock('@wepublish/ai/editor', async importOriginal => {
  const actual = await importOriginal<typeof import('@wepublish/ai/editor')>();

  return {
    ...actual,
    useEditorialAgentReview: (
      options: Parameters<typeof actual.useEditorialAgentReview>[0]
    ) => {
      reviewedVersions.push(options.textVersion);

      return actual.useEditorialAgentReview(options);
    },
  };
});

vi.mock('../../useAutosave', () => ({
  useAutosave: ({
    onAutosave,
    enabled,
  }: {
    onAutosave: () => Promise<unknown>;
    enabled: boolean;
  }) => {
    autosave.onAutosave = onAutosave;
    autosave.enabled.push(enabled);
    return { markSaved: () => undefined };
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
  Trans: ({ children }: { children?: unknown }) => children,
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));

const theme = createTheme({ cssVariables: true });

const renderWithTheme = (ui: ReactNode) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

describe('ArticleEditor autosave', () => {
  beforeEach(() => {
    localStorage.clear();
    autosave.enabled.length = 0;
  });

  it('keeps the blocks editable while an autosave is in flight', async () => {
    renderWithTheme(
      <MemoryRouter initialEntries={['/articles/edit/article-1']}>
        <Routes>
          <Route
            path="/articles/edit/:id"
            element={<ArticleEditor />}
          />
        </Routes>
      </MemoryRouter>
    );

    blockListProps.disabled.length = 0;

    let saving: Promise<unknown> | undefined;
    act(() => {
      saving = autosave.onAutosave?.();
    });

    expect(updateArticleCalls).toHaveLength(1);
    expect(blockListProps.disabled.length).toBeGreaterThan(0);
    expect(blockListProps.disabled).not.toContain(true);

    await act(async () => {
      updateArticleCalls[0]();
      await saving;
    });

    expect(blockListProps.disabled).not.toContain(true);
  });

  it('stops autosaving when the header toggle is turned off', async () => {
    renderWithTheme(
      <MemoryRouter initialEntries={['/articles/edit/article-1']}>
        <Routes>
          <Route
            path="/articles/edit/:id"
            element={<ArticleEditor />}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(autosave.enabled.at(-1)).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: 'autosave.label' }));
    });

    expect(autosave.enabled.at(-1)).toBe(false);
  });
});

describe('ArticleEditor and what others saved meanwhile', () => {
  const conflict = new CombinedGraphQLErrors({
    errors: [
      {
        message: 'The newest revision is rev-9, not rev-1',
        extensions: { status: 409 },
      },
    ],
  });

  beforeEach(() => {
    localStorage.clear();
    updateArticleCalls.length = 0;
    updates.variables.length = 0;
    updates.refusals.length = 0;
    updates.revision = 1;
    autosave.enabled.length = 0;
    articleQueryResult.refetch.mockClear();
  });

  afterEach(() => {
    articleQueryResult.data = { article };
    updates.onDiscard = undefined;
  });

  const renderEditor = () =>
    renderWithTheme(
      <MemoryRouter initialEntries={['/articles/edit/article-1']}>
        <Routes>
          <Route
            path="/articles/edit/:id"
            element={<ArticleEditor />}
          />
        </Routes>
      </MemoryRouter>
    );

  const save = () => {
    act(() => {
      blockListProps.onChange?.([]);
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'save, articleEditor.unsavedChanges',
      })
    );
  };

  const finishUpdate = (index: number) =>
    act(async () => {
      updateArticleCalls[index]();
    });

  it('saves on top of the revision it shows', async () => {
    renderEditor();
    save();

    expect(updates.variables).toEqual([
      expect.objectContaining({ id: 'article-1', baseRevisionId: 'rev-1' }),
    ]);

    await finishUpdate(0);
  });

  it('saves one after the other, each on top of what the one before saved', async () => {
    renderEditor();
    save();

    let autosaving: Promise<unknown> | undefined;
    act(() => {
      autosaving = autosave.onAutosave?.();
    });

    expect(updates.variables).toHaveLength(1);

    await finishUpdate(0);
    await waitFor(() => expect(updates.variables).toHaveLength(2));

    expect(updates.variables[1]).toMatchObject({ baseRevisionId: 'rev-2' });

    await finishUpdate(1);
    await act(async () => {
      await autosaving;
    });
  });

  it('asks before it replaces what somebody else saved meanwhile, and stops autosaving until then', async () => {
    updates.refusals.push(conflict);
    renderEditor();

    expect(autosave.enabled.at(-1)).toBe(true);

    save();
    await finishUpdate(0);

    expect(
      screen.getByRole('dialog', { name: 'revisionConflict.title' })
    ).toBeTruthy();
    expect(autosave.enabled.at(-1)).toBe(false);

    fireEvent.click(
      screen.getByRole('button', { name: 'revisionConflict.overwrite' })
    );

    await waitFor(() => expect(updates.variables).toHaveLength(2));
    expect(updates.variables[1]).toMatchObject({ id: 'article-1' });
    expect(updates.variables[1]['baseRevisionId']).toBeUndefined();

    await finishUpdate(1);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(autosave.enabled.at(-1)).toBe(true);
  });

  it('shows the newer version instead when the person chooses so', async () => {
    updates.refusals.push(conflict);
    renderEditor();
    save();
    await finishUpdate(0);

    fireEvent.click(
      screen.getByRole('button', { name: 'revisionConflict.reload' })
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(articleQueryResult.refetch).toHaveBeenCalledWith({
      id: 'article-1',
    });
    expect(updates.variables).toHaveLength(1);
  });

  const showRevision = (id: string) =>
    answerWith({
      article: { ...article, latest: { ...article.latest, id } },
    });

  it('tells the review once the newer version is on screen, and not after a save', async () => {
    articleQueryResult.refetch.mockImplementationOnce(async () =>
      showRevision('rev-2')
    );
    renderEditor();
    save();
    await finishUpdate(0);

    expect(reviewedVersions.at(-1)).toBe(0);

    articleQueryResult.refetch.mockImplementationOnce(async () =>
      showRevision('rev-9')
    );
    updates.refusals.push(conflict);
    save();
    await finishUpdate(1);
    fireEvent.click(
      screen.getByRole('button', { name: 'revisionConflict.reload' })
    );

    await waitFor(() => expect(reviewedVersions.at(-1)).toBe(1));
  });

  it('tells the review when the answer to discarding a draft already brings the published text', async () => {
    articleQueryResult.data = {
      article: { ...article, published: { id: 'rev-0' } as never },
    };
    updates.onDiscard = () => showRevision('rev-0');
    renderEditor();

    // An autosave keeps the blocks on screen as they are.
    let autosaving: Promise<unknown> | undefined;
    act(() => {
      autosaving = autosave.onAutosave?.();
    });
    await finishUpdate(0);
    await act(async () => {
      await autosaving;
    });

    fireEvent.click(
      await screen.findByRole('button', { name: 'discardDraft.button' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'discardDraft.confirm.confirm' })
    );

    await waitFor(() => expect(reviewedVersions.at(-1)).toBe(1));
  });
});

describe('ArticleEditor copy link', () => {
  const writeText = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
  });

  afterEach(() => {
    article.published = null;
  });

  const renderEditor = () =>
    renderWithTheme(
      <MemoryRouter initialEntries={['/articles/edit/article-1']}>
        <Routes>
          <Route
            path="/articles/edit/:id"
            element={<ArticleEditor />}
          />
        </Routes>
      </MemoryRouter>
    );

  it('is hidden for unpublished articles', () => {
    renderEditor();

    expect(
      screen.queryByRole('button', { name: 'copyLink.button' })
    ).toBeNull();
  });

  it('copies the url of published articles', async () => {
    (article as { published: unknown }).published = { id: 'rev-0' };
    renderEditor();

    fireEvent.click(screen.getByRole('button', { name: 'copyLink.button' }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('https://example.com/a/slug')
    );
  });
});

describe('ArticleEditor save state', () => {
  afterEach(() => {
    validation.fail = false;
    validation.snackbar.mockClear();
    validation.focus.mockClear();
  });

  const renderEditor = () =>
    renderWithTheme(
      <MemoryRouter initialEntries={['/articles/edit/article-1']}>
        <Routes>
          <Route
            path="/articles/edit/:id"
            element={<ArticleEditor />}
          />
        </Routes>
      </MemoryRouter>
    );

  it('announces unsaved changes in the save button name', () => {
    renderEditor();

    expect(screen.getByRole('button', { name: 'save' })).toBeTruthy();

    act(() => {
      blockListProps.onChange?.([]);
    });

    expect(
      screen.getByRole('button', {
        name: 'save, articleEditor.unsavedChanges',
      })
    ).toBeTruthy();
  });

  it('announces an unpublished draft in the publish button name', () => {
    renderEditor();

    expect(
      screen.getByRole('button', {
        name: 'articleEditor.overview.publish, articleEditor.unpublishedChanges',
      })
    ).toBeTruthy();
  });

  it('keeps validation errors on screen until dismissed', () => {
    validation.fail = true;
    renderEditor();

    act(() => {
      blockListProps.onChange?.([]);
    });

    fireEvent.click(
      screen.getByRole('button', {
        name: 'save, articleEditor.unsavedChanges',
      })
    );

    expect(validation.snackbar).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ variant: 'error', autoHideDuration: null })
    );
  });

  it('moves focus to the first failing block when validation fails', () => {
    validation.fail = true;
    renderEditor();

    act(() => {
      blockListProps.onChange?.([]);
    });

    fireEvent.click(
      screen.getByRole('button', {
        name: 'save, articleEditor.unsavedChanges',
      })
    );

    expect(validation.focus).toHaveBeenCalledTimes(1);
  });

  it('has a page heading', () => {
    renderEditor();

    expect(
      screen.getByRole('heading', { level: 1, name: 'articleEditor.title' })
    ).toBeTruthy();
  });
});

describe('ArticleEditor editorial assistant', () => {
  const reviewed = 'editorialAgent.button, editorialAgent.review.openCount';

  const renderEditor = (route = '/articles/edit/article-1') =>
    renderWithTheme(
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route
            path="/articles/edit/:id"
            element={<ArticleEditor />}
          />
          <Route
            path="/articles/create"
            element={<ArticleEditor />}
          />
        </Routes>
      </MemoryRouter>
    );

  beforeEach(() => {
    mutationCalls.length = 0;
  });

  it('offers the review of a saved article and leads to its findings', async () => {
    renderEditor();

    fireEvent.click(screen.getByRole('button', { name: reviewed }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'editorialAgent.review.walkThrough',
      })
    );

    expect(await screen.findByText('Tippfehler im Lead.')).toBeTruthy();
    expect(mutationCalls).not.toContain('StartEditorialAgentRun');
  });

  it('does not offer a review before the article exists', () => {
    renderEditor('/articles/create');

    expect(screen.getByRole('button', { name: 'create' })).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /^editorialAgent\.button/ })
    ).toBeNull();
  });

  it('saves unsaved changes before it reviews again', async () => {
    renderEditor();

    act(() => {
      blockListProps.onChange?.([]);
    });

    const savesBefore = updateArticleCalls.length;

    fireEvent.click(screen.getByRole('button', { name: reviewed }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'editorialAgent.review.restart',
      })
    );

    await waitFor(() =>
      expect(updateArticleCalls).toHaveLength(savesBefore + 1)
    );
    expect(mutationCalls).not.toContain('StartEditorialAgentRun');

    await act(async () => {
      updateArticleCalls.at(-1)?.();
    });

    await waitFor(() =>
      expect(mutationCalls).toContain('StartEditorialAgentRun')
    );
  });

  it('does not review a text that failed its own checks', async () => {
    validation.fail = true;
    renderEditor();

    act(() => {
      blockListProps.onChange?.([]);
    });

    const savesBefore = updateArticleCalls.length;

    fireEvent.click(screen.getByRole('button', { name: reviewed }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'editorialAgent.review.restart',
      })
    );

    await waitFor(() => expect(validation.focus).toHaveBeenCalled());
    expect(updateArticleCalls).toHaveLength(savesBefore);
    expect(mutationCalls).not.toContain('StartEditorialAgentRun');

    validation.fail = false;
    validation.snackbar.mockClear();
    validation.focus.mockClear();
  });
});
