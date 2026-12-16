import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { CSSProperties } from 'react';
import { RichtextEditor } from '../richtext-editor';

const theme = createTheme({ cssVariables: true });

const content = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] },
  ],
};

const linked = (href: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Hello',
          marks: [{ type: 'link', attrs: { href } }],
        },
      ],
    },
  ],
});

const renderEditor = (defaultValue: object = content) => {
  const view = render(
    <MockedProvider>
      <ThemeProvider theme={theme}>
        <div style={{ '--wep-sticky-top': '66px' } as CSSProperties}>
          <RichtextEditor defaultValue={defaultValue} />
        </div>
      </ThemeProvider>
    </MockedProvider>
  );

  return view.container.querySelector('.ProseMirror') as HTMLElement;
};

const pressModK = (target: HTMLElement) =>
  fireEvent.keyDown(target, {
    key: 'k',
    code: 'KeyK',
    ...(/Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }),
  });

describe('toolbar', () => {
  it('sticks below whatever sticky navigation the page has', () => {
    const prosemirror = renderEditor();
    const toolbar = prosemirror
      .closest('.MuiPaper-root')
      ?.querySelector<HTMLElement>(':scope > :first-child');

    expect(toolbar).not.toBeNull();
    expect(getComputedStyle(toolbar!).position).toBe('sticky');
    expect(getComputedStyle(toolbar!).top).toBe('66px');
  });
});

describe('link shortcut', () => {
  it('opens the link menu on Mod+K and keeps the keystroke to itself', async () => {
    const prosemirror = renderEditor();
    prosemirror.focus();

    const notCancelled = pressModK(prosemirror);

    expect(notCancelled).toBe(false);
    await waitFor(() =>
      expect(screen.getByText('richtext.link.title')).toBeInTheDocument()
    );
  });

  it('opens the bubble menu link menu once on Mod+K over a selection', async () => {
    const prosemirror = renderEditor();
    const editor = (prosemirror as HTMLElement & { editor: Editor }).editor;
    editor.commands.focus();
    editor.commands.setTextSelection({ from: 1, to: 6 });

    pressModK(prosemirror);

    await waitFor(() =>
      expect(screen.getAllByText('richtext.link.title')).toHaveLength(1)
    );
  });
});

describe('open link button', () => {
  const openLinkOf = async (href: string) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const prosemirror = renderEditor(linked(href));
    const editor = (prosemirror as HTMLElement & { editor: Editor }).editor;
    editor.commands.focus();
    editor.commands.setTextSelection(3);

    pressModK(prosemirror);
    fireEvent.click(await screen.findByTitle('richtext.link.openLink'));

    return open;
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a web link in a new tab', async () => {
    expect(await openLinkOf('https://example.com/a')).toHaveBeenCalledWith(
      'https://example.com/a',
      '_blank',
      'noopener,noreferrer'
    );
  });

  it.each([
    // eslint-disable-next-line no-script-url
    'javascript:alert(document.domain)',
    'data:text/html,<script>1</script>',
    ' JavaScript:alert(1)',
  ])('does not open %s, which a collaborator may have written', async href => {
    expect(await openLinkOf(href)).not.toHaveBeenCalled();
  });
});
