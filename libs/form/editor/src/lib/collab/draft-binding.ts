import {
  clearedValueOver,
  isSameValue,
  schemaAt,
  type AnyFormSchema,
} from '@wepublish/form/core';
import {
  prosemirrorToYXmlFragment,
  updateYFragment,
  ySyncPluginKey,
} from '@tiptap/y-tiptap';
import { richtextSchema } from '@wepublish/richtext/editor';
import { simpleDiffString, simpleDiffStringWithCursor } from 'lib0/diff';
import { get, type FieldValues, type UseFormReturn } from 'react-hook-form';
import * as Y from 'yjs';
import { forgetChanges } from './attribution';
import type { LeafRegistry, SharedType } from './collab-context';
import { decodeDraft, encodeDraft } from './draft-codec';
import { normalizeRich, readRich, sameRichText } from './rich-value';
import { BASE, SHARED, richBase, seedRich, seedText, textBase } from './seed';
import type { SharedKind } from './shared-leaves';

export const LOCAL = Symbol('local draft change');

export const TYPING = Symbol('local typing');

type SavedMark = { rev: string; by: number };

type ChangeEvent = { name?: string; type?: string };

export type DraftBinding = {
  saved: (submitted: FieldValues) => void;
  destroy: () => void;
};

export type BindDraftOptions = {
  form: UseFormReturn<FieldValues>;
  doc: Y.Doc;
  leaves: readonly string[];
  schema?: AnyFormSchema;
  shared?: ReadonlyMap<string, SharedKind>;
  registry?: LeafRegistry;
  loadDefaults: () => Promise<FieldValues>;
};

const textOrEmpty = (value: unknown) =>
  typeof value === 'string' ? value : '';

const touches = (path: string, name: string | undefined) =>
  name === undefined ||
  path === name ||
  path.startsWith(`${name}.`) ||
  name.startsWith(`${path}.`);

