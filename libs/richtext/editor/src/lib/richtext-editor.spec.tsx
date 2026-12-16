import '@testing-library/jest-dom/vitest';
import { MockedProvider } from '@apollo/client/testing/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import userEvent from '@testing-library/user-event';
import { editorI18n, WebsiteSettingsDocument } from '@wepublish/editor/api';
import {
  mockOperation,
  mockRichTextParagraph,
  mockWebsiteSettings,
} from '@wepublish/mocks/website';
import i18next, { t } from 'i18next';
import { ComponentProps } from 'react';
import { initReactI18next } from 'react-i18next';
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
} from 'y-protocols/awareness';
import * as Y from 'yjs';
import type {} from '../theme-vars';
import { richtextSchema } from './richtext-editor.config';
import { RichtextEditor } from './richtext-editor';

const editorTheme = createTheme({ cssVariables: true });

const websiteSettings = mockOperation(WebsiteSettingsDocument, {
  variables: {},
  maxUsageCount: Number.POSITIVE_INFINITY,
  data: { __typename: 'Query', websiteSettings: mockWebsiteSettings() },
});

const renderEditor = (props: ComponentProps<typeof RichtextEditor> = {}) => {
  const onChange = vi.fn();
  const ui = (editorProps: ComponentProps<typeof RichtextEditor>) => (
    <MockedProvider mocks={[websiteSettings]}>
      <ThemeProvider theme={editorTheme}>
        <span id="label">Biography</span>
        <RichtextEditor
          onChange={onChange}
          {...editorProps}
        />
      </ThemeProvider>
    </MockedProvider>
  );

  const result = render(ui(props));

  return {
    ...result,
    onChange,
    rerender: (next: ComponentProps<typeof RichtextEditor>) =>
      result.rerender(ui(next)),
  };
};

const findContent = () =>
  waitFor(() => {
    const content = document.querySelector<HTMLElement>('.tiptap');

    if (!content) {
      throw new Error('The editor has not mounted yet');
    }

    return content;
  });

const findMenuBar = () =>
  screen.findByRole('toolbar', { name: t('richtext.menuBar.label') });

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'cimode' });
  await editorI18n.init({ lng: 'cimode' });
});

