import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import {
  type BlockComment,
  type PlacedBlockComment,
  BlockComments,
} from './blockComments';

const theme = createTheme({ cssVariables: true });

const scrolledTo = vi.fn<(element: Element) => void>();
const arranged = vi.fn<(placed: readonly PlacedBlockComment[]) => void>();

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

const typo: BlockComment = {
  id: 'typo',
  tone: 'warning',
  text: 'macht Ernst',
  blockKey: 'title',
};
const source: BlockComment = {
  id: 'source',
  tone: 'error',
  text: 'Die Stadt spart',
  blockKey: 'body',
};

function Article({
  comments,
  active,
}: {
  comments: readonly BlockComment[];
  active?: string;
}) {
  const [activeId, setActiveId] = useState(active);

  return (
    <ThemeProvider theme={theme}>
      <button
        type="button"
        onClick={() => setActiveId('source')}
      >
        next
      </button>
      <BlockComments
        comments={comments}
        activeId={activeId}
        label={({ length }) => `${length} comments`}
        card={<p>{`card of ${activeId}`}</p>}
        cardLabel="Comment"
        onOpen={setActiveId}
        onClose={() => setActiveId(undefined)}
        onArrange={arranged}
      >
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
              Publibike <strong>kürzt</strong> nicht.
            </p>
            <p>Die Stadt spart.</p>
          </div>
        </div>
      </BlockComments>
    </ThemeProvider>
  );
}

const marks = () => [
  ...document.querySelectorAll<HTMLElement>('[data-block-text-mark]'),
];
const pins = () => screen.queryAllByRole('button', { name: /comments$/ });
const titleField = () => screen.getByRole('textbox', { name: 'title' });

beforeEach(() => {
  scrolledTo.mockClear();
  arranged.mockClear();
  Element.prototype.checkVisibility = () => true;
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolledTo(this);
  };
  Range.prototype.getClientRects = function getClientRects(this: Range) {
    const inBody = this.startContainer.parentElement?.closest(
      '[data-block-key="body"]'
    );

    return [
      rect(
        inBody ? 300 : 40,
        10 * this.startOffset,
        8 * this.toString().length,
        20
      ),
    ] as unknown as DOMRectList;
  };
  Element.prototype.getBoundingClientRect = function getBoundingClientRect(
    this: Element
  ) {
    const key = this.getAttribute('data-block-key');

    return (
      key === 'title' ? rect(20, 30, 400, 80)
      : key === 'body' ? rect(200, 30, 400, 300)
      : rect(10, 5, 600, 900)
    );
  };
});

