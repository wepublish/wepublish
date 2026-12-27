import { act, renderHook } from '@testing-library/react';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { richtextSchema } from '@wepublish/richtext/editor';
import { useForm, type FieldValues } from 'react-hook-form';
import * as Y from 'yjs';
import { z } from 'zod/v4';

import { CHANGED_BY, CONTRIBUTORS } from './attribution';
import type { LeafRegistry } from './collab-context';
import { bindDraft } from './draft-binding';
import { decodeDraft } from './draft-codec';
import { readRich } from './rich-value';

vi.mock('./rich-value', async importOriginal => {
  const actual = await importOriginal<typeof import('./rich-value')>();

  return { ...actual, readRich: vi.fn(actual.readRich) };
});

const leaves = ['title', 'seo.description', 'tags'];

const loaded = () => ({
  title: 'Title',
  seo: { description: 'Desc' },
  tags: ['a'],
});

function link(a: Y.Doc, b: Y.Doc) {
  const relay = (to: Y.Doc) => (update: Uint8Array, origin: unknown) => {
    if (origin !== 'relay') {
      Y.applyUpdate(to, update, 'relay');
    }
  };

  Y.applyUpdate(b, Y.encodeStateAsUpdate(a), 'relay');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b), 'relay');
  a.on('update', relay(b));
  b.on('update', relay(a));
}

function setup(load: () => Promise<FieldValues> = async () => loaded()) {
  const doc = new Y.Doc();
  const { result } = renderHook(() =>
    useForm<FieldValues>({ defaultValues: loaded() })
  );
  const form = result.current;
  const binding = bindDraft({ form, doc, leaves, loadDefaults: load });
  const draft = doc.getMap<string>('draft');

  return { doc, form, binding, draft };
}

const edit = (
  form: ReturnType<typeof setup>['form'],
  path: string,
  value: unknown
) => act(() => form.setValue(path, value, { shouldDirty: true }));

