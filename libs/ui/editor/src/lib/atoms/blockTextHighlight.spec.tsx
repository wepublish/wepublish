import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  type BlockTextHighlightTarget,
  BlockTextHighlight,
} from './blockTextHighlight';

const theme = createTheme({ cssVariables: true });

const scrolledTo = vi.fn<(mark: Element) => void>();

const rect = (top: number, left: number, width: number, height: number) =>
  ({
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect;

function Article({ target }: { target: BlockTextHighlightTarget | null }) {
  return (
    <ThemeProvider theme={theme}>
      <BlockTextHighlight target={target}>
        <div data-block-key="title">
          <textarea
            aria-label="title"
            defaultValue="Die Stadt macht Ernst"
          />
        </div>

        <div data-block-key="body">
          <div
            contentEditable="true"
            suppressContentEditableWarning
          >
            <p>
              Publibike <strong>macht</strong> Ernst.
            </p>
            <p>Die Stadt spart.</p>
          </div>
        </div>
      </BlockTextHighlight>
    </ThemeProvider>
  );
}

const marks = () => [
  ...document.querySelectorAll<HTMLElement>('[data-block-text-mark]'),
];

const target = (
  overrides: Partial<BlockTextHighlightTarget> = {}
): BlockTextHighlightTarget => ({
  id: 'finding-1',
  tone: 'warning',
  text: 'macht Ernst',
  ...overrides,
});

beforeEach(() => {
  scrolledTo.mockClear();
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolledTo(this);
  };
  Range.prototype.getClientRects = function getClientRects(this: Range) {
    return [
      rect(40, 10 * this.startOffset, 8 * this.toString().length, 20),
    ] as unknown as DOMRectList;
  };
  Element.prototype.getBoundingClientRect = function getBoundingClientRect(
    this: Element
  ) {
    return this.hasAttribute('data-block-key') ?
        rect(100, 30, 400, 80)
      : rect(10, 5, 600, 900);
  };
});

describe('BlockTextHighlight', () => {
  it('marks nothing without a target', () => {
    render(<Article target={null} />);

    expect(marks()).toHaveLength(0);
    expect(screen.getByRole('textbox', { name: 'title' })).toBeVisible();
  });

  it('marks every place of the text and leads to the first one', async () => {
    render(<Article target={target()} />);

    await waitFor(() => expect(marks().length).toBeGreaterThan(1));

    expect(marks().every(mark => mark.dataset['tone'] === 'warning')).toBe(
      true
    );
    expect(marks()[0]).toHaveStyle({ top: '30px', height: '20px' });
    expect(scrolledTo).toHaveBeenCalledTimes(1);
    expect(scrolledTo).toHaveBeenCalledWith(marks()[0]);
  });

  it('marks the place in one block only when told which', async () => {
    render(<Article target={target({ blockKey: 'title' })} />);

    await waitFor(() => expect(marks()).toHaveLength(1));

    expect(marks()[0]).toHaveStyle({ left: '95px', width: '88px' });
  });

  it('frames the block when there is no text to mark', async () => {
    render(<Article target={target({ text: null, blockKey: 'body' })} />);

    await waitFor(() => expect(marks()).toHaveLength(1));

    expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'block');
    expect(marks()[0]).toHaveStyle({
      top: '90px',
      left: '25px',
      width: '400px',
      height: '80px',
    });
    expect(scrolledTo).toHaveBeenCalledWith(marks()[0]);
  });

  it('leads there again for a new target, and not while the same one stays', async () => {
    const { rerender } = render(<Article target={target()} />);

    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(1));

    fireEvent.input(screen.getByRole('textbox', { name: 'title' }), {
      target: { value: 'Bern macht Ernst' },
    });
    await waitFor(() => expect(marks()[0]).toHaveStyle({ left: '45px' }));

    expect(scrolledTo).toHaveBeenCalledTimes(1);

    rerender(<Article target={target({ id: 'finding-1:again' })} />);

    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(2));
  });

  it('follows the text while it is edited and lets go of a place that is gone', async () => {
    render(<Article target={target({ blockKey: 'title' })} />);

    await waitFor(() => expect(marks()).toHaveLength(1));

    fireEvent.input(screen.getByRole('textbox', { name: 'title' }), {
      target: { value: 'Die Stadt handelt' },
    });

    await waitFor(() => expect(marks()).toHaveLength(0));
  });

  it('takes the marks away with the target', async () => {
    const { rerender } = render(<Article target={target()} />);

    await waitFor(() => expect(marks().length).toBeGreaterThan(0));

    rerender(<Article target={null} />);

    expect(marks()).toHaveLength(0);
  });
});
