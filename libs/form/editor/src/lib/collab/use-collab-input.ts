import { useContext } from 'react';
import type { RefCallBack } from 'react-hook-form';
import * as Y from 'yjs';

import { CollabContext, useSharedLeaf } from './collab-context';
import { createCaretOverlay } from './caret-overlay';
import { bindTextInput, type TextInputElement } from './text-input-binding';

export function useCollabInput(path: string, ref: RefCallBack) {
  const collab = useContext(CollabContext);
  const shared = useSharedLeaf(path);
  const ytext = shared instanceof Y.Text ? shared : null;
  const doc = collab === null ? null : collab.doc;
  const awareness = collab === null ? null : collab.awareness;
  const registry = collab === null ? null : collab.registry;

  return (el: TextInputElement | null) => {
    ref(el);

    if (
      el === null ||
      ytext === null ||
      doc === null ||
      awareness === null ||
      registry === null
    ) {
      return;
    }

    const options = { el, ytext, doc, awareness, path, registry };
    const unbind = bindTextInput(options);
    const removeOverlay = createCaretOverlay(options);

    return () => {
      removeOverlay();
      unbind();
    };
  };
}
