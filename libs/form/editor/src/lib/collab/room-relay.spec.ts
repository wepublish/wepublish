import { CollabFromServer, CollabToServer } from '@wepublish/permissions';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { Awareness } from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';

import { roomCipher } from './room-cipher';
import {
  AWARENESS_INTERVAL,
  createRoomRelay,
  SYNC_TIMEOUT,
} from './room-relay';

const KEY = Buffer.alloc(32, 7).toString('base64url');
const OTHER_KEY = Buffer.alloc(32, 8).toString('base64url');

type Identity = { id: string; name: string; image?: string };

const frame = (write: (encoder: encoding.Encoder) => void) => {
  const encoder = encoding.createEncoder();
  write(encoder);
  return encoding.toUint8Array(encoder);
};

const writeIdentity = (
  encoder: encoding.Encoder,
  id: number,
  identity: Identity
) => {
  encoding.writeVarUint(encoder, id);
  encoding.writeVarString(encoder, JSON.stringify(identity));
};

function createServer() {
  let next = 1;
  const members = new Map<
    number,
    { identity: Identity; deliver: (data: Uint8Array) => void }
  >();
  const sent: Uint8Array[] = [];
  const message = (from: number, payload: Uint8Array) =>
    frame(encoder => {
      encoding.writeVarUint(encoder, CollabFromServer.Message);
      encoding.writeVarUint(encoder, from);
      encoding.writeVarUint8Array(encoder, payload);
    });

  return {
    sent,
    join(identity: Identity, deliver: (data: Uint8Array) => void) {
      const id = next++;
      deliver(
        frame(encoder => {
          encoding.writeVarUint(encoder, CollabFromServer.Welcome);
          encoding.writeVarUint(encoder, members.size);
          members.forEach((member, peer) =>
            writeIdentity(encoder, peer, member.identity)
          );
        })
      );
      members.forEach(member =>
        member.deliver(
          frame(encoder => {
            encoding.writeVarUint(encoder, CollabFromServer.Joined);
            writeIdentity(encoder, id, identity);
          })
        )
      );
      members.set(id, { identity, deliver });

      return {
        id,
        send(data: Uint8Array) {
          sent.push(data);
          const decoder = decoding.createDecoder(data);
          const type = decoding.readVarUint(decoder);

          if (type === CollabToServer.Broadcast) {
            const payload = decoding.readVarUint8Array(decoder);
            members.forEach(
              (member, peer) =>
                peer !== id && member.deliver(message(id, payload))
            );
          } else {
            const target = decoding.readVarUint(decoder);
            const payload = decoding.readVarUint8Array(decoder);
            members.get(target)?.deliver(message(id, payload));
          }
        },
        leave() {
          members.delete(id);
          members.forEach(member =>
            member.deliver(
              frame(encoder => {
                encoding.writeVarUint(encoder, CollabFromServer.Left);
                encoding.writeVarUint(encoder, id);
              })
            )
          );
        },
        forge(target: number, from: number, payload: Uint8Array) {
          members.get(target)?.deliver(message(from, payload));
        },
      };
    },
  };
}

type Server = ReturnType<typeof createServer>;

async function editor(
  server: Server,
  identity: Identity,
  { doc = new Y.Doc(), key = KEY, deaf = false } = {}
) {
  const awareness = new Awareness(doc);
  const onSynced = vi.fn();
  const cipher = await roomCipher(key, identity.id);
  const sent: Uint8Array[] = [];
  const outbox: { send?: (data: Uint8Array) => void } = {};
  const relay = createRoomRelay({
    doc,
    awareness,
    cipher,
    send: data => {
      sent.push(data);
      outbox.send?.(data);
    },
    onSynced,
  });
  const member = server.join(identity, data => !deaf && relay.receive(data));
  outbox.send = member.send;

  return { doc, awareness, onSynced, relay, member, identity, sent };
}

const ADA = { id: 'user-a', name: 'Ada' };
const BEA = { id: 'user-b', name: 'Bea', image: 'https://example.com/b.png' };
const CY = { id: 'user-c', name: 'Cy' };

