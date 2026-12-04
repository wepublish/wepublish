import { simpleDiffString } from 'lib0/diff';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import type { LeafHandle, LeafRegistry } from './collab-context';
import { TYPING } from './draft-binding';
import { deltaEnd, transformIndex, type TextDelta } from './text-splice';

export const COMPOSED = Symbol('composed text');

export type TextInputElement = HTMLInputElement | HTMLTextAreaElement;

export type BindTextInputOptions = {
  readonly el: TextInputElement;
  readonly ytext: Y.Text;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly path: string;
  readonly registry: LeafRegistry;
};

type Cursor = { anchor: Y.RelativePosition; head: Y.RelativePosition };

type StackItemEvent = { stackItem: { meta: Map<unknown, unknown> } };

const selectionOf = (el: TextInputElement) => {
  try {
    const { selectionStart, selectionEnd } = el;

    return selectionStart === null || selectionEnd === null ?
        null
      : { start: selectionStart, end: selectionEnd };
  } catch {
    return null;
  }
};

export function resolveCursorIndex(
  json: unknown,
  ytext: Y.Text,
  doc: Y.Doc
): number | null {
  if (typeof json !== 'object' || json === null) {
    return null;
  }

  try {
    const absolute = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(json),
      doc
    );

    return absolute !== null && absolute.type === ytext ? absolute.index : null;
  } catch {
    return null;
  }
}

