import '@testing-library/jest-dom/vitest';

import { CombinedGraphQLErrors } from '@apollo/client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { renderWithTheme } from '../templates/testUtils';
import { PageEditor } from './pageEditor';

const queries = vi.hoisted(() => ({
  page: vi.fn(),
  pageTemplate: vi.fn(),
}));

const updates = vi.hoisted(() => ({
  variables: [] as Record<string, unknown>[],
  refusals: [] as unknown[],
  finishes: [] as (() => void)[],
  revision: 1,
}));

const autosave = vi.hoisted(() => ({
  onAutosave: undefined as undefined | (() => Promise<unknown>),
  enabled: [] as boolean[],
}));

const captured = vi.hoisted(() => ({
  blocks: [] as unknown[],
  onBlocksChange: undefined as undefined | ((blocks: unknown[]) => void),
  metadataPanel: undefined as
    | undefined
    | {
        value: { slug?: string; title?: string; description?: string };
        onCreateTemplate?: () => void;
      },
}));

const titleBlock = (title: string) => ({
  __typename: 'TitleBlock',
  type: 'title',
  blockStyle: null,
  disabled: false,
  preTitle: null,
  title,
  lead: null,
});

const page = {
  __typename: 'Page',
  id: 'page-1',
  slug: 'about',
  url: 'https://example.com/about',
  previewUrl: 'https://example.com/about?preview',
  hidden: false,
  tags: [],
  draft: { id: 'rev-1' },
  published: null,
  pending: null,
  latest: {
    __typename: 'PageRevision',
    id: 'rev-1',
    createdAt: '2026-09-30T10:00:00.000Z',
    publishedAt: null,
    title: 'About us',
    description: 'About the team',
    seoTitle: null,
    seoDescription: null,
    image: null,
    socialMediaTitle: null,
    socialMediaDescription: null,
    socialMediaImage: null,
    properties: [],
    blocks: [titleBlock('Page Block')],
  },
};

const pageTemplate = {
  __typename: 'PageTemplate',
  id: 'template-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  modifiedAt: '2026-01-01T00:00:00.000Z',
  blockTemplate: {
    __typename: 'BlockTemplate',
    id: 'block-template-1',
    name: 'Landing',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    blocks: [titleBlock('Template Block')],
  },
  metadata: {
    __typename: 'PageTemplateMetadata',
    title: 'Template Title',
    description: 'Template Description',
    seoTitle: null,
    seoDescription: null,
    hidden: false,
    socialMediaTitle: null,
    socialMediaDescription: null,
    tags: [],
    image: null,
    socialMediaImage: null,
    properties: [],
  },
};

const revisionList = vi.hoisted(() => ({
  data: undefined,
  loading: false,
  refetch: () => undefined,
  fetchMore: () => undefined,
}));

vi.mock('@apollo/client/react', async importOriginal => {
  const { routeApolloByOperation } = await import('../templates/testUtils');
  const actual = await importOriginal<typeof import('@apollo/client/react')>();

  return {
    ...routeApolloByOperation(actual, {
      queries: {
        Page: options => queries.page(options),
        PageTemplate: options => queries.pageTemplate(options),
        PageRevisionList: () => revisionList,
      },
      mutations: {
        UpdatePage: () => [
          ({ variables }: { variables: Record<string, unknown> }) => {
            updates.variables.push(variables);
            const refusal = updates.refusals.shift();

            return new Promise((resolve, reject) =>
              updates.finishes.push(() =>
                refusal ?
                  reject(refusal)
                : resolve({
                    data: {
                      updatePage: {
                        id: 'page-1',
                        latest: { id: `rev-${++updates.revision}` },
                      },
                    },
                  })
              )
            );
          },
          { loading: false },
        ],
      },
    }),
    useLazyQuery: () => [vi.fn(), { data: undefined }],
  };
});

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
    value,
    onChange,
  }: {
    value: unknown[];
    onChange: (blocks: unknown[]) => void;
  }) => {
    captured.blocks = value;
    captured.onBlocksChange = onChange;
    return null;
  },
  TeaserOverviewPanel: () => null,
  PageMetadataPanel: (props: typeof captured.metadataPanel) => {
    captured.metadataPanel = props;
    return null;
  },
  VersionHistory: () => null,
  PublishPagePanel: () => null,
  RevisionContentPreview: () => null,
}));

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

vi.mock(
  'react-i18next',
  async () => (await import('../templates/testUtils')).translationMock
);

function CurrentLocation() {
  const { pathname, search } = useLocation();

  return <div data-testid="location">{`${pathname}${search}`}</div>;
}