describe('bindDraft', () => {
  it('writes a local edit to the draft and deletes it again on revert', () => {
    const { form, draft } = setup();

    edit(form, 'seo.description', 'New');

    expect(decodeDraft(draft.get('seo.description') ?? '')).toBe('New');
    expect([...draft.keys()]).toEqual(['seo.description']);

    edit(form, 'seo.description', 'Desc');

    expect(draft.size).toBe(0);
  });

  it('writes arrays as one value', () => {
    const { form, draft } = setup();

    edit(form, 'tags', ['a', 'b']);

    expect(decodeDraft(draft.get('tags') ?? '')).toEqual(['a', 'b']);
  });

  it('applies a remote edit dirty, untouched and without an error', () => {
    const a = setup();
    const b = setup();

    link(a.doc, b.doc);
    edit(a.form, 'title', '');

    expect(b.form.getValues('title')).toBe('');
    expect(b.form.getFieldState('title')).toMatchObject({
      isDirty: true,
      isTouched: false,
      invalid: false,
    });
  });

  it('pulls an existing draft in when it binds', () => {
    const a = setup();
    const doc = new Y.Doc();

    link(a.doc, doc);
    edit(a.form, 'title', 'Shared');

    const { result } = renderHook(() =>
      useForm<FieldValues>({ defaultValues: loaded() })
    );

    act(() => {
      bindDraft({
        form: result.current,
        doc,
        leaves,
        loadDefaults: async () => loaded(),
      });
    });

    expect(result.current.getValues('title')).toBe('Shared');
    expect(doc.getMap('draft').get('title')).toBeDefined();
  });

  it('refetches the baseline after a peer save, without reverting or re-pushing', async () => {
    let stored = loaded();
    const a = setup(async () => stored);
    const b = setup(async () => stored);

    link(a.doc, b.doc);
    edit(a.form, 'title', 'Saved');
    edit(b.form, 'seo.description', 'Peer');

    const pushes: unknown[] = [];

    b.doc.on('update', (_: Uint8Array, origin: unknown) => {
      if (origin !== 'relay') {
        pushes.push(origin);
      }
    });

    stored = { ...loaded(), title: 'Saved', seo: { description: 'Peer' } };
    act(() => {
      a.form.resetDefaultValues(a.form.getValues());
      a.binding.saved(a.form.getValues());
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(b.form.getValues()).toMatchObject({
      title: 'Saved',
      seo: { description: 'Peer' },
    });
    expect(b.form.getFieldState('title').isDirty).toBe(false);
    expect(a.draft.size).toBe(0);
    expect(b.draft.size).toBe(0);
    expect(pushes).toEqual([]);
  });

  it('keeps a peer edit that is newer than the saved value', () => {
    const a = setup();
    const b = setup();

    link(a.doc, b.doc);
    edit(a.form, 'title', 'Mine');

    const submitted = a.form.getValues();

    edit(b.form, 'title', 'Newer');
    act(() => a.binding.saved(submitted));

    expect(decodeDraft(a.draft.get('title') ?? '')).toBe('Newer');
  });

  it('forgets who changed what once saved, for every peer', () => {
    const a = setup();
    const b = setup();

    link(a.doc, b.doc);
    act(() => {
      a.doc.getMap(CHANGED_BY).set('title', 'u2');
      a.doc.getMap(CONTRIBUTORS).set('u2', 'Grace Hopper');
    });

    act(() => a.binding.saved(a.form.getValues()));

    expect(b.doc.getMap(CHANGED_BY).size).toBe(0);
    expect(b.doc.getMap(CONTRIBUTORS).size).toBe(0);
  });

  it('keeps what is typed while a peer save is being refetched', async () => {
    let finish: (values: FieldValues) => void = () => undefined;
    const a = setup();
    const b = setup(() => new Promise(resolve => (finish = resolve)));

    link(a.doc, b.doc);
    act(() => a.binding.saved(a.form.getValues()));
    edit(b.form, 'title', 'Typed');
    edit(b.form, 'seo.description', 'Nested');

    await act(async () => finish(loaded()));

    expect(b.form.getValues()).toMatchObject({
      title: 'Typed',
      seo: { description: 'Nested' },
    });
    expect(decodeDraft(a.draft.get('title') ?? '')).toBe('Typed');
    expect(decodeDraft(a.draft.get('seo.description') ?? '')).toBe('Nested');
  });

  it('refetches once more, not once per save, when peers save during a refetch', async () => {
    const pending: ((values: FieldValues) => void)[] = [];
    const load = vi.fn(
      () => new Promise<FieldValues>(resolve => pending.push(resolve))
    );
    const a = setup();
    const b = setup(load);

    link(a.doc, b.doc);
    act(() => a.binding.saved(a.form.getValues()));
    act(() => a.binding.saved(a.form.getValues()));
    act(() => a.binding.saved(a.form.getValues()));

    expect(load).toHaveBeenCalledTimes(1);

    await act(async () => pending[0]?.({ ...loaded(), title: 'Old' }));

    expect(load).toHaveBeenCalledTimes(2);

    await act(async () => pending[1]?.({ ...loaded(), title: 'New' }));

    expect(load).toHaveBeenCalledTimes(2);
    expect(b.form.getValues('title')).toBe('New');
    expect(b.form.getFieldState('title').isDirty).toBe(false);
  });

  it('still applies remote drafts when the refetch fails', async () => {
    const a = setup();

    act(() => a.binding.saved(a.form.getValues()));
    edit(a.form, 'title', 'Shared');

    const b = setup(() => Promise.reject(new Error('offline')));

    await act(async () => link(a.doc, b.doc));

    expect(b.form.getValues('title')).toBe('Shared');

    edit(b.form, 'tags', ['a', 'b']);

    expect(decodeDraft(a.draft.get('title') ?? '')).toBe('Shared');
  });

  it('stops listening once destroyed', () => {
    const { form, draft, binding } = setup();

    binding.destroy();
    edit(form, 'title', 'After');

    expect(draft.size).toBe(0);
  });

  describe('shared text leaves', () => {
    const textSchema = z.object({
      name: z.string(),
      note: z.string().nullable(),
      tags: z.array(z.string()),
    });
    const textLoaded = () => ({ name: 'Konzert', note: null, tags: ['a'] });
    const shared = new Map([
      ['name', 'text'],
      ['note', 'text'],
    ] as const);

    function setupText({
      load = async () => textLoaded(),
      registry = new Map(),
      values = textLoaded(),
      doc = new Y.Doc(),
    }: {
      load?: () => Promise<FieldValues>;
      registry?: LeafRegistry;
      values?: FieldValues;
      doc?: Y.Doc;
    } = {}) {
      const { result } = renderHook(() =>
        useForm<FieldValues>({ defaultValues: values })
      );
      const form = result.current;
      const binding = bindDraft({
        form,
        doc,
        schema: textSchema,
        leaves: ['tags'],
        shared,
        registry,
        loadDefaults: load,
      });
      const text = (path: string) =>
        doc.getMap<Y.Text>('shared').get(path) ?? new Y.Text();

      return { doc, form, binding, text, draft: doc.getMap<string>('draft') };
    }

    const typeInto = (
      form: ReturnType<typeof setupText>['form'],
      path: string,
      value: string
    ) =>
      act(() => {
        void form
          .register(path)
          .onChange({ target: { name: path, value }, type: 'change' });
      });

    it('keeps text leaves out of the draft and in shared text', () => {
      const { form, draft, text } = setupText();

      edit(form, 'name', 'Konzert!');

      expect(draft.size).toBe(0);
      expect(text('name').toString()).toBe('Konzert!');
    });

    it('applies a remote character insert dirty and untouched', () => {
      const a = setupText();
      const b = setupText();

      link(a.doc, b.doc);
      act(() => a.text('name').insert(0, '?'));

      expect(b.form.getValues('name')).toBe('?Konzert');
      expect(b.form.getFieldState('name')).toMatchObject({
        isDirty: true,
        isTouched: false,
      });
    });

    it('keeps concurrent inserts at different positions', () => {
      const a = setupText();
      const b = setupText();

      edit(a.form, 'name', '?Konzert');
      edit(b.form, 'name', 'Konzert!');
      act(() => link(a.doc, b.doc));

      expect(a.form.getValues('name')).toBe('?Konzert!');
      expect(b.form.getValues('name')).toBe('?Konzert!');
    });

    it('maps emptied text back to null when the field started as null', () => {
      const a = setupText();
      const b = setupText();

      link(a.doc, b.doc);
      act(() => a.text('note').insert(0, 'x'));

      expect(b.form.getValues('note')).toBe('x');

      act(() => a.text('note').delete(0, 1));

      expect(b.form.getValues('note')).toBeNull();
      expect(b.form.getFieldState('note').isDirty).toBe(false);
    });

    it('discards with a minimal splice that keeps a concurrent remote insert', () => {
      const a = setupText();
      const b = setupText();

      link(a.doc, b.doc);
      edit(a.form, 'name', 'Konzert!!');

      const offline = new Y.Doc();

      Y.applyUpdate(offline, Y.encodeStateAsUpdate(b.doc));
      offline.getMap<Y.Text>('shared').get('name')?.insert(0, '?');
      act(() => a.form.reset());
      act(() => Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(offline)));

      expect(a.text('name').toString()).toBe('?Konzert');
      expect(b.form.getValues('name')).toBe('?Konzert');
    });

    it('does not write shared text while refetching after a peer save', async () => {
      let stored = textLoaded();
      const a = setupText({ load: async () => stored });
      const b = setupText({ load: async () => stored });

      link(a.doc, b.doc);
      edit(a.form, 'name', 'Saved');

      const writes: unknown[] = [];

      b.doc.on('update', (_: Uint8Array, origin: unknown) => {
        if (origin !== 'relay') {
          writes.push(origin);
        }
      });

      stored = { ...textLoaded(), name: 'Saved' };
      act(() => {
        a.form.resetDefaultValues(a.form.getValues());
        a.binding.saved(a.form.getValues());
      });

      await act(async () => {
        await Promise.resolve();
      });

      expect(writes).toEqual([]);
      expect(b.form.getValues('name')).toBe('Saved');
      expect(b.form.getFieldState('name').isDirty).toBe(false);
    });

    it('splices where the caret is when typing repeated characters', () => {
      let caret: number | undefined;
      const registry: LeafRegistry = new Map([
        ['name', { caret: () => caret }],
      ]);
      const { form, text, doc } = setupText({
        registry,
        values: { ...textLoaded(), name: 'aa' },
      });
      const deltas: unknown[] = [];

      text('name').observe(event => deltas.push(event.delta));
      caret = 1;
      typeInto(form, 'name', 'aaa');

      expect(text('name').toString()).toBe('aaa');
      expect(deltas).toEqual([[{ insert: 'a' }]]);

      const origins: unknown[] = [];

      doc.on('update', (_: Uint8Array, origin: unknown) =>
        origins.push(origin)
      );
      caret = undefined;
      edit(form, 'name', 'aaaa');

      expect(deltas.at(-1)).toEqual([{ retain: 3 }, { insert: 'a' }]);
      expect(origins).toHaveLength(1);
    });

    it('marks typing with its own origin, apart from other local writes', () => {
      const { form, doc } = setupText();
      const origins: unknown[] = [];

      doc.on('update', (_: Uint8Array, origin: unknown) =>
        origins.push(origin)
      );
      typeInto(form, 'name', 'Konzert!');
      edit(form, 'name', 'Konzert!!');

      expect(origins).toHaveLength(2);
      expect(origins[0]).not.toBe(origins[1]);
    });

    it('skips a composing leaf in both directions', () => {
      let composing = true;
      const registry: LeafRegistry = new Map([
        ['name', { composing: () => composing }],
      ]);
      const a = setupText({ registry });
      const b = setupText();

      link(a.doc, b.doc);
      edit(a.form, 'name', 'Konzertä');

      expect(b.form.getValues('name')).toBe('Konzert');

      act(() => b.text('name').insert(0, '?'));

      expect(a.form.getValues('name')).toBe('Konzertä');

      composing = false;
    });

    it('re-applies a dirty local value when a peer replaces the shared text', () => {
      const a = setupText();

      edit(a.form, 'name', 'Konzert!');

      const peer = new Y.Doc();

      peer.clientID = 0xffffffff;
      peer.getMap('shared').set('name', new Y.Text('Andere'));
      act(() => Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(peer)));

      expect(a.text('name').toString()).toBe('Konzert!');
      expect(a.form.getValues('name')).toBe('Konzert!');
    });

    it('lets a replaced shared text win when nothing was edited', () => {
      const a = setupText();
      const peer = new Y.Doc();

      peer.clientID = 0xffffffff;
      peer.getMap('shared').set('name', new Y.Text('Andere'));
      act(() => Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(peer)));

      expect(a.form.getValues('name')).toBe('Andere');
    });

    it('takes a newer baseline over room text nobody edited since it was seeded', () => {
      const a = setupText({ values: { ...textLoaded(), name: 'Alt' } });
      const doc = new Y.Doc();

      link(a.doc, doc);

      const c = setupText({ doc, values: { ...textLoaded(), name: 'Neu' } });

      expect(c.form.getValues('name')).toBe('Neu');
      expect(c.form.getFieldState('name').isDirty).toBe(false);
      expect(c.text('name').toString()).toBe('Neu');
      expect(a.text('name').toString()).toBe('Neu');
    });

    it('keeps room text a peer edited over a newer baseline', () => {
      const a = setupText({ values: { ...textLoaded(), name: 'Alt' } });

      edit(a.form, 'name', 'Alt!');

      const doc = new Y.Doc();

      link(a.doc, doc);

      const c = setupText({ doc, values: { ...textLoaded(), name: 'Neu' } });

      expect(c.form.getValues('name')).toBe('Alt!');
      expect(c.form.getFieldState('name').isDirty).toBe(true);
    });

    it('takes the value the server stored over the submitted text after a peer save', async () => {
      let stored = textLoaded();
      const a = setupText({ load: async () => stored });
      const b = setupText({ load: async () => stored });

      link(a.doc, b.doc);
      edit(a.form, 'name', 'Gespeichert ');

      stored = { ...textLoaded(), name: 'Gespeichert' };
      act(() => {
        a.form.resetDefaultValues(a.form.getValues());
        a.binding.saved(a.form.getValues());
      });

      await act(async () => {
        await Promise.resolve();
      });

      expect(b.form.getValues('name')).toBe('Gespeichert');
      expect(b.form.getFieldState('name').isDirty).toBe(false);
      expect(b.text('name').toString()).toBe('Gespeichert');
      expect(a.form.getValues('name')).toBe('Gespeichert');
      expect(a.form.getFieldState('name').isDirty).toBe(false);
    });

    it('leaves the saver clean when the server stored something else and nobody else is in the room', async () => {
      let stored = textLoaded();
      const a = setupText({ load: async () => stored });

      edit(a.form, 'name', 'Gespeichert ');

      stored = { ...textLoaded(), name: 'Gespeichert' };
      act(() => {
        a.form.resetDefaultValues(a.form.getValues());
        a.binding.saved(a.form.getValues());
      });

      await act(async () => {
        await Promise.resolve();
      });

      const doc = new Y.Doc();

      link(a.doc, doc);

      const c = setupText({ doc, values: stored, load: async () => stored });

      expect(c.form.getValues('name')).toBe('Gespeichert');
      expect(a.form.getFieldState('name').isDirty).toBe(false);
    });

    it('pushes an edit made before binding instead of reverting it', () => {
      const doc = new Y.Doc();
      const { result } = renderHook(() =>
        useForm<FieldValues>({ defaultValues: textLoaded() })
      );

      act(() =>
        result.current.setValue('name', 'Konzert?', { shouldDirty: true })
      );
      act(() => {
        bindDraft({
          form: result.current,
          doc,
          schema: textSchema,
          leaves: ['tags'],
          shared,
          loadDefaults: async () => textLoaded(),
        });
      });

      expect(result.current.getValues('name')).toBe('Konzert?');
      expect(doc.getMap<Y.Text>('shared').get('name')?.toString()).toBe(
        'Konzert?'
      );
    });
  });

  describe('shared rich text leaves', () => {
    const richSchema = z.object({
      body: z.unknown(),
      tags: z.array(z.string()),
    });
    const paragraph = (text: string) => ({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: null },
          content: [{ type: 'text', text }],
        },
      ],
    });
    const richLoaded = () => ({ body: paragraph('Alt'), tags: ['a'] });
    const shared = new Map([['body', 'richText']] as const);

    function setupRich({
      doc = new Y.Doc(),
      values = richLoaded(),
    }: { doc?: Y.Doc; values?: FieldValues } = {}) {
      const { result } = renderHook(() =>
        useForm<FieldValues>({ defaultValues: values })
      );
      const form = result.current;

      form.register('body');
      const binding = bindDraft({
        form,
        doc,
        schema: richSchema,
        leaves: ['tags'],
        shared,
        loadDefaults: async () => values,
      });

      const fragment = () =>
        doc.getMap<Y.XmlFragment>('shared').get('body') ?? new Y.XmlFragment();

      return {
        doc,
        form,
        binding,
        fragment,
        draft: doc.getMap<string>('draft'),
      };
    }

    it('takes a newer baseline over a room document nobody edited since it was seeded', () => {
      const a = setupRich();
      const doc = new Y.Doc();

      link(a.doc, doc);

      const c = setupRich({
        doc,
        values: { ...richLoaded(), body: paragraph('Neu') },
      });

      expect(c.form.getValues('body')).toEqual(paragraph('Neu'));
      expect(c.form.getFieldState('body').isDirty).toBe(false);
      expect(readRich(a.fragment(), null)).toEqual(paragraph('Neu'));
    });

    it('keeps a room document a peer edited over a newer baseline', () => {
      const a = setupRich();

      edit(a.form, 'body', paragraph('Alt!'));

      const doc = new Y.Doc();

      link(a.doc, doc);

      const c = setupRich({
        doc,
        values: { ...richLoaded(), body: paragraph('Neu') },
      });

      expect(c.form.getValues('body')).toEqual(paragraph('Alt!'));
      expect(c.form.getFieldState('body').isDirty).toBe(true);
    });

    it('stores the document only once in the room, also after a save', () => {
      const a = setupRich();
      const bases = a.doc.getMap<string>('base');

      expect(bases.get('body')).not.toContain('Alt');

      edit(a.form, 'body', paragraph('Gespeichert'));
      act(() => {
        a.form.resetDefaultValues(a.form.getValues());
        a.binding.saved(a.form.getValues());
      });

      expect(bases.get('body')).not.toContain('Gespeichert');
    });

    it('applies a remote fragment edit to the form as the edited document', () => {
      const a = setupRich();
      const b = setupRich();

      link(a.doc, b.doc);
      act(() => {
        a.doc.transact(() => {
          a.fragment().delete(0, a.fragment().length);
          prosemirrorJSONToYXmlFragment(
            richtextSchema(),
            paragraph('Neu'),
            a.fragment()
          );
        });
      });

      expect(b.form.getValues('body')).toEqual(paragraph('Neu'));
      expect(b.form.getFieldState('body').isDirty).toBe(true);
      expect(b.draft.size).toBe(0);
    });

    it('writes a local value into the fragment and empties it when discarded to null', () => {
      const a = setupRich();
      const b = setupRich();

      link(a.doc, b.doc);
      edit(a.form, 'body', paragraph('Neu'));

      expect(b.fragment().toString()).toContain('Neu');
      expect(b.form.getValues('body')).toEqual(paragraph('Neu'));

      act(() => a.form.reset({ body: null, tags: ['a'] }));

      expect(b.fragment().toString()).toBe('<paragraph></paragraph>');
      expect(b.form.getValues('body')).toBeNull();
    });

    it('leaves the fragment untouched when the local value is malformed', () => {
      const a = setupRich();
      const before = a.fragment().toString();

      edit(a.form, 'body', { type: 'doc', content: [{ type: 'nope' }] });

      expect(a.fragment().toString()).toBe(before);
    });

    it('falls back to last-writer-wins for a rich baseline the schema cannot read', () => {
      const broken = { type: 'doc', content: [{ type: 'nope' }] };
      const setupBroken = () => {
        const doc = new Y.Doc();
        const { result } = renderHook(() =>
          useForm<FieldValues>({ defaultValues: { body: broken, tags: ['a'] } })
        );

        bindDraft({
          form: result.current,
          doc,
          schema: richSchema,
          leaves: ['tags'],
          shared,
          loadDefaults: async () => ({ body: broken, tags: ['a'] }),
        });

        return { doc, form: result.current };
      };
      const a = setupBroken();
      const b = setupBroken();

      link(a.doc, b.doc);
      edit(a.form, 'body', paragraph('Neu'));

      expect(b.form.getValues('body')).toEqual(paragraph('Neu'));
      expect(a.doc.getMap('draft').has('body')).toBe(true);
    });

    it('does not read a rich document that did not change', () => {
      const mixedSchema = z.object({
        name: z.string(),
        body: z.unknown(),
        tags: z.array(z.string()),
      });
      const mixed = new Map([
        ['name', 'text'],
        ['body', 'richText'],
      ] as const);
      const setupMixed = () => {
        const doc = new Y.Doc();
        const { result } = renderHook(() =>
          useForm<FieldValues>({
            defaultValues: { ...richLoaded(), name: 'Konzert' },
          })
        );

        bindDraft({
          form: result.current,
          doc,
          schema: mixedSchema,
          leaves: ['tags'],
          shared: mixed,
          loadDefaults: async () => ({ ...richLoaded(), name: 'Konzert' }),
        });

        return { doc, form: result.current };
      };
      const a = setupMixed();
      const b = setupMixed();

      link(a.doc, b.doc);
      vi.mocked(readRich).mockClear();
      edit(a.form, 'name', 'Konzert!');

      expect(b.form.getValues('name')).toBe('Konzert!');
      expect(readRich).not.toHaveBeenCalled();
    });

    it('skips typing in a mounted editor, which writes the fragment itself', () => {
      const doc = new Y.Doc();
      const { result } = renderHook(() =>
        useForm<FieldValues>({ defaultValues: richLoaded() })
      );

      bindDraft({
        form: result.current,
        doc,
        schema: richSchema,
        leaves: ['tags'],
        shared,
        registry: new Map([['body', { editor: true }]]),
        loadDefaults: async () => richLoaded(),
      });

      const before = doc
        .getMap<Y.XmlFragment>('shared')
        .get('body')
        ?.toString();

      act(() => {
        void result.current.register('body').onChange({
          target: { name: 'body', value: paragraph('Neu') },
          type: 'change',
        });
      });

      expect(doc.getMap<Y.XmlFragment>('shared').get('body')?.toString()).toBe(
        before
      );
    });
  });
});
