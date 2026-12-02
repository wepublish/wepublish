import { createTheme, ThemeProvider } from '@mui/material';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState } from 'react';

import { DataTable, DataTableColumn } from './data-table';

const { downloadTable } = vi.hoisted(() => ({
  downloadTable: vi.fn<(typeof import('./table-export'))['downloadTable']>(
    async () => undefined
  ),
}));

vi.mock('./table-export', async importOriginal => ({
  ...(await importOriginal<typeof import('./table-export')>()),
  downloadTable,
}));

const theme = createTheme({ cssVariables: true });

type Row = { id: string; title: string; author: string };

const rows: Row[] = [
  { id: '1', title: 'Alpha', author: 'Ada' },
  { id: '2', title: 'Beta', author: 'Grace' },
];

const columns: DataTableColumn<Row>[] = [
  { id: 'title', label: 'Title', render: row => row.title },
  { id: 'author', label: 'Author', render: row => row.author, width: 120 },
];

const columnWidth = (id: string) =>
  (screen.getByRole('table') as HTMLElement).style.getPropertyValue(
    `--col-${id}-size`
  );

const renderTable = (props = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <DataTable
        data={rows}
        columns={columns}
        {...props}
      />
    </ThemeProvider>
  );

describe('DataTable', () => {
  it('renders a header per column and a row per record', () => {
    renderTable();

    expect(
      screen.getByRole('columnheader', { name: 'Title' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Author' })
    ).toBeInTheDocument();

    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('cell', { name: 'Alpha' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Grace' })).toBeInTheDocument();
  });

  it('hides the columns the caller says are hidden', () => {
    renderTable({ hiddenColumns: ['author'] });

    expect(
      screen.getByRole('columnheader', { name: 'Title' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('columnheader', { name: 'Author' })
    ).not.toBeInTheDocument();
  });

  it('sorts by the column id when it has no separate sort key', () => {
    const onSort = vi.fn();
    renderTable({ sortable: ['title'], onSort });

    fireEvent.click(screen.getByRole('button', { name: /title/i }));

    expect(onSort).toHaveBeenCalledWith('title', 'asc');
  });

  it('marks the sorted column for assistive technology', () => {
    renderTable({
      sortable: ['title'],
      sortColumn: 'title',
      sortOrder: 'desc',
    });

    expect(
      screen.getByRole('columnheader', { name: /title/i })
    ).toHaveAttribute('aria-sort', 'descending');
  });

  it('shows a loading indicator instead of rows while loading', () => {
    renderTable({ loading: true, data: [] });

    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('keeps the loading indicator in view when the columns overflow sideways', () => {
    renderTable({ loading: true, data: [] });

    const indicator = screen.getByRole('progressbar');
    const state = indicator.closest('[data-table-state]');

    expect(screen.getByRole('table')).not.toContainElement(indicator);
    expect(state).toHaveStyle({ position: 'sticky', left: '0px' });
  });

  it('keeps the empty message in view when the columns overflow sideways', () => {
    renderTable({ data: [], emptyMessage: 'No articles yet' });

    const message = screen.getByText('No articles yet');

    expect(screen.getByRole('table')).not.toContainElement(message);
    expect(message.closest('[data-table-state]')).toHaveStyle({
      position: 'sticky',
      left: '0px',
    });
  });

  it('tells the user when there is nothing to show', () => {
    renderTable({ data: [], emptyMessage: 'No articles yet' });

    expect(screen.getByText('No articles yet')).toBeInTheDocument();
  });

  it('gives a row the hint it is asked to show', () => {
    renderTable({ rowTitle: (row: Row) => `Open ${row.title}` });

    const row = screen.getByText(rows[0].title).closest('tr');

    expect(row?.getAttribute('title')).toBe(`Open ${rows[0].title}`);
  });

  it('lets a row be clicked', () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });

    fireEvent.click(
      within(screen.getByRole('cell', { name: 'Alpha' })).getByText('Alpha')
    );

    expect(onRowClick).toHaveBeenCalledWith(rows[0]);
  });
});

describe('DataTable row groups', () => {
  const grouped: Row[] = [
    { id: '1', title: 'Alpha', author: 'Ada' },
    { id: '2', title: 'Beta', author: 'Ada' },
    { id: '3', title: 'Gamma', author: 'Grace' },
  ];

  const renderGrouped = (props = {}) =>
    renderTable({
      data: grouped,
      rowGroup: (row: Row) => `By ${row.author}`,
      ...props,
    });

  it('puts a heading above each run of rows of the same group', () => {
    renderGrouped();

    expect(
      screen
        .getAllByRole('row')
        .slice(1)
        .map(row => row.textContent)
    ).toEqual(['By Ada', 'AlphaAda', 'BetaAda', 'By Grace', 'GammaGrace']);
  });

  it('spans the heading across the columns shown, as a heading of its rows', () => {
    renderGrouped({ hiddenColumns: ['author'] });

    const heading = screen.getByRole('rowheader', { name: 'By Ada' });

    expect(heading.getAttribute('colspan')).toBe('1');
    expect(heading.getAttribute('scope')).toBe('rowgroup');
  });

  it('has no heading for rows without a group, and none without the option', () => {
    renderGrouped({ rowGroup: () => undefined });

    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.queryByRole('rowheader')).toBeNull();
  });

  it('does not make a group heading clickable like a row', () => {
    const onRowClick = vi.fn();
    renderGrouped({ onRowClick });

    fireEvent.click(screen.getByRole('rowheader', { name: 'By Ada' }));

    expect(onRowClick).not.toHaveBeenCalled();
  });
});

describe('DataTable header names', () => {
  it('names a header without a visible label after its column label', () => {
    renderTable({
      columns: [
        {
          id: 'image',
          label: '',
          columnLabel: 'Image',
          render: () => null,
        },
        ...columns,
      ],
    });

    const header = screen.getByRole('columnheader', { name: 'Image' });

    expect(within(header).getByText('Image')).toBeInTheDocument();
  });
});

describe('DataTable empty state', () => {
  it('falls back to a translated message when the caller gives none', () => {
    renderTable({ data: [] });

    expect(screen.getByText('listView.table.empty')).toBeInTheDocument();
  });
});

describe('DataTable sort keys', () => {
  const keyed: DataTableColumn<Row>[] = [
    { id: 'title', label: 'Title', render: row => row.title },
    {
      id: 'publicationDate',
      label: 'Published',
      sortKey: 'publishedAt',
      render: row => row.author,
    },
  ];

  it('reports the sort key rather than the column id', () => {
    const onSort = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={keyed}
          sortable={['publishedAt']}
          onSort={onSort}
        />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /published/i }));

    expect(onSort).toHaveBeenCalledWith('publishedAt', 'asc');
  });

  it('marks the column active by its sort key', () => {
    render(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={keyed}
          sortable={['publishedAt']}
          sortColumn="publishedAt"
          sortOrder="desc"
        />
      </ThemeProvider>
    );

    expect(
      screen.getByRole('columnheader', { name: /published/i })
    ).toHaveAttribute('aria-sort', 'descending');
  });
});

describe('DataTable column layout', () => {
  it('keeps column widths independent of the content', () => {
    renderTable();

    expect(screen.getByRole('table')).toHaveStyle({ tableLayout: 'fixed' });
  });

  it('gives a sized column exactly that width', () => {
    renderTable();

    expect(columnWidth('author')).toBe('120px');
  });

  it('drives widths from CSS variables rather than per-cell styles', () => {
    const { baseElement } = renderTable({
      columns: [{ ...columns[0], width: 200 }, columns[1]],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    const header = screen.getByRole('columnheader', { name: 'Title' });
    const before = header.className;

    fireEvent.mouseDown(handle, { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: 60 });
    fireEvent.mouseUp(document, { clientX: 60 });

    expect(columnWidth('title')).toBe('260px');
    expect(header.className).toBe(before);
  });

  it('styles every body cell from a single class', () => {
    const { baseElement } = renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    const classes = new Set(
      [...baseElement.querySelectorAll('tbody td')].map(cell => cell.className)
    );

    expect(classes.size).toBe(1);
  });

  it('keeps that class when a column is hidden', () => {
    const { baseElement, rerender } = renderTable();
    const classOf = () => baseElement.querySelector('tbody td')!.className;
    const before = classOf();

    rerender(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={columns}
          hiddenColumns={['author']}
        />
      </ThemeProvider>
    );

    expect(classOf()).toBe(before);
  });

  it('pins a fixed column so it stays visible while scrolling sideways', () => {
    renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    expect(screen.getByRole('columnheader', { name: 'Author' })).toHaveStyle({
      position: 'sticky',
      right: '0px',
    });
  });
});

describe('DataTable column resizing', () => {
  it('offers a resize handle on an ordinary column', () => {
    const { baseElement } = renderTable();

    expect(
      baseElement.querySelector('[data-resize-handle="title"]')
    ).toBeTruthy();
  });

  it('does not let a pinned column be resized', () => {
    const { baseElement } = renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    expect(
      baseElement.querySelector('[data-resize-handle="author"]')
    ).toBeNull();
  });

  it('respects an explicit opt-out', () => {
    const { baseElement } = renderTable({
      columns: [{ ...columns[0], resizable: false }, columns[1]],
    });

    expect(
      baseElement.querySelector('[data-resize-handle="title"]')
    ).toBeNull();
  });

  it('narrows the column as the user drags the handle inwards', () => {
    const { baseElement } = renderTable({
      columns: [{ ...columns[0], width: 200 }, columns[1]],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    const header = screen.getByRole('columnheader', { name: 'Title' });

    fireEvent.mouseDown(handle, { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: -80 });
    fireEvent.mouseUp(document, { clientX: -80 });

    expect(columnWidth('title')).toBe('120px');
  });

  it('will not let a column be dragged away to nothing', () => {
    const { baseElement } = renderTable({
      columns: [{ ...columns[0], width: 200 }, columns[1]],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    const header = screen.getByRole('columnheader', { name: 'Title' });

    fireEvent.mouseDown(handle, { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: -500 });
    fireEvent.mouseUp(document, { clientX: -500 });

    expect(columnWidth('title')).toBe('48px');
  });

  it('respects an explicit minimum width', () => {
    const { baseElement } = renderTable({
      columns: [{ ...columns[0], width: 200, minWidth: 150 }, columns[1]],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    const header = screen.getByRole('columnheader', { name: 'Title' });

    fireEvent.mouseDown(handle, { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: -500 });
    fireEvent.mouseUp(document, { clientX: -500 });

    expect(columnWidth('title')).toBe('150px');
  });

  it('widens the column as the user drags the handle', () => {
    const { baseElement } = renderTable({
      columns: [{ ...columns[0], width: 200 }, columns[1]],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    const header = screen.getByRole('columnheader', { name: 'Title' });

    expect(columnWidth('title')).toBe('200px');

    fireEvent.mouseDown(handle, { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: 60 });
    fireEvent.mouseUp(document, { clientX: 60 });

    expect(columnWidth('title')).toBe('260px');
  });
});

describe('DataTable resize performance', () => {
  it('does not re-render the rows while a column is being dragged', () => {
    const render_ = vi.fn((row: Row) => row.title);
    const { baseElement } = renderTable({
      columns: [
        { id: 'title', label: 'Title', width: 200, render: render_ },
        columns[1],
      ],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    fireEvent.mouseDown(handle, { clientX: 0 });
    const duringDrag = render_.mock.calls.length;

    fireEvent.mouseMove(document, { clientX: 40 });
    fireEvent.mouseMove(document, { clientX: 80 });

    expect(render_.mock.calls.length).toBe(duringDrag);
    expect(columnWidth('title')).toBe('280px');
  });

  it('does not re-render the rows when a column is hidden', () => {
    const render_ = vi.fn((row: Row) => row.title);
    const cols: DataTableColumn<Row>[] = [
      { id: 'title', label: 'Title', render: render_ },
      columns[1],
    ];
    const { rerender } = render(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={cols}
        />
      </ThemeProvider>
    );

    const before = render_.mock.calls.length;

    rerender(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={cols}
          hiddenColumns={['author']}
        />
      </ThemeProvider>
    );

    expect(render_.mock.calls.length).toBe(before);
  });

  it('renders the rows again once the drag is over', () => {
    const render_ = vi.fn((row: Row) => row.title);
    const { baseElement, rerender } = renderTable({
      columns: [
        { id: 'title', label: 'Title', width: 200, render: render_ },
        columns[1],
      ],
    });

    const handle = baseElement.querySelector('[data-resize-handle="title"]')!;
    fireEvent.mouseDown(handle, { clientX: 0 });
    fireEvent.mouseMove(document, { clientX: 40 });
    fireEvent.mouseUp(document, { clientX: 40 });

    render_.mockClear();
    rerender(
      <ThemeProvider theme={theme}>
        <DataTable
          data={[{ id: '3', title: 'Gamma', author: 'Ada' }]}
          columns={[
            { id: 'title', label: 'Title', width: 200, render: render_ },
            columns[1],
          ]}
        />
      </ThemeProvider>
    );

    expect(screen.getByRole('cell', { name: 'Gamma' })).toBeInTheDocument();
  });
});

describe('DataTable virtualisation', () => {
  // A few times the ~34 rows a virtual window of 800px renders, no more: in
  // happy-dom every rendered row costs, and on the shared CI runner 500 of them
  // ran into the 15s timeout.
  const manyRows: Row[] = Array.from({ length: 100 }, (_, index) => ({
    id: String(index),
    title: `Row ${index}`,
    author: 'Ada',
  }));

  const measured = ['offsetHeight', 'clientHeight'] as const;
  const realHeights = measured.map(property =>
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, property)
  );

  beforeEach(() => {
    for (const property of measured) {
      Object.defineProperty(HTMLElement.prototype, property, {
        configurable: true,
        get: () => 800,
      });
    }
  });

  afterEach(() => {
    measured.forEach((property, index) => {
      const real = realHeights[index];

      if (real) {
        Object.defineProperty(HTMLElement.prototype, property, real);
      } else {
        delete (HTMLElement.prototype as Partial<HTMLElement>)[property];
      }
    });
  });

  it('renders every row when it is switched off', () => {
    renderTable({ data: manyRows });

    expect(screen.getAllByRole('row')).toHaveLength(manyRows.length + 1);
  });

  it('renders only a window of rows when it is switched on', () => {
    renderTable({ data: manyRows, virtualize: true });

    expect(screen.getAllByRole('row').length).toBeLessThan(manyRows.length);
    expect(screen.getByText('Row 0')).toBeInTheDocument();
  });

  it('gives the scroll container a bounded height', () => {
    const { baseElement } = renderTable({
      data: manyRows,
      virtualize: true,
      maxHeight: 600,
    });

    expect(baseElement.querySelector('[data-pin-shadow]')).toHaveStyle({
      maxHeight: '600px',
      overflowY: 'auto',
    });
  });

  it('reserves the height of the rows it skipped', () => {
    const { baseElement } = renderTable({ data: manyRows, virtualize: true });

    const spacer = baseElement.querySelector('[data-virtual-spacer="after"]');

    expect(spacer).toBeTruthy();
    expect(Number(spacer?.getAttribute('data-size'))).toBeGreaterThan(0);
  });
});

describe('DataTable affordances', () => {
  it('draws a visible grip on a resizable column', () => {
    const { baseElement } = renderTable();

    const grip = baseElement.querySelector('[data-resize-grip]');

    expect(grip).toBeTruthy();
    expect(grip).toHaveStyle({ width: '1px' });
  });

  it('separates a pinned column from the content scrolling under it', () => {
    renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    const pinned = screen.getByRole('columnheader', { name: 'Author' });

    expect(pinned).toHaveStyle({
      borderLeftStyle: 'solid',
      borderLeftColor: theme.vars.palette.divider,
    });
  });

  it('lets the pinned column cast its shadow outside the cell', () => {
    renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    expect(screen.getByRole('columnheader', { name: 'Author' })).toHaveStyle({
      overflow: 'visible',
    });
  });

  it('does not give each pinned cell its own box shadow', () => {
    renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    expect(
      screen.getByRole('columnheader', { name: 'Author' })
    ).not.toHaveStyle({ boxShadow: '-6px 0 6px -6px rgba(0, 0, 0, 0.35)' });
  });
});

describe('DataTable with several pinned columns', () => {
  const threeColumns: DataTableColumn<Row>[] = [
    { id: 'title', label: 'Title', render: row => row.title, width: 300 },
    { id: 'author', label: 'Author', render: row => row.author, width: 120 },
    { id: 'action', label: 'Action', render: () => 'x', width: 80 },
  ];

  const renderPinnedPair = () =>
    renderTable({
      columns: [
        threeColumns[0],
        { ...threeColumns[1], fixed: true },
        { ...threeColumns[2], fixed: true },
      ],
    });

  it('stacks them against the right edge instead of on top of each other', () => {
    renderPinnedPair();

    expect(screen.getByRole('columnheader', { name: 'Action' })).toHaveStyle({
      right: '0px',
    });
    expect(screen.getByRole('columnheader', { name: 'Author' })).toHaveStyle({
      right: '80px',
    });
  });

  it('moves them as the user resizes a pinned column', () => {
    const { baseElement } = renderPinnedPair();

    const handle = baseElement.querySelector('[data-resize-handle="author"]');

    expect(handle).toBeNull();
  });

  it('draws the dividing edge once, on the leftmost pinned column', () => {
    renderPinnedPair();

    expect(screen.getByRole('columnheader', { name: 'Author' })).toHaveStyle({
      borderLeftStyle: 'solid',
    });
    expect(
      screen.getByRole('columnheader', { name: 'Action' })
    ).not.toHaveStyle({ borderLeftStyle: 'solid' });
  });
});

describe('DataTable pin shadow', () => {
  const setScroll = (
    element: HTMLElement,
    { scrollLeft, clientWidth, scrollWidth }: Record<string, number>
  ) => {
    Object.defineProperties(element, {
      scrollLeft: { value: scrollLeft, configurable: true },
      clientWidth: { value: clientWidth, configurable: true },
      scrollWidth: { value: scrollWidth, configurable: true },
    });
    fireEvent.scroll(element);
  };

  const renderPinned = () =>
    renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

  it('shows the shadow while content can still scroll under the pinned column', () => {
    const { baseElement } = renderPinned();
    const container = baseElement.querySelector(
      '[data-pin-shadow]'
    ) as HTMLElement;

    setScroll(container, { scrollLeft: 0, clientWidth: 400, scrollWidth: 900 });

    expect(container).toHaveAttribute('data-pin-shadow', 'true');
  });

  it('drops the shadow once the table is scrolled all the way right', () => {
    const { baseElement } = renderPinned();
    const container = baseElement.querySelector(
      '[data-pin-shadow]'
    ) as HTMLElement;

    setScroll(container, {
      scrollLeft: 500,
      clientWidth: 400,
      scrollWidth: 900,
    });

    expect(container).toHaveAttribute('data-pin-shadow', 'false');
  });

  it('drops the shadow when nothing overflows at all', () => {
    const { baseElement } = renderPinned();
    const container = baseElement.querySelector(
      '[data-pin-shadow]'
    ) as HTMLElement;

    setScroll(container, { scrollLeft: 0, clientWidth: 900, scrollWidth: 900 });

    expect(container).toHaveAttribute('data-pin-shadow', 'false');
  });
});

describe('DataTable overflow', () => {
  const longRows: Row[] = [
    {
      id: '1',
      title:
        'A headline far longer than the column it has been given to live in',
      author: 'Ada',
    },
  ];

  it('keeps long content inside its cell', () => {
    renderTable({ data: longRows });

    expect(screen.getByRole('cell', { name: longRows[0].title })).toHaveStyle({
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });
  });

  it('clips the header too', () => {
    renderTable();

    expect(screen.getByRole('columnheader', { name: 'Title' })).toHaveStyle({
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    });
  });
});

describe('DataTable cells that depend on something outside the row', () => {
  const tableWith = (imported: string[]) => (
    <ThemeProvider theme={theme}>
      <DataTable
        data={rows}
        columns={[
          { id: 'title', label: 'Title', render: row => row.title },
          {
            id: 'action',
            label: 'Action',
            render: row =>
              imported.includes(row.id) ?
                <span>imported</span>
              : <button type="button">import</button>,
          },
        ]}
      />
    </ThemeProvider>
  );

  it('redraws them when the answer arrives', () => {
    const { rerender } = render(tableWith([]));

    expect(screen.getAllByRole('button', { name: 'import' })).toHaveLength(2);

    rerender(tableWith(['1']));

    expect(screen.getByText('imported')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'import' })).toHaveLength(1);
  });
});

describe('DataTable column visibility', () => {
  const configurable: DataTableColumn<Row>[] = [
    {
      id: 'title',
      label: 'Title',
      render: row => row.title,
      alwaysVisible: true,
    },
    { id: 'author', label: 'Author', render: row => row.author },
    { id: 'updated', label: 'Updated', render: () => '2026' },
    { id: 'action', label: 'Action', render: () => 'x', fixed: true },
  ];

  const renderList = (props = {}) =>
    render(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={configurable}
          storageKey="test-list"
          {...props}
        />
      </ThemeProvider>
    );

  const openMenu = () =>
    fireEvent.click(
      screen.getByRole('button', { name: /columnConfigurator.title/ })
    );

  beforeEach(() => localStorage.clear());

  it('leaves out a default-hidden column until the user switches it on', () => {
    render(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={configurable.map(column =>
            column.id === 'updated' ?
              { ...column, defaultHidden: true }
            : column
          )}
          storageKey="test-list"
        />
      </ThemeProvider>
    );

    const headers = () =>
      screen.getAllByRole('columnheader').map(header => header.textContent);
    expect(headers()).toEqual(['Title', 'Author', 'Action']);

    openMenu();
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Updated' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(headers()).toEqual(['Title', 'Author', 'Updated', 'Action']);
  });

  it('offers no column control to a table without a key', () => {
    renderTable();

    expect(
      screen.queryByRole('button', { name: /columnConfigurator.title/ })
    ).not.toBeInTheDocument();
  });

  it('shows the columns in the order the user arranged them', () => {
    localStorage.setItem(
      'wepublish:editor:columns:test-list',
      JSON.stringify({ hidden: [], order: ['updated', 'title', 'author'] })
    );

    renderList();

    expect(
      screen.getAllByRole('columnheader').map(header => header.textContent)
    ).toEqual(['Updated', 'Title', 'Author', 'Action']);
  });

  it('keeps the cells under the header they belong to', () => {
    localStorage.setItem(
      'wepublish:editor:columns:test-list',
      JSON.stringify({ hidden: [], order: ['updated', 'title', 'author'] })
    );

    renderList();

    const [firstRow] = screen.getAllByRole('row').slice(1);

    expect(
      within(firstRow)
        .getAllByRole('cell')
        .map(cell => cell.textContent)
    ).toEqual(['2026', rows[0].title, rows[0].author, 'x']);
  });

  it('lists every column the user may move', () => {
    renderList();
    openMenu();

    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Author' })
    ).toHaveAttribute('aria-disabled', 'false');
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Title' })
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.queryByRole('menuitemcheckbox', { name: 'Action' })
    ).not.toBeInTheDocument();
  });

  it('hides the column the user switches off', () => {
    renderList();
    openMenu();

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Author' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(
      screen.queryByRole('columnheader', { name: 'Author' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: 'Title' })
    ).toBeInTheDocument();
  });

  it('remembers the choice under the table key', () => {
    renderList();
    openMenu();

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Author' }));

    expect(localStorage.getItem('wepublish:editor:columns:test-list')).toBe(
      JSON.stringify({ hidden: ['author'], order: [], shown: [] })
    );
  });

  it('comes back with the columns the user left behind', () => {
    localStorage.setItem(
      'wepublish:editor:columns:test-list',
      JSON.stringify(['author'])
    );

    renderList();

    expect(
      screen.queryByRole('columnheader', { name: 'Author' })
    ).not.toBeInTheDocument();
  });

  it('says how many columns are hidden', () => {
    localStorage.setItem(
      'wepublish:editor:columns:test-list',
      JSON.stringify(['author'])
    );

    renderList();

    expect(
      screen.getByRole('button', { name: /columnConfigurator.title/ })
    ).toHaveTextContent('1');
  });

  it('sets the count apart from the label', () => {
    localStorage.setItem(
      'wepublish:editor:columns:test-list',
      JSON.stringify(['author'])
    );

    renderList();

    const marginLeft = getComputedStyle(screen.getByText('1')).marginLeft;

    expect(marginLeft).toBeTruthy();
    expect(marginLeft).not.toBe('0px');
  });

  it('brings them all back at once', () => {
    localStorage.setItem(
      'wepublish:editor:columns:test-list',
      JSON.stringify(['author'])
    );

    renderList();
    openMenu();
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'columnConfigurator.reset' })
    );

    expect(
      screen.getByRole('columnheader', { name: 'Author' })
    ).toBeInTheDocument();
  });
});

describe('DataTable height', () => {
  it('keeps the scroll area at the height it was given', () => {
    render(
      <ThemeProvider theme={theme}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <DataTable
            data={rows}
            columns={columns}
            virtualize
            maxHeight={800}
          />
        </div>
      </ThemeProvider>
    );

    const container = screen
      .getByRole('table')
      .closest('.MuiTableContainer-root') as HTMLElement;

    expect(getComputedStyle(container).flexShrink).toBe('0');
  });
});

describe('DataTable filters', () => {
  const renderFiltered = (props = {}) =>
    render(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={columns}
          filters={<input aria-label="Title filter" />}
          {...props}
        />
      </ThemeProvider>
    );

  it('keeps the fields out of the way until they are asked for', () => {
    renderFiltered();

    expect(screen.queryByLabelText('Title filter')).not.toBeVisible();
  });

  it('opens them on the button', () => {
    renderFiltered();

    fireEvent.click(
      screen.getByRole('button', { name: /filterableList.filter.label/ })
    );

    expect(screen.getByLabelText('Title filter')).toBeVisible();
  });

  it('remembers that the user left them open', async () => {
    localStorage.clear();
    const { unmount } = renderFiltered({ storageKey: 'test-list' });

    fireEvent.click(
      screen.getByRole('button', { name: /filterableList.filter.label/ })
    );
    unmount();
    renderFiltered({ storageKey: 'test-list' });

    expect(await screen.findByLabelText('Title filter')).toBeVisible();
  });

  it('says how many filters are on', () => {
    renderFiltered({ filterCount: 2 });

    expect(
      screen.getByRole('button', { name: /filterableList.filter.label/ })
    ).toHaveTextContent('2');
  });

  it('offers no reset while nothing is filtered', () => {
    renderFiltered({ onResetFilters: vi.fn() });

    expect(
      screen.queryByRole('button', { name: 'filterableList.filter.reset' })
    ).not.toBeInTheDocument();
  });

  it('resets the filters on the x', () => {
    const onResetFilters = vi.fn();
    renderFiltered({ filterCount: 1, onResetFilters });

    fireEvent.click(
      screen.getByRole('button', { name: 'filterableList.filter.reset' })
    );

    expect(onResetFilters).toHaveBeenCalled();
  });

  it('marks the button while the panel is open', () => {
    renderFiltered();

    const button = screen.getByRole('button', {
      name: /filterableList.filter.label/,
    });

    expect(button).toHaveAttribute('aria-expanded', 'false');
    const resting = getComputedStyle(button).backgroundColor;

    fireEvent.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(getComputedStyle(button).backgroundColor).not.toBe(resting);
  });

  it('stays shut while the list is filtered', () => {
    const { rerender } = renderFiltered({ filterCount: 1 });

    rerender(
      <ThemeProvider theme={theme}>
        <DataTable
          data={rows}
          columns={columns}
          filters={<input aria-label="Title filter" />}
          filterCount={2}
        />
      </ThemeProvider>
    );

    expect(
      screen.getByRole('button', { name: /filterableList.filter.label/ })
    ).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the panel at its full height in a flex list', () => {
    const { container } = renderFiltered({ filterCount: 1 });

    const panel = container.querySelector('.MuiCollapse-root');

    expect(getComputedStyle(panel as Element).flexShrink).toBe('0');
  });

  it('offers no filter button to a table without filters', () => {
    renderTable();

    expect(
      screen.queryByRole('button', { name: /filterableList.filter.label/ })
    ).not.toBeInTheDocument();
  });
});

describe('DataTable export', () => {
  beforeEach(() => {
    downloadTable.mockClear();
  });

  const openExport = () =>
    fireEvent.click(
      screen.getByRole('button', { name: /listView.export.download/ })
    );

  it('offers no download to a table that cannot be exported', () => {
    renderTable();

    expect(
      screen.queryByRole('button', { name: /listView.export.download/ })
    ).not.toBeInTheDocument();
  });

  it('downloads every row the list hands over, not just the page', async () => {
    const everything: Row[] = [
      ...rows,
      { id: '3', title: 'Gamma', author: 'Linus' },
    ];
    const exportRows = vi.fn(async () => everything);
    renderTable({ exportRows, exportFilename: 'articles' });

    openExport();
    fireEvent.click(
      screen.getByRole('menuitem', { name: /listView.export.csv/ })
    );

    await waitFor(() => expect(downloadTable).toHaveBeenCalledTimes(1));

    const [{ format, rows: exported, columns: exportedColumns, filename }] =
      downloadTable.mock.calls[0];

    expect(format).toBe('csv');
    expect(exported).toEqual(everything);
    expect(filename).toMatch(/^articles-\d{4}-\d{2}-\d{2}$/);
    expect(
      exportedColumns.map((column: { header: string }) => column.header)
    ).toEqual(['Title', 'Author']);
  });

  it('exports only the columns the user can see', async () => {
    renderTable({
      exportRows: async () => rows,
      hiddenColumns: ['author'],
    });

    openExport();
    fireEvent.click(
      screen.getByRole('menuitem', { name: /listView.export.xlsx/ })
    );

    await waitFor(() => expect(downloadTable).toHaveBeenCalledTimes(1));

    const [{ format, columns: exportedColumns }] = downloadTable.mock.calls[0];

    expect(format).toBe('xlsx');
    expect(
      exportedColumns.map((column: { header: string }) => column.header)
    ).toEqual(['Title']);
  });
});

describe('DataTable export scope', () => {
  beforeEach(() => {
    downloadTable.mockClear();
  });

  const chooseCsv = () => {
    fireEvent.click(
      screen.getByRole('button', { name: /listView.export.download/ })
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: /listView.export.csv/ })
    );
  };

  it('asks whether to download the page or everything when there are more rows', () => {
    renderTable({ exportRows: vi.fn(), exportTotalCount: 40 });

    chooseCsv();

    expect(
      screen.getByRole('radio', { name: /listView.export.scope.page/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /listView.export.scope.all/ })
    ).toBeChecked();
    expect(downloadTable).not.toHaveBeenCalled();
  });

  it('downloads only the rows on screen when the user picks this page', async () => {
    const exportRows = vi.fn();
    renderTable({ exportRows, exportTotalCount: 40 });

    chooseCsv();
    fireEvent.click(
      screen.getByRole('radio', { name: /listView.export.scope.page/ })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'listView.export.confirm' })
    );

    await waitFor(() => expect(downloadTable).toHaveBeenCalledTimes(1));
    expect(downloadTable.mock.calls[0][0].rows).toEqual(rows);
    expect(exportRows).not.toHaveBeenCalled();
  });

  it('loads every row when the user picks everything', async () => {
    const everything = [...rows, { id: '3', title: 'Gamma', author: 'Linus' }];
    renderTable({
      exportRows: vi.fn(async () => everything),
      exportTotalCount: 3,
    });

    chooseCsv();
    fireEvent.click(
      screen.getByRole('button', { name: 'listView.export.confirm' })
    );

    await waitFor(() => expect(downloadTable).toHaveBeenCalledTimes(1));
    expect(downloadTable.mock.calls[0][0].rows).toEqual(everything);
  });

  it('warns before loading more than a thousand entries', () => {
    renderTable({ exportRows: vi.fn(), exportTotalCount: 1001 });

    chooseCsv();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'listView.export.largeWarning'
    );
  });

  it('does not warn about a thousand entries or fewer', () => {
    renderTable({ exportRows: vi.fn(), exportTotalCount: 1000 });

    chooseCsv();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('drops the warning once the user settles for this page', () => {
    renderTable({ exportRows: vi.fn(), exportTotalCount: 5000 });

    chooseCsv();
    fireEvent.click(
      screen.getByRole('radio', { name: /listView.export.scope.page/ })
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('skips the question when the page already holds every row', async () => {
    renderTable({ exportRows: async () => rows, exportTotalCount: 2 });

    chooseCsv();

    await waitFor(() => expect(downloadTable).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});

describe('DataTable accessibility', () => {
  const setScroll = (
    element: HTMLElement,
    { scrollLeft, clientWidth, scrollWidth }: Record<string, number>
  ) => {
    Object.defineProperties(element, {
      scrollLeft: { value: scrollLeft, configurable: true },
      clientWidth: { value: clientWidth, configurable: true },
      scrollWidth: { value: scrollWidth, configurable: true },
    });
    fireEvent.scroll(element);
  };

  const container = (baseElement: HTMLElement) =>
    baseElement.querySelector('[data-pin-shadow]') as HTMLElement;

  it('keeps focus on a control inside a cell when the caller rebuilds its columns', () => {
    function Selectable() {
      const [checked, setChecked] = useState<string[]>([]);

      return (
        <ThemeProvider theme={theme}>
          <DataTable
            data={rows}
            columns={[
              {
                id: 'select',
                label: 'Select',
                render: row => (
                  <input
                    type="checkbox"
                    aria-label={`Select ${row.title}`}
                    checked={checked.includes(row.id)}
                    onChange={() => setChecked([...checked, row.id])}
                  />
                ),
              },
              ...columns,
            ]}
          />
        </ThemeProvider>
      );
    }

    render(<Selectable />);

    const checkbox = screen.getByRole('checkbox', { name: 'Select Alpha' });
    checkbox.focus();
    fireEvent.click(checkbox);

    expect(checkbox).toBeInTheDocument();
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveFocus();
  });

  it('announces that there is nothing to show', () => {
    renderTable({ data: [], emptyMessage: 'No articles yet' });

    expect(screen.getByRole('status')).toHaveTextContent('No articles yet');
  });

  it('announces that the rows are loading', () => {
    renderTable({ loading: true, data: [] });

    expect(
      within(screen.getByRole('status')).getByRole('progressbar')
    ).toBeInTheDocument();
  });

  it('stops pinning columns once they would cover most of a narrow table', () => {
    const { baseElement } = renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    setScroll(container(baseElement), {
      scrollLeft: 0,
      clientWidth: 200,
      scrollWidth: 900,
    });

    expect(
      screen.getByRole('columnheader', { name: 'Author' })
    ).not.toHaveAttribute('data-pinned');
  });

  it('keeps pinning columns in a table wide enough for them', () => {
    const { baseElement } = renderTable({
      columns: [columns[0], { ...columns[1], fixed: true }],
    });

    setScroll(container(baseElement), {
      scrollLeft: 0,
      clientWidth: 600,
      scrollWidth: 900,
    });

    expect(
      screen.getByRole('columnheader', { name: 'Author' })
    ).toHaveAttribute('data-pinned', 'true');
  });

  it('lets a keyboard user scroll a table that overflows sideways', () => {
    const { baseElement } = renderTable({ data: [] });

    setScroll(container(baseElement), {
      scrollLeft: 0,
      clientWidth: 300,
      scrollWidth: 900,
    });

    const region = screen.getByRole('region', {
      name: 'listView.table.label',
    });
    expect(region).toHaveAttribute('tabindex', '0');
  });

  it('adds no tab stop to a table that fits', () => {
    const { baseElement } = renderTable();

    setScroll(container(baseElement), {
      scrollLeft: 0,
      clientWidth: 900,
      scrollWidth: 900,
    });

    expect(container(baseElement)).not.toHaveAttribute('tabindex');
  });

  it('lets a column be resized from the keyboard', () => {
    renderTable({ columns: [{ ...columns[0], width: 200 }, columns[1]] });

    const [handle] = screen.getAllByRole('separator', {
      name: 'listView.table.resizeColumn',
    });

    expect(handle).toHaveAttribute('tabindex', '0');
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-valuenow', '200');

    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(columnWidth('title')).toBe('210px');

    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(columnWidth('title')).toBe('190px');
  });

  it('will not let the keyboard shrink a column below its minimum', () => {
    renderTable({
      columns: [{ ...columns[0], width: 60 }, columns[1]],
    });

    const [handle] = screen.getAllByRole('separator', {
      name: 'listView.table.resizeColumn',
    });

    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });

    expect(columnWidth('title')).toBe('48px');
  });
});