export function bindDraft({
  form,
  doc,
  leaves: givenLeaves,
  schema,
  shared = new Map(),
  registry = new Map(),
  loadDefaults,
}: BindDraftOptions): DraftBinding {
  const draft = doc.getMap<string>('draft');
  const meta = doc.getMap<SavedMark>('meta');
  const sharedTypes = doc.getMap<SharedType>(SHARED);
  const bases = doc.getMap<string>(BASE);
  let leaves = givenLeaves;
  const textPaths = [...shared]
    .filter(([, kind]) => kind === 'text')
    .map(([path]) => path);
  let richPaths = [...shared]
    .filter(([, kind]) => kind === 'richText')
    .map(([path]) => path);
  const known = new Map<string, SharedType | undefined>();
  let baseline: FieldValues = form.formState.defaultValues ?? {};
  let lastRev = meta.get('saved')?.rev;
  let applyingRemote = false;
  let refreshing = false;
  let refreshAgain = false;
  let destroyed = false;

  const draftValue = (path: string) => {
    const encoded = draft.get(path);

    return encoded === undefined ? undefined : decodeDraft(encoded);
  };

  const textOf = (path: string) => {
    const type = sharedTypes.get(path);

    return type instanceof Y.Text ? type : undefined;
  };

  const fragmentOf = (path: string) => {
    const type = sharedTypes.get(path);

    return type instanceof Y.XmlFragment ? type : undefined;
  };

  const composing = (path: string) =>
    registry.get(path)?.composing?.() === true;

  const cleared = (path: string) => {
    const field = schema === undefined ? undefined : schemaAt(schema, path);

    return field === undefined ? '' : (
        clearedValueOver(field, get(baseline, path))
      );
  };

  const pushText = (path: string, value: unknown, origin: symbol) => {
    const text = textOf(path);

    if (text === undefined || composing(path)) {
      return;
    }

    const next = typeof value === 'string' ? value : '';
    const prev = text.toString();

    if (next === prev) {
      return;
    }

    const caret = registry.get(path)?.caret?.();
    const { index, remove, insert } =
      caret === undefined ?
        simpleDiffString(prev, next)
      : simpleDiffStringWithCursor(
          prev,
          next,
          caret - Math.max(0, next.length - prev.length)
        );

    doc.transact(() => {
      if (remove > 0) {
        text.delete(index, remove);
      }

      if (insert !== '') {
        text.insert(index, insert);
      }
    }, origin);
  };

  const pushRich = (path: string, value: unknown, type?: string) => {
    const fragment = fragmentOf(path);

    if (
      fragment === undefined ||
      (type === 'change' && registry.get(path)?.editor) ||
      sameRichText(readRich(fragment, value), value)
    ) {
      return;
    }

    let node: ReturnType<ReturnType<typeof richtextSchema>['nodeFromJSON']>;

    try {
      node = richtextSchema().nodeFromJSON(normalizeRich(value));
    } catch {
      return;
    }

    doc.transact(() => {
      updateYFragment(doc, fragment, node, {
        mapping: new Map(),
        isOMark: new Map(),
      });
    }, LOCAL);
  };

  const pushLocal = (event: ChangeEvent = {}) => {
    if (applyingRemote || destroyed) {
      return;
    }

    const values = form.getValues();
    const origin = event.type === 'change' ? TYPING : LOCAL;

    for (const path of textPaths) {
      pushText(path, get(values, path), origin);
    }

    for (const path of richPaths) {
      if (touches(path, event.name)) {
        pushRich(path, get(values, path), event.type);
      }
    }

    if (refreshing) {
      return;
    }

    doc.transact(() => {
      for (const path of leaves) {
        const value: unknown = get(values, path);

        if (isSameValue(value, get(baseline, path))) {
          if (draft.has(path)) {
            draft.delete(path);
          }
        } else if (!draft.has(path) || !isSameValue(value, draftValue(path))) {
          draft.set(path, encodeDraft(value));
        }
      }
    }, LOCAL);
  };

  const applyRemote = (path: string, target: unknown) => {
    const state = form.getFieldState(path);

    form.setValue(path, target, {
      shouldDirty: true,
      shouldTouch: false,
      shouldValidate: state.isTouched || state.invalid,
    });
  };

  const reconcile = (
    localSince: ReadonlySet<string> = new Set(),
    withDraft = true,
    only?: ReadonlySet<string>
  ) => {
    applyingRemote = true;

    try {
      for (const path of textPaths) {
        const text = textOf(path);

        if (
          text === undefined ||
          localSince.has(path) ||
          composing(path) ||
          (only !== undefined && !only.has(path))
        ) {
          continue;
        }

        const current: unknown = form.getValues(path);
        const value = text.toString();

        if (value !== (typeof current === 'string' ? current : '')) {
          applyRemote(path, value === '' ? cleared(path) : value);
        }
      }

      for (const path of richPaths) {
        const fragment = fragmentOf(path);

        if (
          fragment === undefined ||
          localSince.has(path) ||
          (only !== undefined && !only.has(path))
        ) {
          continue;
        }

        const current: unknown = form.getValues(path);

        if (!sameRichText(readRich(fragment, current), current)) {
          applyRemote(path, readRich(fragment, get(baseline, path)));
        }
      }

      if (!withDraft) {
        return;
      }

      for (const path of leaves) {
        if (localSince.has(path)) {
          continue;
        }

        const target = draft.has(path) ? draftValue(path) : get(baseline, path);

        if (!isSameValue(target, form.getValues(path))) {
          applyRemote(path, target);
        }
      }
    } finally {
      applyingRemote = false;
    }
  };

  const reapplyReplaced = () => {
    const replaced: string[] = [];

    for (const path of [...textPaths, ...richPaths]) {
      const current = sharedTypes.get(path);

      if (current === known.get(path)) {
        continue;
      }

      known.set(path, current);
      replaced.push(path);

      const local: unknown = form.getValues(path);

      if (richPaths.includes(path)) {
        if (!sameRichText(local, get(baseline, path))) {
          pushRich(path, local);
        }
      } else if (!isSameValue(local, get(baseline, path))) {
        pushText(path, local, LOCAL);
      }
    }

    return replaced;
  };

  const rebase = (path: string) => {
    const recorded = bases.get(path);

    if (recorded === undefined) {
      return;
    }

    const fresh: unknown = get(baseline, path);
    const text = textOf(path);
    const fragment = fragmentOf(path);

    if (text !== undefined) {
      if (
        textBase(text.toString()) !== recorded ||
        textBase(fresh) === recorded
      ) {
        return;
      }

      doc.transact(() => {
        known.set(path, sharedTypes.set(path, new Y.Text(textOrEmpty(fresh))));
        bases.set(path, textBase(fresh));
      }, LOCAL);
    } else if (fragment !== undefined) {
      if (
        richBase(readRich(fragment, null)) !== recorded ||
        richBase(fresh) === recorded
      ) {
        return;
      }

      let node: ReturnType<ReturnType<typeof richtextSchema>['nodeFromJSON']>;

      try {
        node = richtextSchema().nodeFromJSON(normalizeRich(fresh));
      } catch {
        return;
      }

      doc.transact(() => {
        const next = sharedTypes.set(path, new Y.XmlFragment());

        prosemirrorToYXmlFragment(node, next);
        known.set(path, next);
        bases.set(path, richBase(fresh));
      }, LOCAL);
    }
  };

  const refresh = async () => {
    if (refreshing) {
      refreshAgain = true;

      return;
    }

    refreshing = true;

    const values = form.getValues();
    const before = new Map(leaves.map(path => [path, get(values, path)]));
    let fresh: FieldValues | undefined;

    do {
      refreshAgain = false;

      try {
        fresh = await loadDefaults();
      } catch {
        fresh = undefined;
      }
    } while (refreshAgain && !destroyed);

    refreshing = false;

    if (destroyed) {
      return;
    }

    if (fresh !== undefined) {
      baseline = fresh;
      form.resetDefaultValues(fresh);
      [...textPaths, ...richPaths].forEach(rebase);
    }

    const after = form.getValues();

    reconcile(
      new Set(
        leaves.filter(path => !isSameValue(get(after, path), before.get(path)))
      )
    );
    pushLocal();
  };

  const onTransaction = (transaction: Y.Transaction) => {
    if (
      transaction.origin === LOCAL ||
      transaction.origin === TYPING ||
      transaction.origin === ySyncPluginKey ||
      destroyed
    ) {
      return;
    }

    const replaced = reapplyReplaced();
    const touched = new Set<unknown>(transaction.changedParentTypes.keys());
    const changed = new Set(
      [...textPaths, ...richPaths].filter(path =>
        touched.has(sharedTypes.get(path))
      )
    );

    replaced.forEach(path => changed.add(path));

    const saved = meta.get('saved');

    if (
      transaction.changed.has(
        meta as unknown as Y.AbstractType<Y.YEvent<Y.Map<unknown>>>
      ) &&
      saved !== undefined &&
      saved.rev !== lastRev
    ) {
      lastRev = saved.rev;

      if (saved.by !== doc.clientID) {
        reconcile(new Set(), false);
        void refresh();

        return;
      }
    }

    reconcile(new Set(), !refreshing, changed);
  };

  for (const path of textPaths) {
    seedText(doc, path, get(baseline, path));
    known.set(path, sharedTypes.get(path));
  }

  for (const path of richPaths) {
    seedRich(doc, path, get(baseline, path));
    known.set(path, sharedTypes.get(path));
  }

  const unseeded = richPaths.filter(path => fragmentOf(path) === undefined);

  richPaths = richPaths.filter(path => !unseeded.includes(path));
  leaves = [...leaves, ...unseeded];
  [...textPaths, ...richPaths].forEach(rebase);

  const unsubscribe = form.subscribe({
    formState: { values: true },
    callback: pushLocal,
  });

  doc.on('afterTransaction', onTransaction);

  const initial = form.getValues();

  reconcile(
    new Set(
      [...leaves, ...textPaths, ...richPaths].filter(
        path => !isSameValue(get(initial, path), get(baseline, path))
      )
    )
  );
  pushLocal();

  return {
    saved: submitted => {
      const rev = crypto.randomUUID();

      baseline = submitted;
      lastRev = rev;
      doc.transact(() => {
        for (const path of [...textPaths, ...richPaths]) {
          const encoded =
            textPaths.includes(path) ?
              textBase(get(submitted, path))
            : richBase(get(submitted, path));

          if (bases.get(path) !== encoded) {
            bases.set(path, encoded);
          }
        }

        for (const path of leaves) {
          if (
            draft.has(path) &&
            isSameValue(draftValue(path), get(submitted, path))
          ) {
            draft.delete(path);
          }
        }

        forgetChanges(doc);
        meta.set('saved', { rev, by: doc.clientID });
      }, LOCAL);
      void refresh();
    },
    destroy: () => {
      destroyed = true;
      unsubscribe();
      doc.off('afterTransaction', onTransaction);
    },
  };
}
