import { Data } from '@puckeditor/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { richtextSchema } from '@wepublish/richtext/editor';
import * as Y from 'yjs';

import { sameRichText } from '@wepublish/form/editor';

import { bindPuckDocument, PuckDocumentBinding } from './collab.binding';

const rich = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const title = (id: string, text = id) => ({
  type: 'Title',
  props: { id, title: text },
});

const page = (...content: Data['content']): Data => ({
  root: { props: { title: 'Page' } },
  content,
});

const ids = (data: Data | undefined) =>
  data?.content.map(item => item.props.id);

type Peer = {
  doc: Y.Doc;
  binding: PuckDocumentBinding;
  remote: () => Data | undefined;
  onRemoteSaved: ReturnType<typeof vi.fn>;
};

const peer = (data: Data): Peer => {
  const doc = new Y.Doc();
  let latest: Data | undefined;
  const onRemoteSaved = vi.fn();
  const binding = bindPuckDocument({
    doc,
    data,
    onRemote: next => (latest = next),
    onRemoteSaved,
  });

  return { doc, binding, remote: () => latest, onRemoteSaved };
};

const hub = () => {
  const docs: Y.Doc[] = [];
  let queue: [Y.Doc, Uint8Array][] | null = null;

  const relay = (from: Y.Doc, update: Uint8Array) =>
    docs
      .filter(doc => doc !== from)
      .forEach(doc => Y.applyUpdate(doc, update, 'remote'));

  return {
    connect: (doc: Y.Doc) => {
      docs.forEach(other => {
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(other), 'remote');
        Y.applyUpdate(other, Y.encodeStateAsUpdate(doc), 'remote');
      });
      docs.push(doc);
      doc.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin === 'remote') {
          return;
        }

        if (queue) {
          queue.push([doc, update]);
        } else {
          relay(doc, update);
        }
      });
    },
    pause: () => {
      queue = [];
    },
    resume: () => {
      const pending = queue ?? [];

      queue = null;
      pending.forEach(([doc, update]) => relay(doc, update));
    },
  };
};

const joined = (data: Data) => {
  const room = hub();
  const alice = peer(data);
  const bob = peer(data);

  alice.binding.join();
  room.connect(alice.doc);
  room.connect(bob.doc);
  bob.binding.join();

  return { alice, bob, room };
};

describe('bindPuckDocument', () => {
  it('shows a peer the block another one edited', () => {
    const { alice, bob } = joined(page(title('t1')));

    alice.binding.push(page(title('t1', 'Changed')));

    expect(bob.remote()?.content[0].props.title).toBe('Changed');
  });

  it('keeps both blocks when two peers add one to the same slot', () => {
    const { alice, bob, room } = joined(page(title('t1')));

    room.pause();
    alice.binding.push(page(title('t1'), title('a')));
    bob.binding.push(page(title('b'), title('t1')));
    room.resume();

    expect(ids(alice.remote())?.sort()).toEqual(['a', 'b', 't1']);
    expect(ids(bob.remote())).toEqual(ids(alice.remote()));
  });

  it('moves a block into another slot', () => {
    const container = (...content: Data['content']) => ({
      type: 'Container',
      props: { id: 'c1', content },
    });
    const { alice, bob } = joined(page(container(), title('t1')));

    alice.binding.push(page(container(title('t1'))));

    expect(bob.remote()).toEqual(page(container(title('t1'))));
  });

  it('removes a block a peer deleted', () => {
    const { alice, bob } = joined(page(title('t1'), title('t2')));

    alice.binding.push(page(title('t2')));

    expect(ids(bob.remote())).toEqual(['t2']);
  });

  it('keeps a block a peer added while the other reordered', () => {
    const { alice, bob, room } = joined(page(title('t1'), title('t2')));

    room.pause();
    alice.binding.push(page(title('t1'), title('t2'), title('new')));
    bob.binding.push(page(title('t2'), title('t1')));
    room.resume();

    expect(ids(bob.remote())).toContain('new');
    expect(ids(alice.remote())?.sort()).toEqual(['new', 't1', 't2']);
  });

  it('seeds the room once when two peers join with the same document', () => {
    const data = page(title('t1'), title('t2'));
    const alice = peer(data);
    const bob = peer(data);

    const room = hub();

    alice.binding.join();
    bob.binding.join();
    room.connect(alice.doc);
    room.connect(bob.doc);
    alice.binding.push(page(title('t1'), title('t2'), title('t3')));

    expect(ids(bob.remote())).toEqual(['t1', 't2', 't3']);
  });

  it('takes over the room content when it joins a room in use', () => {
    const alice = peer(page(title('t1')));

    alice.binding.join();
    alice.binding.push(page(title('t1', 'Unsaved')));

    const bob = peer(page(title('t1')));
    const room = hub();

    room.connect(alice.doc);
    room.connect(bob.doc);
    bob.binding.join();

    expect(bob.remote()?.content[0].props.title).toBe('Unsaved');
  });

  it('replaces the room content when it rejoins after a restore', () => {
    const { bob, room } = joined(page(title('t1', 'Edited')));
    const restored = peer(page(title('t1', 'Restored')));

    room.connect(restored.doc);
    restored.binding.join({ reset: true });

    expect(bob.remote()?.content[0].props.title).toBe('Restored');
    expect(bob.onRemoteSaved).toHaveBeenCalled();
  });

  it('shares rich text character by character', () => {
    const data = page({
      type: 'RichText',
      props: { id: 'r1', text: rich('Hello') },
    });
    const { alice, bob } = joined(data);
    const fragment = bob.doc.getMap<Y.XmlFragment>('shared').get('r1:text');

    expect(fragment).toBeInstanceOf(Y.XmlFragment);

    alice.doc.transact(() => {
      const edited = alice.doc
        .getMap<Y.XmlFragment>('shared')
        .get('r1:text') as Y.XmlFragment;

      edited.delete(0, edited.length);
      prosemirrorJSONToYXmlFragment(richtextSchema(), rich('World'), edited);
    }, 'editor');

    expect(
      sameRichText(bob.remote()?.content[0].props.text, rich('World'))
    ).toBe(true);
  });

  it('writes rich text changed outside the editor into the shared text', () => {
    const { alice, bob } = joined(
      page({ type: 'RichText', props: { id: 'r1', text: rich('Hello') } })
    );

    alice.binding.push(
      page({ type: 'RichText', props: { id: 'r1', text: rich('Undone') } })
    );

    expect(
      sameRichText(bob.remote()?.content[0].props.text, rich('Undone'))
    ).toBe(true);
  });

  it('tells the other peers when one saved, and who still has edits', () => {
    const { alice, bob } = joined(page(title('t1')));

    alice.binding.push(page(title('t1', 'Changed')));

    expect(alice.binding.hasLocalEdits()).toBe(true);
    expect(bob.binding.hasLocalEdits()).toBe(false);

    alice.binding.saved();

    expect(alice.binding.hasLocalEdits()).toBe(false);
    expect(bob.onRemoteSaved).toHaveBeenCalledTimes(1);
    expect(alice.onRemoteSaved).not.toHaveBeenCalled();
  });

  it('stops listening once destroyed', () => {
    const { alice, bob } = joined(page(title('t1')));

    const before = bob.remote();

    bob.binding.destroy();
    alice.binding.push(page(title('t1', 'Changed')));

    expect(bob.remote()).toBe(before);
  });
});
