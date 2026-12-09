import { MockedProvider } from '@apollo/client/testing/react';
import { MockedResponse } from '@apollo/client/testing';
import { createTheme, ThemeProvider } from '@mui/material';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  ArticleListDocument,
  TagDocument,
  TagType,
  TeaserListBlockSort,
  TeaserType,
} from '@wepublish/editor/api';
import { GraphQLError } from 'graphql';

import { TeaserListBlockValue } from '../blocks/types';
import { TeaserListConfigPanel } from './teaserListConfigPanel';

const theme = createTheme({ cssVariables: true });

const tag = (id: string, name: string) => ({
  request: { query: TagDocument, variables: { id } },
  result: {
    data: {
      tag: {
        __typename: 'Tag',
        id,
        tag: name,
        description: null,
        type: TagType.Article,
        main: false,
        url: '',
        color: null,
      },
    },
  },
});

const missingTag = (id: string) => ({
  request: { query: TagDocument, variables: { id } },
  result: {
    errors: [
      new GraphQLError(`Tag with id ${id} was not found.`, {
        extensions: { code: 'INTERNAL_SERVER_ERROR', status: 404 },
      }),
    ],
  },
});

const unreachableTag = (id: string) => ({
  request: { query: TagDocument, variables: { id } },
  error: new Error('Failed to fetch'),
});

const articles = (ids: string[], found: string[]) => ({
  request: {
    query: ArticleListDocument,
    variables: { filter: { ids, includeHidden: true }, take: ids.length },
  },
  result: {
    data: {
      articles: {
        __typename: 'PaginatedArticles',
        nodes: found.map(id => ({ __typename: 'Article', id })),
        pageInfo: {
          __typename: 'PageInfo',
          startCursor: null,
          endCursor: null,
          hasNextPage: false,
          hasPreviousPage: false,
        },
        totalCount: found.length,
      },
    },
  },
});

const renderPanel = ({
  where,
  mocks = [],
}: {
  where?: object;
  mocks?: MockedResponse[];
} = {}) => {
  const onSelect = vi.fn();

  render(
    <MockedProvider mocks={mocks}>
      <ThemeProvider theme={theme}>
        <TeaserListConfigPanel
          value={
            {
              title: '',
              teaserType: TeaserType.Article,
              sort: TeaserListBlockSort.PublishedAt,
              skip: 0,
              take: 6,
              filter: { tags: [], tagObjects: [], where },
              teasers: [],
            } as unknown as TeaserListBlockValue
          }
          onClose={vi.fn()}
          onSelect={onSelect}
        />
      </ThemeProvider>
    </MockedProvider>
  );

  return { onSelect };
};

const save = async (onSelect: ReturnType<typeof vi.fn>) => {
  fireEvent.click(screen.getByRole('button', { name: 'saveAndClose' }));

  await waitFor(() => expect(onSelect).toHaveBeenCalled());

  return onSelect.mock.calls[0][0] as TeaserListBlockValue;
};

describe('TeaserListConfigPanel', () => {
  it('explains sorting and skipping next to the fields', async () => {
    renderPanel();

    expect(await screen.findByText('blocks.teaserList.sortInfo')).toBeVisible();
    expect(screen.getByText('blocks.teaserList.skipInfo')).toBeVisible();
  });

  it('lets the fields use the full width of the drawer', async () => {
    renderPanel();

    expect(
      (
        await screen.findByRole('spinbutton', {
          name: 'blocks.teaserList.takeLabel',
        })
      ).closest('.MuiTextField-root')
    ).not.toHaveStyle({ width: '200px' });
  });

  it('names the tags picker after its label', async () => {
    renderPanel();

    expect(
      await screen.findByRole('combobox', {
        name: 'blocks.teaserList.tagsLabel',
      })
    ).toBeInTheDocument();
  });

  it('shows closing the drawer as a text button', () => {
    renderPanel();

    expect(screen.getByRole('button', { name: 'close' })).toHaveClass(
      'MuiButton-text'
    );
  });

  it('shows the saved rules with the names of their tags', async () => {
    renderPanel({
      where: { tags: { none: { id: { in: ['tag-1'] } } } },
      mocks: [tag('tag-1', 'Politik')],
    });

    const condition = await screen.findByRole('group', {
      name: 'ruleBuilder.condition',
    });

    expect(
      within(condition).getByRole('combobox', { name: 'ruleBuilder.operator' })
    ).toHaveTextContent('blocks.teaserList.rules.hasNoneOf');
    expect(
      within(condition).getByRole('button', { name: 'Politik' })
    ).toBeVisible();
  });

  it('saves the rules together with the tags', async () => {
    const where = { tags: { none: { id: { in: ['tag-1'] } } } };
    const { onSelect } = renderPanel({
      where,
      mocks: [tag('tag-1', 'Politik')],
    });

    await screen.findByRole('group', { name: 'ruleBuilder.condition' });

    expect((await save(onSelect)).filter).toEqual({
      tags: [],
      tagObjects: [],
      where,
    });
  });

  it('drops tags and articles that no longer exist when the rules load', async () => {
    const { onSelect } = renderPanel({
      where: {
        OR: [
          { tags: { some: { id: { in: ['tag-1', 'tag-gone'] } } } },
          { id: { in: ['article-gone'] } },
        ],
      },
      mocks: [
        tag('tag-1', 'Politik'),
        missingTag('tag-gone'),
        articles(['article-gone'], []),
      ],
    });

    await screen.findByRole('group', { name: 'ruleBuilder.condition' });

    expect((await save(onSelect)).filter.where).toEqual({
      tags: { some: { id: { in: ['tag-1'] } } },
    });
  });

  it('keeps what it could not check', async () => {
    const where = { tags: { some: { id: { in: ['tag-1'] } } } };
    const { onSelect } = renderPanel({
      where,
      mocks: [unreachableTag('tag-1'), unreachableTag('tag-1')],
    });

    await screen.findByRole('group', { name: 'ruleBuilder.condition' });

    expect((await save(onSelect)).filter.where).toEqual(where);
  });

  it('offers rules only for teaser lists of articles', async () => {
    const { onSelect } = renderPanel({
      where: { tags: { some: { id: { in: ['tag-1'] } } } },
      mocks: [tag('tag-1', 'Politik')],
    });

    expect(
      await screen.findByRole('group', {
        name: 'blocks.teaserList.rules.label',
      })
    ).toBeVisible();

    fireEvent.mouseDown(
      screen.getByRole('combobox', {
        name: 'blocks.teaserList.teaserTypeLabel',
      })
    );
    fireEvent.click(
      screen.getByRole('option', { name: 'resources.teaserType.page' })
    );

    expect(
      screen.queryByRole('group', { name: 'blocks.teaserList.rules.label' })
    ).not.toBeInTheDocument();
    expect((await save(onSelect)).filter.where).toBeNull();
  });
});
