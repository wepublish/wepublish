import '@testing-library/jest-dom/vitest';

import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  BlockStylesDocument,
  EditorBlockType,
  FullBlockTemplateFragment,
} from '@wepublish/editor/api';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { BlockList, BlockProps } from '../atoms/blockList';
import { BlockMap } from './blockMap';
import { BlockTemplateBlock } from './blockTemplateBlock';
import { BlockTemplateBlockValue, BlockValue } from './types';

const theme = createTheme({ cssVariables: true });

const blockTemplateListQueryMock = vi.fn();
const blockTemplateQueryMock = vi.fn();

const operationName = (document: unknown) =>
  (document as { definitions?: { name?: { value?: string } }[] })
    ?.definitions?.[0]?.name?.value;

vi.mock('@apollo/client/react', async importOriginal => {
  const actual = (await importOriginal()) as Record<string, unknown>;

  return {
    ...actual,
    useQuery: (document: unknown, options?: unknown) => {
      switch (operationName(document)) {
        case 'BlockTemplateList':
          return blockTemplateListQueryMock(options);
        case 'BlockTemplate':
          return blockTemplateQueryMock(options);
        default:
          return (actual.useQuery as (...args: unknown[]) => unknown)(
            document,
            options
          );
      }
    },
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
  Trans: ({ children }: { children?: unknown }) => children,
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));

const titleBlock = (title: string) => ({
  __typename: 'TitleBlock',
  type: 'title',
  blockStyle: null,
  disabled: false,
  preTitle: `${title} Pre-Title`,
  title,
  lead: `${title} Lead`,
});

const template = (
  id: string,
  name: string,
  blocks: ReturnType<typeof titleBlock>[]
) => ({ id, name, blocks }) as unknown as FullBlockTemplateFragment;

const defaultTemplate = template('template-1', 'Header Template', [
  titleBlock('First Title'),
  titleBlock('Second Title'),
]);

const blockStylesMock = [
  {
    request: { query: BlockStylesDocument, variables: {} },
    result: { data: { blockStyles: [] } },
  },
];

const mockQuery = ({
  templates = [defaultTemplate],
  loading = false,
  selected = defaultTemplate,
}: {
  templates?: FullBlockTemplateFragment[];
  loading?: boolean;
  selected?: FullBlockTemplateFragment;
} = {}) => {
  const refetch = vi.fn();

  blockTemplateListQueryMock.mockReturnValue({
    data: { blockTemplates: { nodes: templates } },
    loading,
    refetch,
  });

  blockTemplateQueryMock.mockImplementation(({ skip }: { skip?: boolean }) => ({
    data: skip ? undefined : { blockTemplate: selected },
  }));

  return { refetch };
};

const renderBlock = ({
  value = { template: defaultTemplate },
  ...props
}: Partial<BlockProps<BlockTemplateBlockValue>> = {}) => {
  const onChange = vi.fn();
  const onReplace = vi.fn();

  const result = render(
    <ThemeProvider theme={theme}>
      <MemoryRouter
        basename="/editor"
        initialEntries={['/editor']}
      >
        <BlockTemplateBlock
          value={value}
          onChange={onChange}
          onReplace={onReplace}
          {...props}
        />
      </MemoryRouter>
    </ThemeProvider>
  );

  return { ...result, onChange, onReplace };
};

const BlockListHarness = ({ initialValue }: { initialValue: BlockValue[] }) => {
  const [value, setValue] = useState(initialValue);

  return (
    <MockedProvider mocks={blockStylesMock}>
      <MemoryRouter>
        <BlockList
          value={value}
          onChange={setValue}
          blockMap={BlockMap}
        />
      </MemoryRouter>
    </MockedProvider>
  );
};

const templateBlockValue = (key = 'template-block'): BlockValue => ({
  key,
  type: EditorBlockType.BlockTemplate,
  value: { template: defaultTemplate },
});

const titleBlockValue = (key: string, title: string): BlockValue => ({
  key,
  type: EditorBlockType.Title,
  value: { title, preTitle: '', lead: '' },
});

const useContentButton = () =>
  screen.getByRole('button', { name: 'blocks.blockTemplate.useContent' });

const useContent = () => {
  fireEvent.click(useContentButton());
  fireEvent.click(screen.getByRole('button', { name: 'confirm' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  mockQuery();
});

describe('BlockTemplateBlock', () => {
  describe('read-only preview', () => {
    it('should preview every block of the selected template', () => {
      renderBlock();

      expect(screen.getByDisplayValue('First Title')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Second Title')).toBeInTheDocument();
      expect(screen.getAllByText('blocks.title.label')).toHaveLength(2);
    });

    it('should render the previewed blocks read-only as long as the content is not used', () => {
      const { container } = renderBlock();

      const inputs = container.querySelectorAll('textarea, input[type="text"]');

      expect(inputs.length).toBeGreaterThan(0);
      inputs.forEach(input => expect(input).toBeDisabled());
    });

    it('should not preview hidden blocks of the template', () => {
      const withHiddenBlock = template('template-1', 'Header Template', [
        titleBlock('Visible Title'),
        { ...titleBlock('Hidden Title'), disabled: true },
      ]);
      mockQuery({ templates: [withHiddenBlock] });

      const { onReplace } = renderBlock({
        value: { template: withHiddenBlock },
      });

      expect(screen.getByDisplayValue('Visible Title')).toBeInTheDocument();
      expect(
        screen.queryByDisplayValue('Hidden Title')
      ).not.toBeInTheDocument();

      // using the content still takes over hidden blocks (as hidden)
      useContent();
      const [blocks] = onReplace.mock.calls[0] as [BlockValue[]];
      expect(blocks.map(({ value }) => value.disabled)).toEqual([false, true]);
    });

    it('should only show the select label once while nothing is selected', () => {
      renderBlock({ value: { template: null } });

      expect(screen.getByRole('combobox')).not.toHaveTextContent(
        'blocks.blockTemplate.select'
      );
    });

    it('should not preview anything when no template is selected', () => {
      renderBlock({ value: { template: null } });

      expect(screen.queryByDisplayValue('First Title')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', {
          name: 'blocks.blockTemplate.useContent',
        })
      ).not.toBeInTheDocument();
    });

    it('should preview the up-to-date template when it has been modified elsewhere', () => {
      mockQuery({
        templates: [
          template('template-1', 'Header Template', [
            titleBlock('Edited Title'),
          ]),
        ],
      });

      renderBlock({
        value: {
          template: template('template-1', 'Header Template', [
            titleBlock('Stale Title'),
          ]),
        },
      });

      expect(screen.getByDisplayValue('Edited Title')).toBeInTheDocument();
      expect(screen.queryByDisplayValue('Stale Title')).not.toBeInTheDocument();
    });

    it('should load the selected template on its own while the list is still loading', () => {
      mockQuery({ templates: [], loading: true });

      renderBlock({
        value: {
          template: {
            id: 'template-1',
            name: 'Header Template',
          } as BlockTemplateBlockValue['template'],
        },
      });

      expect(screen.getByDisplayValue('First Title')).toBeInTheDocument();
    });
  });

  describe('layout', () => {
    it('should only offer the template actions once a template is picked', () => {
      renderBlock({ value: { template: null } });

      expect(
        screen.queryByRole('link', {
          name: 'blocks.blockTemplate.editTemplate',
        })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', {
          name: 'blocks.blockTemplate.useContent',
        })
      ).not.toBeInTheDocument();
    });

    it('should show the template actions as text buttons', () => {
      renderBlock();

      expect(
        screen.getByRole('link', { name: 'blocks.blockTemplate.editTemplate' })
      ).toHaveClass('MuiButton-text');
      expect(useContentButton()).toHaveClass('MuiButton-text');
    });

    it('should link to the template inside the editor', () => {
      renderBlock();

      expect(
        screen.getByRole('link', { name: 'blocks.blockTemplate.editTemplate' })
      ).toHaveAttribute(
        'href',
        '/editor/block-content/templates/edit/template-1'
      );
    });

    it('should explain that the block stays linked to the template', () => {
      renderBlock();

      expect(
        screen.getByText('blocks.blockTemplate.linkedInfo')
      ).toBeInTheDocument();
    });
  });

  describe('using the content', () => {
    it('should hand the converted blocks to onReplace', () => {
      const { onReplace } = renderBlock();

      useContent();

      expect(onReplace).toHaveBeenCalledTimes(1);

      const [blocks] = onReplace.mock.calls[0] as [BlockValue[]];

      expect(blocks).toHaveLength(2);
      expect(blocks.map(({ type }) => type)).toEqual([
        EditorBlockType.Title,
        EditorBlockType.Title,
      ]);
      expect(blocks[0].value).toMatchObject({ title: 'First Title' });
      expect(blocks[1].value).toMatchObject({ title: 'Second Title' });
    });

    it('should ask for confirmation before replacing', () => {
      const { onReplace } = renderBlock();

      fireEvent.click(useContentButton());

      expect(onReplace).not.toHaveBeenCalled();
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('should not replace anything when the confirmation is cancelled', () => {
      const { onReplace } = renderBlock();

      fireEvent.click(useContentButton());
      fireEvent.click(screen.getByRole('button', { name: 'cancel' }));

      expect(onReplace).not.toHaveBeenCalled();
    });

    it('should give every replaced block its own key', () => {
      const { onReplace } = renderBlock();

      useContent();

      const [blocks] = onReplace.mock.calls[0] as [BlockValue[]];
      const keys = blocks.map(({ key }) => key);

      expect(keys.every(Boolean)).toBe(true);
      expect(new Set(keys).size).toBe(keys.length);
    });

    it('should not be usable when the template has no blocks', () => {
      const emptyTemplate = template('template-1', 'Empty', []);

      mockQuery({ templates: [emptyTemplate] });
      renderBlock({ value: { template: emptyTemplate } });

      expect(useContentButton()).toBeDisabled();
    });

    it('should not be usable when the block is disabled', () => {
      renderBlock({ disabled: true });

      expect(useContentButton()).toBeDisabled();
    });

    it('should not be usable when the block list does not support replacing', () => {
      renderBlock({ onReplace: undefined });

      expect(useContentButton()).toBeDisabled();
    });
  });

  describe('inside a block list', () => {
    it('should disappear and leave its content behind once it is used', () => {
      render(
        <ThemeProvider theme={theme}>
          <BlockListHarness initialValue={[templateBlockValue()]} />
        </ThemeProvider>
      );

      expect(useContentButton()).toBeEnabled();
      expect(screen.getByDisplayValue('First Title')).toBeDisabled();

      useContent();

      expect(
        screen.queryByRole('button', {
          name: 'blocks.blockTemplate.useContent',
        })
      ).not.toBeInTheDocument();

      expect(screen.getByDisplayValue('First Title')).toBeEnabled();
      expect(screen.getByDisplayValue('Second Title')).toBeEnabled();
    });

    it('should keep the surrounding blocks untouched', () => {
      render(
        <ThemeProvider theme={theme}>
          <BlockListHarness
            initialValue={[
              titleBlockValue('before', 'Before'),
              templateBlockValue(),
              titleBlockValue('after', 'After'),
            ]}
          />
        </ThemeProvider>
      );

      useContent();

      const titles = screen
        .getAllByDisplayValue(/^(Before|First Title|Second Title|After)$/)
        .map(input => (input as HTMLTextAreaElement).value);

      expect(titles).toEqual([
        'Before',
        'First Title',
        'Second Title',
        'After',
      ]);
    });
  });
});
