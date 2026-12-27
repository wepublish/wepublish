import { formLeafPaths, type AnyFormSchema } from '@wepublish/form/core';
import type { CollabResource } from '@wepublish/permissions';
import {
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
} from 'react';
import {
  useFormState,
  type FieldValues,
  type UseFormReturn,
} from 'react-hook-form';
import * as Y from 'yjs';

import type { FormController } from '../view/use-form-controller';
import {
  CollabTransportContext,
  type CollabConnection,
  type CollabState,
  type SharedType,
} from './collab-context';
import { coEditorsOf, createChangeStore, trackChanges } from './attribution';
import { bindDraft, type DraftBinding } from './draft-binding';
import { createPresenceStore } from './presence-store';
import { SHARED } from './seed';
import { sharedLeaves } from './shared-leaves';

export type CollabRoom = {
  readonly resource: CollabResource;
  readonly id?: string;
};

type Session = CollabState & { readonly synced: boolean };

function createSessionStore() {
  const listeners = new Set<() => void>();
  let session: Session | null = null;
  let binding: DraftBinding | null = null;

  const set = (next: Session | null) => {
    session = next;
    listeners.forEach(listener => listener());
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    get: () => session,
    set,
    markUnavailable: (doc: Y.Doc) => {
      if (session !== null && session.doc === doc) {
        set({ ...session, unavailable: true });
      }
    },
    markSynced: (doc: Y.Doc) => {
      if (session !== null && session.doc === doc && !session.synced) {
        set({ ...session, synced: true });
      }
    },
    bind: (next: DraftBinding | null) => {
      binding = next;
    },
    saved: (submitted: FieldValues) => binding?.saved(submitted),
  };
}

const roomName = (room: CollabRoom) =>
  room.id === undefined ? room.resource : `${room.resource}:${room.id}`;

export function useCollaboration<S extends AnyFormSchema>(
  controller: FormController<S>,
  formId: string
) {
  const transport = useContext(CollabTransportContext);
  const [store] = useState(createSessionStore);
  const session = useSyncExternalStore(store.subscribe, store.get, store.get);
  const { handle } = controller;
  const { isLoading } = useFormState({ control: handle.form.control });
  const room =
    isLoading || controller.readOnly || controller.collab === false ?
      null
    : roomName(controller.collab);
  const doc = session === null ? null : session.doc;
  const ready =
    doc !== null &&
    session?.synced === true &&
    !isLoading &&
    !handle.reloading &&
    handle.loadError === undefined;
  const loadDefaults = useEffectEvent(() => handle.loadDefaults());
  const kindsOf = useEffectEvent(() => sharedLeaves(handle.schema));

  useEffect(() => {
    if (room === null || transport === null) {
      return;
    }

    const doc = new Y.Doc();
    const connection: CollabConnection | null = transport(room, doc, () =>
      store.markUnavailable(doc)
    );

    if (connection === null) {
      doc.destroy();

      return;
    }

    const presence = createPresenceStore(connection.awareness);
    const changes = createChangeStore(doc);

    store.set({
      doc,
      shared: doc.getMap<SharedType>(SHARED),
      registry: new Map(),
      awareness: connection.awareness,
      presence,
      changes,
      self: connection.self,
      unavailable: false,
      kinds: kindsOf(),
      synced: false,
    });
    void connection.synced.then(() => store.markSynced(doc));

    return () => {
      store.set(null);
      presence.destroy();
      changes.destroy();
      connection.destroy();
      doc.destroy();
    };
  }, [room, transport, store]);

  const registry = session === null ? null : session.registry;
  const kinds = session === null ? null : session.kinds;
  const self = session === null ? null : session.self;

  useEffect(() => {
    if (
      !ready ||
      doc === null ||
      registry === null ||
      kinds === null ||
      self === null
    ) {
      return;
    }

    const user = self();
    const untrack = user === undefined ? undefined : trackChanges(doc, user);

    const binding = bindDraft({
      form: handle.form as unknown as UseFormReturn<FieldValues>,
      doc,
      schema: handle.schema,
      leaves: formLeafPaths(handle.schema).filter(path => !kinds.has(path)),
      shared: kinds,
      registry,
      loadDefaults: () => loadDefaults(),
    });

    store.bind(binding);

    return () => {
      store.bind(null);
      binding.destroy();
      untrack?.();
    };
  }, [ready, doc, registry, kinds, self, handle.form, handle.schema, store]);

  const focused = useRef<string | null>(null);
  const pendingBlur = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  useEffect(() => () => clearTimeout(pendingBlur.current), []);

  const publishFocus = (path: string | null) => {
    focused.current = path;
    session?.awareness.setLocalStateField('focus', path);
  };

  const focusPath = (event: FocusEvent<HTMLElement>) => {
    const target = event.target;

    if (!event.currentTarget.contains(target)) {
      return focused.current;
    }

    const prefix = `${formId}-`;
    const owner = target.closest(`[id^="${CSS.escape(prefix)}"]`);

    return owner === null ? null : owner.id.slice(prefix.length);
  };

  return {
    collab: session,
    onSaved: (submitted: FieldValues) => store.saved(submitted),
    coEditors: () =>
      session === null ? [] : coEditorsOf(session.doc, session.self()?.id),
    onFocus: (event: FocusEvent<HTMLElement>) => {
      clearTimeout(pendingBlur.current);
      publishFocus(focusPath(event));
    },
    onBlur: () => {
      clearTimeout(pendingBlur.current);
      pendingBlur.current = setTimeout(() => {
        if (document.hasFocus()) {
          publishFocus(null);
        }
      });
    },
  };
}
