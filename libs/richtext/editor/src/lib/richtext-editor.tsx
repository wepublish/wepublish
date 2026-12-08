import {
  Editor,
  EditorContent,
  EditorContext,
  useEditor,
  UseEditorOptions,
} from '@tiptap/react';

import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { defaultSelectionBuilder, ySyncPluginKey } from '@tiptap/y-tiptap';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { MenuBar } from './editor/menu-bar';
import styled from '@emotion/styled';
import { Box, css, Paper } from '@mui/material';
import { BubbleMenu } from './editor/bubble-menu';
import { editorConfig, richtextExtensions } from './richtext-editor.config';
import { DragHandle } from './editor/drag-handle';
import { CaretLinkPopover } from './editor/link-popover';
import { FooterActions } from './editor/footer-actions';
import { RichtextJSONDocument } from '@wepublish/richtext';
import { forwardRef, useEffect, useMemo, useRef } from 'react';
import { equals } from 'ramda';
import { useTranslation } from 'react-i18next';

export const RichtextEditorWrapper = styled(Paper)``;

const StyledEditorContent = styled(EditorContent)`
  .tiptap {
    padding: ${({ theme }) => theme.spacing(3, 3, 3, 7)};
    outline: none;

    &.resize-cursor {
      cursor: ew-resize;
      cursor: col-resize;
    }

    *:first-child {
      margin-top: 0;
    }

    *:last-child {
      margin-bottom: 0;
    }
  }

  pre {
    border-radius: 6px;
    padding: ${({ theme }) => theme.spacing(1.5)};
    background-color: ${({ theme }) => theme.vars.palette.grey[800]};
    color: ${({ theme }) =>
      theme.palette.getContrastText(theme.palette.grey[800])};
  }

  a[data-variant] {
    display: inline-flex;
    align-items: center;
    padding: ${({ theme }) => theme.spacing(0.75, 2.5)};
    border-radius: ${({ theme }) => theme.shape.borderRadius}px;
    background-color: ${({ theme }) => theme.vars.palette.primary.main};
    color: ${({ theme }) => theme.vars.palette.primary.contrastText};
    font-weight: 600;
    text-decoration: none;
  }

  a[data-variant='buttonLinkSecondary'] {
    background-color: ${({ theme }) => theme.vars.palette.secondary.main};
    color: ${({ theme }) => theme.vars.palette.secondary.contrastText};
  }

  // MUI theme
  p,
  li {
    ${({ theme }) => css(theme.typography.body1)}
  }

  h1 {
    ${({ theme }) => css(theme.typography.h1)}
  }

  h2 {
    ${({ theme }) => css(theme.typography.h2)}
  }

  h3 {
    ${({ theme }) => css(theme.typography.h3)}
  }

  h4 {
    ${({ theme }) => css(theme.typography.h4)}
  }

  h5 {
    ${({ theme }) => css(theme.typography.h5)}
  }

  h6 {
    ${({ theme }) => css(theme.typography.h6)}
  }

  // Blockquote
  blockquote {
    border-left: 3px solid ${({ theme }) => theme.vars.palette.text.disabled};
    margin: 1.5rem 0;
    padding-left: 1rem;
  }

  // Tables
  table {
    border-collapse: collapse;
    margin: 0;
    overflow: hidden;
    table-layout: fixed;
    width: 100%;

    td,
    th {
      border: 1px solid ${({ theme }) => theme.vars.palette.divider};
      box-sizing: border-box;
      min-width: 1em;
      padding: 6px 8px;
      position: relative;
      vertical-align: top;

      p {
        margin: 0;
      }
    }

    th {
      background-color: ${({ theme }) => theme.vars.palette.grey['300']};
      font-weight: bold;
      text-align: left;
    }

    [data-mui-color-scheme='dark'] & th {
      background-color: ${({ theme }) => theme.vars.palette.grey['800']};
    }
  }

  // Wrapper around tables by TipTap
  .tableWrapper {
    margin: 1.5rem 0;
    overflow-x: auto;
  }

  .selectedCell {
    border-style: dashed;
  }

  // Placeholder
  .is-empty::before {
    color: ${({ theme }) => theme.vars.palette.grey[400]};
    content: attr(data-placeholder);
    float: left;
    height: 0;
    pointer-events: none;
  }

  .collaboration-carets__caret {
    border-left: 1px solid;
    border-right: 1px solid;
    margin-left: -1px;
    margin-right: -1px;
    position: relative;
    word-break: normal;
    pointer-events: none;
    user-select: none;
  }

  .collaboration-carets__label {
    position: absolute;
    top: -1.4em;
    left: -1px;
    padding: 0.1rem 0.3rem;
    border-radius: 3px 3px 3px 0;
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    line-height: normal;
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
  }

  .ProseMirror-selectednode:not(img):not(pre):not(.react-renderer) {
    background-color: rgb(
      from ${({ theme }) => theme.vars.palette.primary.main} r g b / 13%
    );
    border-radius: 0.5rem;

    &:is(blockquote) {
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
    }
  }
`;

