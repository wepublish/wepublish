import type { Awareness } from 'y-protocols/awareness';
import type * as Y from 'yjs';

import { measureSelection, paddingBox, type Box } from './caret-geometry';
import { peerColor } from './peer-color';
import {
  resolveCursorIndex,
  type TextInputElement,
} from './text-input-binding';

export type CaretOverlayOptions = {
  readonly el: TextInputElement;
  readonly ytext: Y.Text;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly path: string;
};

const LABEL_HEIGHT = 14;

const isUser = (value: unknown): value is { id: string; name: string } =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  'name' in value &&
  typeof value.id === 'string' &&
  typeof value.name === 'string';

export function createCaretOverlay({
  el,
  ytext,
  doc,
  awareness,
  path,
}: CaretOverlayOptions): () => void {
  const owner = el.ownerDocument;
  const layer = owner.createElement('div');

  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'absolute',
    pointerEvents: 'none',
    userSelect: 'none',
    zIndex: '1',
  });

  const peerCaret = (
    box: Box,
    name: string,
    color: string,
    anchor: number,
    head: number
  ) => {
    const { caret, rects } = measureSelection(el, anchor, head);
    const fragment = owner.createDocumentFragment();

    for (const rect of rects) {
      const left = Math.max(0, rect.left);
      const top = Math.max(0, rect.top);
      const width = Math.min(box.width, rect.left + rect.width) - left;
      const height = Math.min(box.height, rect.top + rect.height) - top;

      if (width <= 0 || height <= 0) {
        continue;
      }

      const highlight = owner.createElement('div');

      Object.assign(highlight.style, {
        position: 'absolute',
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: `${color}40`,
      });
      fragment.append(highlight);
    }

    if (
      caret.left < 0 ||
      caret.left > box.width ||
      (el instanceof HTMLTextAreaElement &&
        (caret.top + caret.height < 0 || caret.top > box.height))
    ) {
      return fragment;
    }

    const bar = owner.createElement('div');
    const label = owner.createElement('span');
    const below = caret.top < LABEL_HEIGHT;

    Object.assign(bar.style, {
      position: 'absolute',
      left: `${caret.left - 1}px`,
      top: `${caret.top}px`,
      width: '2px',
      height: `${caret.height}px`,
      backgroundColor: color,
    });
    Object.assign(label.style, {
      position: 'absolute',
      left: '-1px',
      [below ? 'top' : 'bottom']: '100%',
      padding: '0 3px',
      fontSize: '11px',
      lineHeight: `${LABEL_HEIGHT}px`,
      fontWeight: '600',
      whiteSpace: 'nowrap',
      color: '#fff',
      backgroundColor: color,
      borderRadius: below ? '0 3px 3px 3px' : '3px 3px 3px 0',
    });
    label.append(owner.createTextNode(name));
    bar.append(label);
    fragment.append(bar);

    return fragment;
  };

  const render = () => {
    const box = paddingBox(el);

    Object.assign(layer.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });

    const carets: DocumentFragment[] = [];

    awareness.getStates().forEach((state, clientId) => {
      const user: unknown = state['user'];
      const cursor: unknown = state['cursor'];

      if (
        clientId === awareness.clientID ||
        state['focus'] !== path ||
        !isUser(user) ||
        typeof cursor !== 'object' ||
        cursor === null ||
        !('anchor' in cursor) ||
        !('head' in cursor)
      ) {
        return;
      }

      const anchor = resolveCursorIndex(cursor.anchor, ytext, doc);
      const head = resolveCursorIndex(cursor.head, ytext, doc);

      if (anchor !== null && head !== null) {
        carets.push(
          peerCaret(box, user.name, peerColor(user.id), anchor, head)
        );
      }
    });

    layer.replaceChildren(...carets);
  };

  const resize =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(render);
  let active = true;

  el.parentElement?.append(layer);
  render();
  ytext.observe(render);
  awareness.on('change', render);
  el.addEventListener('scroll', render);
  resize?.observe(el);
  void owner.fonts?.ready.then(() => {
    if (active) {
      render();
    }
  });

  return () => {
    active = false;
    ytext.unobserve(render);
    awareness.off('change', render);
    el.removeEventListener('scroll', render);
    resize?.disconnect();
    layer.remove();
  };
}