export function bindTextInput({
  el,
  ytext,
  doc,
  awareness,
  path,
  registry,
}: BindTextInputOptions): () => void {
  const undoManager = new Y.UndoManager(ytext, {
    trackedOrigins: new Set([TYPING, COMPOSED]),
    captureTimeout: 500,
  });
  let composing = false;
  let composition: {
    base: string;
    start: number;
    end: number;
    from: Y.RelativePosition;
    to: Y.RelativePosition;
  } | null = null;
  let missed: TextDelta[] = [];
  let published: Cursor | null = null;
  let before: Cursor | null = null;

  const focused = () => el.ownerDocument.activeElement === el;

  const select = (start: number, end: number, direction?: 'backward') => {
    if (focused() && selectionOf(el) !== null) {
      el.setSelectionRange(start, end, direction);
    }
  };

  const cursorOf = (): Cursor | null => {
    const selection = selectionOf(el);

    if (selection === null) {
      return null;
    }

    const backward = el.selectionDirection === 'backward';

    return {
      anchor: Y.createRelativePositionFromTypeIndex(
        ytext,
        backward ? selection.end : selection.start
      ),
      head: Y.createRelativePositionFromTypeIndex(
        ytext,
        backward ? selection.start : selection.end
      ),
    };
  };

  const publish = () => {
    const cursor = cursorOf();

    if (cursor === null) {
      return;
    }

    const { anchor, head } = cursor;

    if (
      published !== null &&
      Y.compareRelativePositions(published.anchor, anchor) &&
      Y.compareRelativePositions(published.head, head)
    ) {
      return;
    }

    published = { anchor, head };
    awareness.setLocalStateField('cursor', {
      anchor: Y.relativePositionToJSON(anchor),
      head: Y.relativePositionToJSON(head),
    });
  };

  const onObserve = (event: Y.YTextEvent) => {
    const origin = event.transaction.origin;
    const next = ytext.toString();

    if (composing && origin !== TYPING && origin !== COMPOSED) {
      missed.push(event.delta as TextDelta);
    }

    if (
      origin === TYPING ||
      origin === COMPOSED ||
      composing ||
      el.value === next
    ) {
      return;
    }

    const delta = event.delta as TextDelta;
    const selection = selectionOf(el);
    const { scrollLeft, scrollTop } = el;
    const backward = el.selectionDirection === 'backward';

    el.value = next;

    if (selection !== null) {
      if (origin === undoManager) {
        const end = deltaEnd(delta);

        select(end, end);
      } else {
        const collapsed = selection.start === selection.end;
        const start = transformIndex(
          selection.start,
          delta,
          collapsed ? -1 : 1
        );
        const end = transformIndex(selection.end, delta, -1);

        select(start, Math.max(start, end), backward ? 'backward' : undefined);
      }
    }

    if (!focused()) {
      el.scrollLeft = scrollLeft;
      el.scrollTop = scrollTop;
    }
  };

  const onCompositionStart = () => {
    const selection = selectionOf(el);

    composing = true;
    missed = [];
    composition =
      selection === null ? null : (
        {
          base: el.value,
          start: selection.start,
          end: selection.end,
          from: Y.createRelativePositionFromTypeIndex(ytext, selection.start),
          to: Y.createRelativePositionFromTypeIndex(ytext, selection.end, -1),
        }
      );
  };

  const onCompositionEnd = () => {
    const value = el.value;
    const started = composition;

    composing = false;
    composition = null;

    let caret: number | undefined;

    if (
      started !== null &&
      value.startsWith(started.base.slice(0, started.start)) &&
      value.endsWith(started.base.slice(started.end)) &&
      value.length >= started.base.length - (started.end - started.start)
    ) {
      const composed = value.slice(
        started.start,
        value.length - (started.base.length - started.end)
      );
      const from =
        Y.createAbsolutePositionFromRelativePosition(started.from, doc)
          ?.index ?? started.start;
      const to =
        Y.createAbsolutePositionFromRelativePosition(started.to, doc)?.index ??
        started.end;

      doc.transact(() => {
        if (to > from) {
          ytext.delete(from, to - from);
        }

        if (composed !== '') {
          ytext.insert(from, composed);
        }
      }, COMPOSED);
      caret = from + composed.length;
    } else {
      const { index, remove, insert } = simpleDiffString(
        started === null ? ytext.toString() : started.base,
        value
      );
      const from = missed.reduce(
        (position, delta) => transformIndex(position, delta, 1),
        index
      );
      const to = missed.reduce(
        (position, delta) => transformIndex(position, delta, -1),
        index + remove
      );

      doc.transact(() => {
        if (to > from) {
          ytext.delete(from, to - from);
        }

        if (insert !== '') {
          ytext.insert(from, insert);
        }
      }, COMPOSED);
      caret = from + insert.length;
    }

    missed = [];

    el.value = ytext.toString();

    if (caret !== undefined) {
      select(caret, caret);
    }

    publish();
  };

  const onKeyDown = (keyEvent: Event) => {
    const event = keyEvent as KeyboardEvent;

    if (!(event.metaKey || event.ctrlKey) || event.altKey) {
      return;
    }

    const key = event.key.toLowerCase();
    const undo = key === 'z' && !event.shiftKey;
    const redo =
      (key === 'z' && event.shiftKey) ||
      (key === 'y' && event.ctrlKey && !event.shiftKey);

    if (!undo && !redo) {
      return;
    }

    event.preventDefault();
    before = cursorOf();

    if (undo) {
      undoManager.undo();
    } else {
      undoManager.redo();
    }
  };

  const onBeforeInput = (event: Event) => {
    const inputType = (event as InputEvent).inputType;

    before = cursorOf();

    if (inputType === 'historyUndo') {
      event.preventDefault();
      undoManager.undo();
    } else if (inputType === 'historyRedo') {
      event.preventDefault();
      undoManager.redo();
    }
  };

  const onSelectionChange = () => {
    if (focused()) {
      publish();
    }
  };

  const onBlur = () => {
    const cursor: unknown = awareness.getLocalState()?.['cursor'];

    published = null;

    if (
      typeof cursor === 'object' &&
      cursor !== null &&
      'head' in cursor &&
      resolveCursorIndex(cursor.head, ytext, doc) !== null
    ) {
      awareness.setLocalStateField('cursor', null);
    }
  };

  const onStackItemAdded = ({ stackItem }: StackItemEvent) => {
    if (before !== null) {
      stackItem.meta.set('selection', before);
    }
  };

  const onStackItemPopped = ({ stackItem }: StackItemEvent) => {
    const selection = stackItem.meta.get('selection') as Cursor | undefined;
    const anchor =
      selection === undefined ? null : (
        Y.createAbsolutePositionFromRelativePosition(selection.anchor, doc)
      );
    const head =
      selection === undefined ? null : (
        Y.createAbsolutePositionFromRelativePosition(selection.head, doc)
      );

    if (anchor !== null && head !== null) {
      select(
        Math.min(anchor.index, head.index),
        Math.max(anchor.index, head.index),
        head.index < anchor.index ? 'backward' : undefined
      );
    }
  };

  const handle: LeafHandle = {
    caret: () => selectionOf(el)?.end,
    composing: () => composing,
  };

  registry.set(path, handle);
  ytext.observe(onObserve);
  undoManager.on('stack-item-added', onStackItemAdded);
  undoManager.on('stack-item-popped', onStackItemPopped);
  el.addEventListener('compositionstart', onCompositionStart);
  el.addEventListener('compositionend', onCompositionEnd);
  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('beforeinput', onBeforeInput);
  el.addEventListener('focus', publish);
  el.addEventListener('select', publish);
  el.addEventListener('input', publish);
  el.addEventListener('blur', onBlur);
  el.ownerDocument.addEventListener('selectionchange', onSelectionChange);

  if (focused()) {
    publish();
  }

  return () => {
    if (registry.get(path) === handle) {
      registry.delete(path);
    }

    ytext.unobserve(onObserve);
    el.removeEventListener('compositionstart', onCompositionStart);
    el.removeEventListener('compositionend', onCompositionEnd);
    el.removeEventListener('keydown', onKeyDown);
    el.removeEventListener('beforeinput', onBeforeInput);
    el.removeEventListener('focus', publish);
    el.removeEventListener('select', publish);
    el.removeEventListener('input', publish);
    el.removeEventListener('blur', onBlur);
    el.ownerDocument.removeEventListener('selectionchange', onSelectionChange);
    undoManager.destroy();
  };
}
