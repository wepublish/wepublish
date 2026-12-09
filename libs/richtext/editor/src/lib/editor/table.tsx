import { TableCell, TableHeader } from '@tiptap/extension-table';

const borderColor = {
  default: null,
  parseHTML: (element: HTMLElement) =>
    element.getAttribute('data-border-color'),
  renderHTML: ({ borderColor }: Record<string, string | null>) =>
    borderColor ?
      {
        'data-border-color': borderColor,
        style: `border-color: ${borderColor}`,
      }
    : {},
};

export const TableCellWithBorder = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), borderColor };
  },
});

export const TableHeaderWithBorder = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), borderColor };
  },
});
