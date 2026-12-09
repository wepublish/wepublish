import { getSchema } from '@tiptap/core';
import { TableKit } from '@tiptap/extension-table';
import { DOMSerializer } from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import { TableCellWithBorder, TableHeaderWithBorder } from './table';

const schema = getSchema([
  StarterKit,
  TableKit.configure({ tableCell: false, tableHeader: false }),
  TableCellWithBorder,
  TableHeaderWithBorder,
]);

const renderCell = (type: string, borderColor: string | null) =>
  DOMSerializer.fromSchema(schema).serializeNode(
    schema.nodeFromJSON({
      type,
      attrs: { borderColor },
      content: [{ type: 'paragraph' }],
    })
  ) as HTMLElement;

describe.each(['tableCell', 'tableHeader'])('%s border colour', type => {
  it('leaves the border colour out when the cell has none', () => {
    const cell = renderCell(type, null);

    expect(cell.hasAttribute('style')).toBe(false);
    expect(cell.hasAttribute('data-border-color')).toBe(false);
  });

  it('draws the border colour the cell has', () => {
    const cell = renderCell(type, 'red');

    expect(cell.style.borderColor).toBe('red');
    expect(cell.dataset.borderColor).toBe('red');
  });
});
