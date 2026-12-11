import { createUsePuck } from '@puckeditor/core';
import { peerColor, SHARED } from '@wepublish/form/editor';
import type { RichtextCollaboration } from '@wepublish/richtext/editor';
import { useMemo, useSyncExternalStore } from 'react';
import * as Y from 'yjs';

import { richKey, ROOT_ID } from './collab.codec';
import { usePuckCollab } from './collab.helpers';

const usePuck = createUsePuck();

const noSubscription = () => () => undefined;

const none = () => null;

export const usePuckRichCollaboration = (
  path: string
): RichtextCollaboration | undefined => {
  const collab = usePuckCollab();
  const owner = usePuck(puck => puck.selectedItem?.props.id ?? ROOT_ID);
  const key = richKey(owner, path);
  const shared = collab?.doc.getMap<unknown>(SHARED) ?? null;

  const fragment = useSyncExternalStore(
    shared ?
      listener => {
        shared.observe(listener);

        return () => shared.unobserve(listener);
      }
    : noSubscription,
    shared ?
      () => {
        const type = shared.get(key);

        return type instanceof Y.XmlFragment ? type : null;
      }
    : none,
    none
  );

  return useMemo(
    () =>
      collab && fragment ?
        { fragment, awareness: collab.awareness, colorOf: peerColor }
      : undefined,
    [collab, fragment]
  );
};