const renderEditor = (path: string) =>
  renderWithTheme(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/pages/create"
          element={<PageEditor />}
        />
        <Route
          path="/pages/edit/:id"
          element={<PageEditor />}
        />
        <Route
          path="*"
          element={<CurrentLocation />}
        />
      </Routes>
    </MemoryRouter>
  );

// Results are kept stable across renders, as the editor repopulates from every
// new result.
const skipped = { data: undefined, loading: false, refetch: vi.fn() };
const pageResult = { data: { page }, loading: false, refetch: vi.fn() };
const pageTemplateResult = { data: { pageTemplate }, loading: false };

const openMetadata = () =>
  fireEvent.click(
    screen.getByRole('button', { name: /pageEditor.overview.metadata/ })
  );

beforeEach(() => {
  vi.clearAllMocks();
  captured.blocks = [];
  captured.metadataPanel = undefined;
  queries.page.mockImplementation(({ skip }: { skip?: boolean }) =>
    skip ? skipped : pageResult
  );
  queries.pageTemplate.mockImplementation(({ skip }: { skip?: boolean }) =>
    skip ? skipped : pageTemplateResult
  );
});

describe('PageEditor', () => {
  it('should start a new page without blocks', () => {
    renderEditor('/pages/create');

    expect(queries.pageTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ skip: true })
    );
    expect(captured.blocks).toEqual([]);
  });

  it('should start a new page from a page template', () => {
    renderEditor('/pages/create?templateId=template-1');
    openMetadata();

    expect(queries.pageTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { id: 'template-1' }, skip: false })
    );
    expect(captured.blocks).toEqual([
      expect.objectContaining({
        value: expect.objectContaining({ title: 'Template Block' }),
      }),
    ]);
    expect(captured.metadataPanel?.value).toEqual(
      expect.objectContaining({
        slug: '',
        title: 'Template Title',
        description: 'Template Description',
      })
    );
  });

  it('should show that the page template is loading', () => {
    const loading = { data: undefined, loading: true };
    queries.pageTemplate.mockReturnValue(loading);

    renderEditor('/pages/create?templateId=template-1');

    expect(
      screen.getByText('pageEditor.overview.loadingTemplate')
    ).toBeInTheDocument();
  });

  it('should load an existing page', () => {
    renderEditor('/pages/edit/page-1');
    openMetadata();

    expect(captured.metadataPanel?.value).toEqual(
      expect.objectContaining({
        slug: 'about',
        title: 'About us',
        description: 'About the team',
      })
    );
    expect(captured.blocks).toEqual([
      expect.objectContaining({
        value: expect.objectContaining({ title: 'Page Block' }),
      }),
    ]);
  });

  it('should create a page template from an existing page', () => {
    renderEditor('/pages/edit/page-1');
    openMetadata();

    act(() => captured.metadataPanel?.onCreateTemplate?.());

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/pages/templates/create?fromPage=page-1'
    );
  });

  it('should not create a page template from an unsaved page', () => {
    renderEditor('/pages/create');
    openMetadata();

    expect(captured.metadataPanel).toBeDefined();
    expect(captured.metadataPanel?.onCreateTemplate).toBeUndefined();
  });
});

describe('PageEditor and what others saved meanwhile', () => {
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
    updates.variables.length = 0;
    updates.refusals.length = 0;
    updates.finishes.length = 0;
    updates.revision = 1;
    autosave.enabled.length = 0;
  });

  const save = () => {
    act(() => {
      captured.onBlocksChange?.([]);
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'save, pageEditor.unsavedChanges' })
    );
  };

  const finishUpdate = (index: number) =>
    act(async () => {
      updates.finishes[index]();
    });

  it('saves on top of the revision it shows', async () => {
    renderEditor('/pages/edit/page-1');
    save();

    expect(updates.variables).toEqual([
      expect.objectContaining({ id: 'page-1', baseRevisionId: 'rev-1' }),
    ]);

    await finishUpdate(0);
  });

  it('saves one after the other, each on top of what the one before saved', async () => {
    renderEditor('/pages/edit/page-1');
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
    renderEditor('/pages/edit/page-1');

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
    expect(updates.variables[1]).toMatchObject({ id: 'page-1' });
    expect(updates.variables[1]['baseRevisionId']).toBeUndefined();

    await finishUpdate(1);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(autosave.enabled.at(-1)).toBe(true);
  });

  it('shows the newer version instead when the person chooses so', async () => {
    updates.refusals.push(conflict);
    renderEditor('/pages/edit/page-1');
    save();
    await finishUpdate(0);

    fireEvent.click(
      screen.getByRole('button', { name: 'revisionConflict.reload' })
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(pageResult.refetch).toHaveBeenCalledWith({ id: 'page-1' });
    expect(updates.variables).toHaveLength(1);
  });
});