describe('RichtextEditor', () => {
  it('shows the default value without reporting a change', async () => {
    const { onChange } = renderEditor({
      defaultValue: mockRichTextParagraph('Hallo Welt'),
    });

    expect(await findContent()).toHaveTextContent('Hallo Welt');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reports typed text as json and html', async () => {
    const user = userEvent.setup();
    const { onChange } = renderEditor();

    const content = await findContent();
    await user.type(content.querySelector('p') ?? content, 'Neu');

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({
        html: '<p>Neu</p>',
        json: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              attrs: { textAlign: null },
              content: [{ type: 'text', text: 'Neu' }],
            },
          ],
        },
      })
    );
  });

  it('formats the selected text from the menu bar', async () => {
    const user = userEvent.setup();
    const { onChange } = renderEditor({
      defaultValue: mockRichTextParagraph('Fett'),
    });

    await user.click(await findContent());
    await user.keyboard('{Control>}a{/Control}');
    await user.click(
      within(await findMenuBar()).getByRole('button', {
        name: t('richtext.menuBar.bold'),
      })
    );

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ html: '<p><strong>Fett</strong></p>' })
      )
    );
  });

  it('replaces the content with a new value without reporting a change', async () => {
    const { onChange, rerender } = renderEditor({
      value: mockRichTextParagraph('Erste Fassung'),
    });

    expect(await findContent()).toHaveTextContent('Erste Fassung');

    rerender({ value: mockRichTextParagraph('Zweite Fassung') });

    await waitFor(() =>
      expect(document.querySelector('.tiptap')).toHaveTextContent(
        'Zweite Fassung'
      )
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('cannot be edited while disabled and can again once enabled', async () => {
    const user = userEvent.setup();
    const { onChange, rerender } = renderEditor({ disabled: true });

    const content = await findContent();
    expect(content).toHaveAttribute('contenteditable', 'false');

    await user.type(content, 'Gesperrt');
    expect(onChange).not.toHaveBeenCalled();

    rerender({ disabled: false });

    await waitFor(() =>
      expect(document.querySelector('.tiptap')).toHaveAttribute(
        'contenteditable',
        'true'
      )
    );
  });

  it('names every menu bar control', async () => {
    renderEditor();

    const menuBar = within(await findMenuBar());

    expect(
      menuBar.getByRole('combobox', { name: t('richtext.menuBar.textStyle') })
    ).toBeInTheDocument();

    for (const key of [
      'undo',
      'redo',
      'bold',
      'italic',
      'underline',
      'strike',
      'subscript',
      'superscript',
      'textColor',
      'backgroundColor',
      'bulletList',
      'orderedList',
      'alignLeft',
      'alignCenter',
      'alignRight',
      'link',
      'table',
      'codeBlock',
      'blockquote',
      'invisibleCharacters',
    ]) {
      expect(
        menuBar.getByRole('button', { name: t(`richtext.menuBar.${key}`) })
      ).toBeInTheDocument();
    }
  });

  it('marks the active formatting as pressed', async () => {
    const user = userEvent.setup();
    renderEditor({ defaultValue: mockRichTextParagraph('Fett') });

    const menuBar = within(await findMenuBar());
    const bold = menuBar.getByRole('button', {
      name: t('richtext.menuBar.bold'),
    });
    const codeBlock = menuBar.getByRole('button', {
      name: t('richtext.menuBar.codeBlock'),
    });
    const blockquote = menuBar.getByRole('button', {
      name: t('richtext.menuBar.blockquote'),
    });
    const invisibleCharacters = menuBar.getByRole('button', {
      name: t('richtext.menuBar.invisibleCharacters'),
    });

    expect(bold).toHaveAttribute('aria-pressed', 'false');
    expect(codeBlock).toHaveAttribute('aria-pressed', 'false');
    expect(blockquote).toHaveAttribute('aria-pressed', 'false');
    expect(invisibleCharacters).toHaveAttribute('aria-pressed', 'false');

    await user.click(await findContent());
    await user.click(bold);
    await waitFor(() => expect(bold).toHaveAttribute('aria-pressed', 'true'));

    await user.click(blockquote);
    await waitFor(() =>
      expect(blockquote).toHaveAttribute('aria-pressed', 'true')
    );

    await user.click(invisibleCharacters);
    await waitFor(() =>
      expect(invisibleCharacters).toHaveAttribute('aria-pressed', 'true')
    );
  });

  it('names the table controls once the cursor is in a table', async () => {
    const user = userEvent.setup();
    renderEditor();

    await user.click(await findContent());
    await user.click(
      within(await findMenuBar()).getByRole('button', {
        name: t('richtext.menuBar.table'),
      })
    );

    const tableBar = within(
      await screen.findByRole('toolbar', { name: t('richtext.table.label') })
    );

    for (const key of [
      'addColumnBefore',
      'addColumnAfter',
      'deleteColumn',
      'addRowBefore',
      'addRowAfter',
      'deleteRow',
      'mergeCells',
      'splitCell',
    ]) {
      expect(
        tableBar.getByRole('button', { name: t(`richtext.table.${key}`) })
      ).toBeInTheDocument();
    }

    expect(
      tableBar.getByRole('button', { name: t('richtext.table.headerCell') })
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('names the editable area with aria-label', async () => {
    renderEditor({ 'aria-label': 'Description' });

    const textbox = await screen.findByRole('textbox', {
      name: 'Description',
    });
    expect(textbox).toHaveAttribute('aria-multiline', 'true');
  });

  it('names the editable area with aria-labelledby', async () => {
    renderEditor({ 'aria-labelledby': 'label' });

    expect(
      await screen.findByRole('textbox', { name: 'Biography' })
    ).toBeInTheDocument();
  });

  it('follows a changed label', async () => {
    const { rerender } = renderEditor({ 'aria-label': 'Description' });

    await screen.findByRole('textbox', { name: 'Description' });
    rerender({ 'aria-label': 'Lead' });

    expect(
      await screen.findByRole('textbox', { name: 'Lead' })
    ).toBeInTheDocument();
  });

  it('renders the drag handle as a named, non-submitting button', async () => {
    renderEditor();

    await findContent();

    const handle = document.querySelector<HTMLButtonElement>(
      `button[aria-label="${t('richtext.dragHandle')}"]`
    );

    expect(handle).not.toBeNull();
    expect(handle).toHaveAttribute('type', 'button');
    expect(handle).toHaveAttribute('tabindex', '-1');
  });

  describe('collaboration', () => {
    const REMOTE = 'remote';

    function setupCollab(text: string) {
      const local = new Y.Doc();
      const remote = new Y.Doc();

      local.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin !== REMOTE) {
          Y.applyUpdate(remote, update, REMOTE);
        }
      });
      remote.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin !== REMOTE) {
          Y.applyUpdate(local, update, REMOTE);
        }
      });

      const fragment = local.getXmlFragment('body');

      prosemirrorJSONToYXmlFragment(
        richtextSchema(),
        mockRichTextParagraph(text),
        fragment
      );

      const awareness = new Awareness(local);
      const peer = new Awareness(remote);

      awareness.setLocalStateField('user', { id: 'me', name: 'Ich' });

      return {
        fragment,
        remoteFragment: remote.getXmlFragment('body'),
        awareness,
        peer,
        collaboration: { fragment, awareness, colorOf: () => '#0d47a1' },
      };
    }

    it('shows the shared document and ignores value', async () => {
      const { collaboration } = setupCollab('Geteilt');

      renderEditor({
        collaboration,
        value: mockRichTextParagraph('Lokal'),
      });

      const content = await findContent();

      await waitFor(() => expect(content).toHaveTextContent('Geteilt'));
      expect(content).not.toHaveTextContent('Lokal');
    });

    it('shows a remote change without reporting it as a change', async () => {
      const { collaboration, remoteFragment } = setupCollab('Alt');
      const { onChange } = renderEditor({ collaboration });
      const content = await findContent();

      await waitFor(() => expect(content).toHaveTextContent('Alt'));

      act(() => {
        const paragraph = remoteFragment.get(0) as Y.XmlElement;

        (paragraph.get(0) as Y.XmlText).insert(3, ' und neu');
      });

      await waitFor(() => expect(content).toHaveTextContent('Alt und neu'));
      expect(onChange).not.toHaveBeenCalled();
    });

    it('reports local typing as a change', async () => {
      const user = userEvent.setup();
      const { collaboration } = setupCollab('Alt');
      const { onChange } = renderEditor({ collaboration });
      const content = await findContent();

      await waitFor(() => expect(content).toHaveTextContent('Alt'));
      await user.type(content.querySelector('p') ?? content, '!');

      await waitFor(() =>
        expect(onChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ html: '<p>Alt!</p>' })
        )
      );
    });

    it('does not mount its own undo history next to the collaborative one', async () => {
      const warn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      const { collaboration } = setupCollab('Alt');

      renderEditor({ collaboration });
      await findContent();

      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('undo'));
      warn.mockRestore();
    });

    it('leaves a cursor in another shared type alone when it unmounts', async () => {
      const { collaboration, awareness, fragment } = setupCollab('Alt');
      const title = fragment.doc?.getText('title') ?? new Y.Text();

      title.insert(0, 'Titel');

      const elsewhere = {
        anchor: Y.relativePositionToJSON(
          Y.createRelativePositionFromTypeIndex(title, 2)
        ),
        head: Y.relativePositionToJSON(
          Y.createRelativePositionFromTypeIndex(title, 2)
        ),
      };
      const { unmount } = renderEditor({ collaboration });

      await findContent();
      act(() => awareness.setLocalStateField('cursor', elsewhere));
      unmount();

      expect(awareness.getLocalState()?.['cursor']).toEqual(elsewhere);
    });

    it('clears its own cursor when it unmounts', async () => {
      const { collaboration, awareness, fragment } = setupCollab('Alt');
      const { unmount } = renderEditor({ collaboration });

      await findContent();

      const inside = Y.relativePositionToJSON(
        Y.createRelativePositionFromTypeIndex(
          (fragment.get(0) as Y.XmlElement).get(0) as Y.XmlText,
          1
        )
      );

      act(() =>
        awareness.setLocalStateField('cursor', { anchor: inside, head: inside })
      );
      unmount();

      expect(awareness.getLocalState()?.['cursor']).toBeNull();
    });

    it('shows a peer caret with their name in their colour, hidden from assistive technology', async () => {
      const { collaboration, peer, awareness, remoteFragment } =
        setupCollab('Alt');

      renderEditor({ collaboration });
      await findContent();

      act(() => {
        const position = Y.relativePositionToJSON(
          Y.createRelativePositionFromTypeIndex(
            (remoteFragment.get(0) as Y.XmlElement).get(0) as Y.XmlText,
            1
          )
        );

        peer.setLocalState({
          user: { id: 'u1', name: 'Ada Lovelace' },
          cursor: { anchor: position, head: position },
        });
        applyAwarenessUpdate(
          awareness,
          encodeAwarenessUpdate(peer, [peer.clientID]),
          REMOTE
        );
      });

      const label = await waitFor(() => {
        const found = document.querySelector<HTMLElement>(
          '.collaboration-carets__label'
        );

        if (!found) {
          throw new Error('No peer caret yet');
        }

        return found;
      });

      expect(label).toHaveTextContent('Ada Lovelace');
      expect(label.style.backgroundColor).toBe('#0d47a1');
      expect(label.closest('.collaboration-carets__caret')).toHaveAttribute(
        'aria-hidden',
        'true'
      );
    });
  });
});