const title = (doc: Y.Doc) => doc.getMap('draft').get('title');

const remoteStates = (awareness: Awareness) =>
  [...awareness.getStates()]
    .filter(([clientID]) => clientID !== awareness.clientID)
    .map(([, state]) => state);

const turns = async (count = 20) => {
  for (let i = 0; i < count; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

const awarenessPayload = (
  entries: { clientID: number; clock: number; state: unknown }[]
) =>
  frame(encoder => {
    encoding.writeVarUint(encoder, 1);
    encoding.writeVarUint8Array(
      encoder,
      frame(update => {
        encoding.writeVarUint(update, entries.length);
        for (const { clientID, clock, state } of entries) {
          encoding.writeVarUint(update, clientID);
          encoding.writeVarUint(update, clock);
          encoding.writeVarString(update, JSON.stringify(state));
        }
      })
    );
  });

describe('createRoomRelay', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is synced at once in an empty room', async () => {
    const a = await editor(createServer(), ADA);

    await vi.waitFor(() => expect(a.onSynced).toHaveBeenCalledTimes(1));
  });

  it('syncs the editors of a room through the server, and one that joins later', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    await vi.waitFor(() => expect(b.onSynced).toHaveBeenCalled());

    a.doc.getMap('draft').set('title', '"hello"');
    await vi.waitFor(() => expect(title(b.doc)).toBe('"hello"'));

    const c = await editor(server, CY);
    await vi.waitFor(() => expect(title(c.doc)).toBe('"hello"'));
    expect(c.onSynced).toHaveBeenCalled();
  });

  it('brings what a newcomer wrote before joining to those already in the room', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const early = new Y.Doc();
    early.getMap('draft').set('title', '"early"');

    await editor(server, BEA, { doc: early });

    await vi.waitFor(() => expect(title(a.doc)).toBe('"early"'));
  });

  it('gives the server nothing but ciphertext', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    await editor(server, BEA);
    a.doc.getMap('draft').set('title', '"top secret"');
    a.awareness.setLocalStateField('focus', 'confidential-field');
    await turns();

    const seen = server.sent.map(data => new TextDecoder().decode(data));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.join()).not.toContain('top secret');
    expect(seen.join()).not.toContain('confidential');
  });

  it('ignores what it cannot open: another key, or a frame relabelled with someone else', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    const outsider = await editor(server, CY, { key: OTHER_KEY });
    await turns();

    outsider.doc.getMap('draft').set('title', '"injected"');
    const forged = new Y.Doc();
    forged.getMap('draft').set('title', '"relabelled"');
    a.member.forge(
      a.member.id,
      outsider.member.id,
      await (
        await roomCipher(KEY, BEA.id)
      ).seal(
        frame(encoder => {
          encoding.writeVarUint(encoder, 0);
          syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(forged));
        })
      )
    );
    a.member.forge(a.member.id, b.member.id, new Uint8Array(40));
    await turns();

    expect(title(a.doc)).toBeUndefined();
    expect(title(b.doc)).toBeUndefined();
  });

  it('is synced once a peer answered, or after a while when none does', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const server = createServer();
    await editor(server, ADA, { deaf: true });
    const b = await editor(server, BEA);
    await turns();

    expect(b.onSynced).not.toHaveBeenCalled();

    vi.advanceTimersByTime(SYNC_TIMEOUT);
    expect(b.onSynced).toHaveBeenCalledTimes(1);
  });

  it('shows each peer as the server names it, whatever its presence claims', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);

    b.awareness.setLocalState({
      user: { id: 'evil', name: 'Mallory' },
      focus: 'title',
      color: 'red',
    });

    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: BEA, focus: 'title' }])
    );
  });

  it('ignores a peer the server names oddly, and keeps only a short name and a web image', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    await editor(server, {
      id: 'user-x',
      name: { first: 'Mallory' },
    } as unknown as Identity);
    await editor(server, {
      id: 'user-y',
      name: 'Y'.repeat(500),
      image: 'javascript:alert(1)',
    });
    await editor(server, { ...CY, image: 'https://example.com/c.png' });

    await vi.waitFor(() => expect(remoteStates(a.awareness)).toHaveLength(2));
    expect(remoteStates(a.awareness)).toEqual(
      expect.arrayContaining([
        { user: { id: 'user-y', name: 'Y'.repeat(200) }, focus: null },
        { user: { ...CY, image: 'https://example.com/c.png' }, focus: null },
      ])
    );
  });

  it('shows everyone in the room, also those who have not focused a field yet', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);

    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: BEA, focus: null }])
    );
    expect(remoteStates(b.awareness)).toEqual([{ user: ADA, focus: null }]);
  });

  it('tells a newcomer where everyone already is', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    a.awareness.setLocalStateField('focus', 'title');
    await turns();

    const b = await editor(server, BEA);

    await vi.waitFor(() =>
      expect(remoteStates(b.awareness)).toEqual([{ user: ADA, focus: 'title' }])
    );
  });

  it('drops a focus that is not a short string', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);

    b.awareness.setLocalState({ focus: 'x'.repeat(201) });
    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: BEA, focus: null }])
    );

    b.awareness.setLocalState({ focus: 'title' });
    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: BEA, focus: 'title' }])
    );

    b.awareness.setLocalState({ focus: { nested: true } });
    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: BEA, focus: null }])
    );
  });

  it('keeps well-formed cursors, also those Yjs anchors inside a nested text', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    const doc = new Y.Doc();
    const text = new Y.Text();
    doc.getMap('shared').set('title', text);
    text.insert(0, 'hello');
    const relative = (index: number, assoc: number) =>
      JSON.parse(
        JSON.stringify(
          Y.createRelativePositionFromTypeIndex(text, index, assoc)
        )
      );
    const cursor = { anchor: relative(2, 0), head: relative(3, -1) };
    expect(cursor.anchor.type).not.toBeNull();
    expect(cursor.anchor.item).not.toBeNull();

    b.awareness.setLocalState({ focus: 'title', cursor });

    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([
        { user: BEA, focus: 'title', cursor },
      ])
    );
  });

  it('strips unknown cursor keys and drops malformed or null cursors', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    await turns();

    b.awareness.setLocalState({
      focus: 'title',
      cursor: {
        anchor: {
          item: { client: 1, clock: 2, extra: 1 },
          assoc: 0,
          evil: 'x',
        },
        head: { item: { client: 1, clock: 3 } },
        color: 'red',
      },
    });
    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([
        {
          user: BEA,
          focus: 'title',
          cursor: {
            anchor: { item: { client: 1, clock: 2 }, assoc: 0 },
            head: { item: { client: 1, clock: 3 } },
          },
        },
      ])
    );

    for (const cursor of [
      { anchor: { item: { client: 1, clock: '2' } }, head: {} },
      { anchor: { tname: 'x1' }, head: { tname: 'x2' } },
      null,
      'cursor',
    ]) {
      b.awareness.setLocalState({ focus: 'other' });
      await vi.waitFor(() =>
        expect(remoteStates(a.awareness)).toEqual([
          { user: BEA, focus: 'other' },
        ])
      );

      b.awareness.setLocalState({ focus: 'title', cursor });
      await vi.waitFor(() =>
        expect(remoteStates(a.awareness)).toEqual([
          { user: BEA, focus: 'title' },
        ])
      );
    }
  });

  it('keeps a peer to four client ids of its own, and away from those of others', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    const c = await editor(server, CY);
    c.awareness.setLocalStateField('focus', 'body');
    await vi.waitFor(() =>
      expect(a.awareness.getStates().get(c.doc.clientID)).toEqual({
        user: CY,
        focus: 'body',
      })
    );
    const bCipher = await roomCipher(KEY, BEA.id);
    const sealedFromB = async (
      entries: { clientID: number; clock: number; state: unknown }[]
    ) =>
      a.member.forge(
        a.member.id,
        b.member.id,
        await bCipher.seal(awarenessPayload(entries))
      );

    await sealedFromB([
      { clientID: c.doc.clientID, clock: 99, state: null },
      { clientID: a.doc.clientID, clock: 99, state: { focus: 'hijack' } },
    ]);
    await sealedFromB(
      [201, 202, 203, 204, 205].map(clientID => ({
        clientID,
        clock: 1,
        state: { focus: null },
      }))
    );
    await sealedFromB([
      { clientID: 106, clock: 1, state: { focus: 'x', pad: 'x'.repeat(4096) } },
    ]);
    for (const clientID of [101, 102, 103, 104]) {
      await sealedFromB([{ clientID, clock: 1, state: { focus: null } }]);
    }

    const states = a.awareness.getStates();
    await vi.waitFor(() =>
      expect(
        [...states.values()].filter(state => state['user']?.id === BEA.id)
      ).toHaveLength(4)
    );
    await turns();
    expect([101, 102, 103, 104].map(id => states.has(id))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(states.has(106) || states.has(201)).toBe(false);
    expect(a.awareness.getLocalState()?.['focus']).not.toBe('hijack');
    expect(a.awareness.getStates().get(c.doc.clientID)).toEqual({
      user: CY,
      focus: 'body',
    });
  });

  it('forgets the presence of a peer that left, and everyone’s once the socket closes', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    const c = await editor(server, CY);
    b.awareness.setLocalStateField('focus', 'title');
    c.awareness.setLocalStateField('focus', 'body');
    await vi.waitFor(() => expect(remoteStates(a.awareness)).toHaveLength(2));

    b.member.leave();
    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: CY, focus: 'body' }])
    );

    a.relay.disconnected();
    await turns();
    expect(remoteStates(a.awareness)).toEqual([]);
  });

  it('shows a peer that comes back on the same clock again', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    const cipher = await roomCipher(KEY, BEA.id);
    const presence = await cipher.seal(
      awarenessPayload([{ clientID: 7, clock: 1, state: { focus: 'title' } }])
    );
    a.member.forge(a.member.id, b.member.id, presence);
    await vi.waitFor(() => expect(a.awareness.getStates().has(7)).toBe(true));
    b.member.leave();
    await vi.waitFor(() => expect(remoteStates(a.awareness)).toEqual([]));

    const again = server.join(BEA, () => undefined);
    await turns();
    a.member.forge(a.member.id, again.id, presence);

    await vi.waitFor(() =>
      expect(remoteStates(a.awareness)).toEqual([{ user: BEA, focus: 'title' }])
    );
  });

  it('sends its own presence at most every 50 ms, and the last one in the end', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    const b = await editor(server, BEA);
    await vi.waitFor(() => expect(remoteStates(b.awareness)).toHaveLength(1));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const before = server.sent.length;
    const sentSince = async (count: number) => {
      for (let i = 0; i < 500 && server.sent.length - before < count; i++) {
        await new Promise(resolve => setImmediate(resolve));
      }
      await turns();
      return server.sent.length - before;
    };

    for (let i = 0; i < 10; i++) {
      a.awareness.setLocalStateField('focus', `field-${i}`);
    }
    expect(await sentSince(1)).toBe(1);

    vi.advanceTimersByTime(AWARENESS_INTERVAL);
    expect(await sentSince(2)).toBe(2);

    vi.advanceTimersByTime(AWARENESS_INTERVAL * 4);
    expect(await sentSince(3)).toBe(2);
    await vi.waitFor(() =>
      expect(remoteStates(b.awareness)).toEqual([
        { user: ADA, focus: 'field-9' },
      ])
    );
  });

  it('stops sending once destroyed', async () => {
    const server = createServer();
    const a = await editor(server, ADA);
    await editor(server, BEA);
    await turns();
    a.relay.destroy();
    const before = a.sent.length;

    a.doc.getMap('draft').set('title', '"late"');
    a.awareness.setLocalStateField('focus', 'title');
    await turns();

    expect(a.sent).toHaveLength(before);
  });
});