describe('BlockComments', () => {
  it('leaves a text without comments alone', async () => {
    render(<Article comments={[]} />);

    expect(titleField()).toBeVisible();
    expect(pins()).toHaveLength(0);
    expect(marks()).toHaveLength(0);
  });

  it('puts an icon next to every passage and marks the passage softly', async () => {
    render(<Article comments={[source, typo]} />);

    await waitFor(() => expect(pins()).toHaveLength(2));

    const [first, second] = pins();

    expect(first).toHaveAttribute('data-tone', 'warning');
    expect(second).toHaveAttribute('data-tone', 'error');
    // Centred on the line of the passage: 40 + 20 / 2, minus the wrapper's
    // top (10) and half of the icon (13).
    expect(first).toHaveStyle({ top: '27px' });
    expect(second).toHaveStyle({ top: '287px' });
    expect(marks()).toHaveLength(2);
    expect(marks()[0]).toHaveStyle({ top: '30px', height: '20px' });
    expect(marks().some(mark => mark.hasAttribute('data-active'))).toBe(false);
    expect(scrolledTo).not.toHaveBeenCalled();
  });

  it('tells the order in the text and what it found', async () => {
    render(
      <Article
        comments={[
          source,
          { id: 'gone', tone: 'info', text: 'steht nicht da' },
          { ...typo, id: 'reworded', text: 'anders', blockKey: 'title' },
          typo,
        ]}
      />
    );

    await waitFor(() =>
      expect(arranged).toHaveBeenLastCalledWith([
        { id: 'gone', place: 'article' },
        { id: 'reworded', place: 'block' },
        { id: 'typo', place: 'text' },
        { id: 'source', place: 'text' },
      ])
    );
  });

  it('keeps the order while the text is hidden, without the comments that left', async () => {
    const { rerender } = render(<Article comments={[source, typo]} />);

    await waitFor(() =>
      expect(arranged).toHaveBeenLastCalledWith([
        { id: 'typo', place: 'text' },
        { id: 'source', place: 'text' },
      ])
    );

    Element.prototype.checkVisibility = () => false;
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Element.prototype.getBoundingClientRect = () => rect(0, 0, 0, 0);

    const later = { ...typo, id: 'later' };
    rerender(<Article comments={[source, later, typo]} />);
    await new Promise(resolve => setTimeout(resolve, 200));

    expect(arranged).toHaveBeenLastCalledWith([
      { id: 'typo', place: 'text' },
      { id: 'source', place: 'text' },
    ]);

    rerender(<Article comments={[source, later]} />);

    await waitFor(() =>
      expect(arranged).toHaveBeenLastCalledWith([
        { id: 'source', place: 'text' },
      ])
    );
  });

  it('shares one icon between comments on the same line', async () => {
    render(
      <Article
        comments={[
          { ...typo, tone: 'info' },
          { ...typo, id: 'more', text: 'Stadt', tone: 'error' },
        ]}
      />
    );

    await waitFor(() => expect(pins()).toHaveLength(1));

    expect(pins()[0]).toHaveAccessibleName('2 comments');
    expect(pins()[0]).toHaveTextContent('2');
    expect(pins()[0]).toHaveAttribute('data-tone', 'error');
  });

  it('keeps the icons above everything a block draws and below the page header', async () => {
    // Highest layer inside a block (flexBlock.tsx, flexTile.tsx); the sticky
    // text toolbar is on 2. The page header is editorTemplate.tsx.
    const highestBlockLayer = 3;
    const pageHeaderLayer = 10;

    render(<Article comments={[typo]} />);
    await waitFor(() => expect(pins()).toHaveLength(1));

    const layer = Number(getComputedStyle(pins()[0]).zIndex);

    expect(layer).toBeGreaterThan(highestBlockLayer);
    expect(layer).toBeLessThan(pageHeaderLayer);
  });

  it('opens the comment next to its passage, and closes it again', async () => {
    render(<Article comments={[typo, source]} />);
    await waitFor(() => expect(pins()).toHaveLength(2));

    fireEvent.click(pins()[0]);

    const card = await screen.findByRole('dialog', { name: 'Comment' });

    expect(card).toHaveTextContent('card of typo');
    expect(card).toHaveFocus();
    expect(pins()[0]).toHaveAttribute('aria-expanded', 'true');
    expect(marks()[0]).toHaveAttribute('data-active');
    expect(marks()[1]).not.toHaveAttribute('data-active');

    fireEvent.click(pins()[0]);

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(pins()[0]).toHaveFocus();
  });

  it('closes on Escape', async () => {
    render(
      <Article
        comments={[typo]}
        active="typo"
      />
    );
    await screen.findByRole('dialog', { name: 'Comment' });

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
  });

  it('leads to the open comment once, and not again while the text is edited', async () => {
    render(
      <Article
        comments={[typo, source]}
        active="typo"
      />
    );

    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(1));
    expect(scrolledTo).toHaveBeenCalledWith(pins()[0]);

    titleField().focus();
    fireEvent.input(titleField(), { target: { value: 'Bern macht Ernst' } });

    await waitFor(() => expect(marks()[0]).toHaveStyle({ left: '45px' }));
    expect(scrolledTo).toHaveBeenCalledTimes(1);
    expect(titleField()).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'next' }));

    await waitFor(() => expect(scrolledTo).toHaveBeenCalledTimes(2));
    expect(scrolledTo).toHaveBeenLastCalledWith(pins()[1]);
  });

  it('stays at the block when the passage was reworded, and frames it when open', async () => {
    render(<Article comments={[typo]} />);
    await waitFor(() => expect(marks()).toHaveLength(1));

    fireEvent.input(titleField(), { target: { value: 'Die Stadt handelt' } });

    await waitFor(() => expect(marks()).toHaveLength(0));
    expect(pins()).toHaveLength(1);

    fireEvent.click(pins()[0]);

    await waitFor(() => expect(marks()).toHaveLength(1));
    expect(marks()[0]).toHaveAttribute('data-block-text-mark', 'block');
    expect(marks()[0]).toHaveStyle({
      top: '10px',
      left: '25px',
      width: '400px',
      height: '80px',
    });
  });

  it('marks every place of a text that is there more than once', async () => {
    render(
      <Article
        comments={[{ ...typo, text: 'Die Stadt', blockKey: undefined }]}
      />
    );

    await waitFor(() => expect(marks()).toHaveLength(2));
    expect(pins()).toHaveLength(1);
  });
});
