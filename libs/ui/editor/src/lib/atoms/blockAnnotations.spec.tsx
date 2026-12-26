import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MdTitle } from 'react-icons/md';

import { BlockAnnotation, BlockAnnotationsContext } from './blockAnnotations';
import { BlockList, BlockListValue } from './blockList';

vi.mock('@apollo/client/react', () => ({
  useQuery: () => ({ data: undefined, loading: false }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const theme = createTheme({ cssVariables: true });

type TextBlock = BlockListValue<'text', { text: string }>;

const blockMap = {
  text: {
    label: 'Text',
    icon: <MdTitle />,
    group: 'text' as const,
    defaultValue: { text: '' },
    field: ({ value }: { value: { text: string } }) => (
      <p data-testid="block">{value.text}</p>
    ),
  },
};

function Blocks({
  annotations,
}: {
  annotations: Map<string, BlockAnnotation> | null;
}) {
  const [values, setValues] = useState<TextBlock[]>(
    ['lead', 'body'].map(text => ({ key: text, type: 'text', value: { text } }))
  );

  return (
    <ThemeProvider theme={theme}>
      <BlockAnnotationsContext.Provider value={annotations}>
        <BlockList<TextBlock>
          value={values}
          onChange={setValues}
          blockMap={blockMap as never}
        />
      </BlockAnnotationsContext.Provider>
    </ThemeProvider>
  );
}

const blockOf = (text: string) =>
  screen
    .getByText(text)
    .closest<HTMLElement>('[data-block-key]') as HTMLElement;

describe('block annotations', () => {
  const annotations = new Map<string, BlockAnnotation>([
    [
      'body',
      {
        tone: 'warning',
        count: 2,
        label: '2 Rückmeldungen',
        content: <p>Tippfehler in «zurük»</p>,
      },
    ],
  ]);

  it('leaves blocks alone without annotations', () => {
    render(<Blocks annotations={null} />);

    expect(blockOf('body')).not.toHaveAttribute('data-block-annotation');
    expect(
      screen.queryByRole('button', { name: /Rückmeldungen/ })
    ).not.toBeInTheDocument();
  });

  it('marks the annotated block and only that one', () => {
    render(<Blocks annotations={annotations} />);

    expect(blockOf('body')).toHaveAttribute('data-block-annotation', 'warning');
    expect(blockOf('lead')).not.toHaveAttribute('data-block-annotation');

    const badge = within(blockOf('body')).getByRole('button', {
      name: '2 Rückmeldungen',
    });

    expect(badge).toHaveTextContent('2');
    expect(
      within(blockOf('lead')).queryByRole('button', { name: /Rückmeldungen/ })
    ).not.toBeInTheDocument();
  });

  it('keeps the badge above everything a block draws and below the page header', () => {
    // Highest layer inside a block (flexBlock.tsx, flexTile.tsx); the sticky
    // text toolbar is on 2. The page header is editorTemplate.tsx.
    const highestBlockLayer = 3;
    const pageHeaderLayer = 10;

    render(<Blocks annotations={annotations} />);

    const badge = screen.getByRole('button', { name: '2 Rückmeldungen' });
    const layer = Number(getComputedStyle(badge).zIndex);

    expect(layer).toBeGreaterThan(highestBlockLayer);
    expect(layer).toBeLessThan(pageHeaderLayer);
  });

  it('opens what was annotated next to the block', () => {
    render(<Blocks annotations={annotations} />);

    expect(screen.queryByText('Tippfehler in «zurük»')).not.toBeInTheDocument();

    const badge = screen.getByRole('button', { name: '2 Rückmeldungen' });
    fireEvent.click(badge);

    expect(badge).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Tippfehler in «zurük»')).toBeInTheDocument();
  });

  it('follows the block when it moves', () => {
    render(<Blocks annotations={annotations} />);

    fireEvent.click(
      within(blockOf('body')).getByRole('button', {
        name: 'blockList.moveBlockUp',
      })
    );

    const blocks = screen
      .getAllByTestId('block')
      .map(block => block.textContent);

    expect(blocks).toEqual(['body', 'lead']);
    expect(blockOf('body')).toHaveAttribute('data-block-annotation', 'warning');
  });
});