export type RichtextCollaboration = {
  fragment: Y.XmlFragment;
  awareness: Awareness;
  colorOf: (id: string) => string;
};

type CaretUser = { id?: unknown; name?: unknown };

const isInside = (
  type: Y.AbstractType<unknown> | null,
  root: Y.XmlFragment
) => {
  for (let current = type; current !== null;) {
    if (current === root) {
      return true;
    }

    const parent = current._item?.parent;

    current = parent instanceof Y.AbstractType ? parent : null;
  }

  return false;
};

const ownsCursor = (awareness: Awareness, fragment: Y.XmlFragment) => {
  const cursor: unknown = awareness.getLocalState()?.['cursor'];
  const doc = fragment.doc;

  if (
    doc === null ||
    typeof cursor !== 'object' ||
    cursor === null ||
    !('head' in cursor)
  ) {
    return true;
  }

  try {
    const head = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(cursor.head),
      doc
    );

    return head === null || isInside(head.type, fragment);
  } catch {
    return true;
  }
};

const guardCursor = (awareness: Awareness, fragment: Y.XmlFragment) =>
  new Proxy(awareness, {
    get: (target, property) => {
      if (property === 'setLocalStateField') {
        return (field: string, value: unknown) => {
          if (
            field === 'cursor' &&
            value === null &&
            !ownsCursor(target, fragment)
          ) {
            return;
          }

          target.setLocalStateField(field, value);
        };
      }

      const value: unknown = Reflect.get(target, property, target);

      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

const caretExtensions = ({
  awareness,
  fragment,
  colorOf,
}: RichtextCollaboration) => {
  const colorFor = (user: CaretUser) => colorOf(String(user.id ?? ''));
  const nameOf = (user: CaretUser) => String(user.name ?? '');

  return CollaborationCaret.configure({
    provider: { awareness: guardCursor(awareness, fragment) },
    user: awareness.getLocalState()?.['user'] ?? {},
    render: (user: CaretUser) => {
      const color = colorFor(user);
      const caret = document.createElement('span');
      const label = document.createElement('div');

      caret.classList.add('collaboration-carets__caret');
      caret.setAttribute('aria-hidden', 'true');
      caret.style.borderColor = color;
      label.classList.add('collaboration-carets__label');
      label.style.backgroundColor = color;
      label.append(document.createTextNode(nameOf(user)));
      caret.append(label);

      return caret;
    },
    selectionRender: (user: CaretUser) =>
      defaultSelectionBuilder({ name: nameOf(user), color: colorFor(user) }),
  });
};

const loadContent = (editor: Editor, content: UseEditorOptions['content']) => {
  editor
    .chain()
    .setMeta('addToHistory', false)
    .setContent(content ?? null, { emitUpdate: false })
    .run();
};

type RichtextEditorProps = {
  collaboration?: RichtextCollaboration;
  defaultValue?: UseEditorOptions['content'];
  value?: UseEditorOptions['content'];
  disabled?: boolean;
  autofocus?: boolean;
  onChange?: (values: { json: RichtextJSONDocument; html: string }) => void;
  'aria-label'?: string;
  'aria-labelledby'?: string;
};

const accessibleNameAttributes = (
  ariaLabel: string | undefined,
  ariaLabelledBy: string | undefined
) => ({
  'aria-multiline': 'true',
  ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
  ...(ariaLabelledBy ? { 'aria-labelledby': ariaLabelledBy } : {}),
});

export const RichtextEditor = forwardRef<HTMLDivElement, RichtextEditorProps>(
  (
    {
      defaultValue,
      value,
      collaboration,
      onChange,
      disabled,
      autofocus,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledBy,
    },
    ref
  ) => {
    const { t } = useTranslation();
    const emitted = useRef<RichtextJSONDocument | null>(null);
    const fragment = collaboration?.fragment;
    const editor = useEditor(
      {
        ...editorConfig,
        ...(collaboration ?
          {
            extensions: [
              ...richtextExtensions(false),
              Collaboration.configure({ fragment: collaboration.fragment }),
              caretExtensions(collaboration),
            ],
          }
        : {}),
        editorProps: {
          ...editorConfig.editorProps,
          attributes: accessibleNameAttributes(ariaLabel, ariaLabelledBy),
        },
        content: null,
        autofocus: autofocus ?? false,
        editable: !disabled,
        onUpdate: arg => {
          if (arg.transaction.getMeta(ySyncPluginKey)?.isChangeOrigin) {
            return;
          }

          const json = arg.editor.getJSON() as RichtextJSONDocument;
          emitted.current = json;

          onChange?.({
            html: arg.editor.getHTML(),
            json,
          });
        },
      },
      [fragment]
    );
    const providerValue = useMemo(() => ({ editor }), [editor]);
    const editorReady = !!editor && !editor.isDestroyed;

    useEffect(() => {
      if (!editorReady) {
        return;
      }

      editor.setEditable(!disabled, false);
    }, [editorReady, disabled, editor]);

    useEffect(() => {
      if (!editorReady) {
        return;
      }

      editor.setOptions({
        editorProps: {
          ...editor.options.editorProps,
          attributes: accessibleNameAttributes(ariaLabel, ariaLabelledBy),
        },
      });
    }, [editorReady, editor, ariaLabel, ariaLabelledBy]);

    useEffect(() => {
      if (editorReady && autofocus) {
        editor.commands.focus();
      }
    }, [autofocus, editorReady, editor]);

    useEffect(() => {
      if (editorReady && defaultValue && !fragment) {
        loadContent(editor, defaultValue);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      if (
        !editorReady ||
        fragment ||
        !value ||
        equals(value, emitted.current)
      ) {
        return;
      }

      if (!equals(value, editor.getJSON())) {
        loadContent(editor, value);
      }
    }, [value, editorReady, editor, fragment]);

    return (
      <EditorContext.Provider value={providerValue}>
        <RichtextEditorWrapper
          variant="outlined"
          square={false}
        >
          {editorReady && (
            <Box
              role="toolbar"
              aria-label={t('richtext.menuBar.label')}
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 0.5,
                p: 1,
                borderBottom: 1,
                borderColor: 'divider',
                position: 'sticky',
                top: 'var(--wep-sticky-top, 0px)',
                zIndex: 2,
                bgcolor: 'background.paper',
                borderTopLeftRadius: 'inherit',
                borderTopRightRadius: 'inherit',
              }}
            >
              <MenuBar />
            </Box>
          )}

          {editorReady && <BubbleMenu />}
          {editorReady && <CaretLinkPopover />}
          {editorReady && <DragHandle />}

          <StyledEditorContent
            editor={editor}
            ref={ref}
          />

          {editorReady && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                height: 46,
                gap: 2,
                p: 1,
                m: 2,
                mt: 0,
                borderRadius: 2,
                border: 1,
                borderColor: 'divider',
                flexWrap: 'wrap',
                bgcolor: 'background.default',
                position: 'sticky',
                bottom: 16,
                '&:empty': {
                  opacity: 0,
                  pointerEvents: 'none',
                },
              }}
            >
              <FooterActions />
            </Box>
          )}
        </RichtextEditorWrapper>
      </EditorContext.Provider>
    );
  }
);
