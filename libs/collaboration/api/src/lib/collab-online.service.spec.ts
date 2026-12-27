import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import {
  COLLAB_ONLINE_MESSAGE,
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import { CloseCode } from './close-codes';
import {
  CollabOnline,
  CollabOnlineLimits,
  CollabOnlineTimings,
  type OnlineNews,
} from './collab-online.service';
import type { CollabConnection } from './collab-rooms.service';
import type { Mock } from 'vitest';

class FakeSocket {
  closed?: number;
  bufferedAmount = 0;
  frames: Uint8Array[] = [];

  get received(): OnlineNews[] {
    return this.frames.map(data => {
      const decoder = decoding.createDecoder(data);

      expect(decoding.readVarUint(decoder)).toBe(COLLAB_ONLINE_MESSAGE);
      return JSON.parse(decoding.readVarString(decoder));
    });
  }

  send(data: Uint8Array) {
    this.frames.push(data);
  }

  close(code: number) {
    this.closed ??= code;
  }
}

const connection = (
  user: string,
  tenant = 'test'
): CollabConnection & {
  socket: FakeSocket;
  renew: Mock<(ticket: string) => void>;
} => ({
  socket: new FakeSocket(),
  tenant,
  room: COLLAB_ONLINE_ROOM,
  identity: { id: user, name: `${user} Tester` },
  renew: vi.fn(),
});

const presence = (area: string, active: boolean) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_ONLINE_MESSAGE);
  encoding.writeVarString(encoder, area);
  encoding.writeVarUint(encoder, active ? 1 : 0);
  return encoding.toUint8Array(encoder);
};

const ticketFrame = (ticket: string) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_TICKET_MESSAGE);
  encoding.writeVarString(encoder, ticket);
  return encoding.toUint8Array(encoder);
};

describe('CollabOnline', () => {
  let online: CollabOnline;

  beforeEach(() => {
    vi.useFakeTimers();
    online = new CollabOnline();
  });

  afterEach(() => {
    online.onApplicationShutdown();
    vi.useRealTimers();
  });

  const batch = () => vi.advanceTimersByTime(CollabOnlineTimings.batch);

  it('greets a new connection with everyone online and with its own user', () => {
    const ada = connection('ada');
    online.join(ada);
    online.receive(ada, presence('navbar.articles', true));
    batch();

    const bob = connection('bob');
    online.join(bob);

    expect(bob.socket.received[0]).toEqual({
      self: 'bob',
      people: [
        {
          id: 'ada',
          name: 'ada Tester',
          area: 'navbar.articles',
          active: true,
        },
        { id: 'bob', name: 'bob Tester', area: '', active: false },
      ],
      gone: [],
    });
  });

  it('sends changes in one batch, not one frame per change', () => {
    const ada = connection('ada');
    online.join(ada);
    batch();
    ada.socket.frames.length = 0;

    const bob = connection('bob');
    const cleo = connection('cleo');
    online.join(bob);
    online.join(cleo);
    online.receive(bob, presence('navbar.users', true));
    online.receive(cleo, presence('navbar.articles', true));
    online.receive(cleo, presence('navbar.pages', true));

    expect(ada.socket.received).toEqual([]);

    batch();

    expect(ada.socket.received).toEqual([
      {
        people: [
          { id: 'bob', name: 'bob Tester', area: 'navbar.users', active: true },
          {
            id: 'cleo',
            name: 'cleo Tester',
            area: 'navbar.pages',
            active: true,
          },
        ],
        gone: [],
      },
    ]);
  });

  it('sends nothing when nothing changed', () => {
    const ada = connection('ada');
    online.join(ada);
    online.receive(ada, presence('navbar.articles', true));
    batch();
    ada.socket.frames.length = 0;

    online.receive(ada, presence('navbar.articles', true));
    batch();

    expect(ada.socket.received).toEqual([]);
  });

  it('shows a person once, active if any tab is, in the area last reported', () => {
    const watcher = connection('watcher');
    const first = connection('ada');
    const second = connection('ada');
    online.join(watcher);
    online.join(first);
    online.join(second);
    online.receive(first, presence('navbar.articles', true));
    online.receive(second, presence('navbar.users', false));
    batch();

    expect(
      watcher.socket.received.at(-1)?.people.filter(({ id }) => id === 'ada')
    ).toEqual([
      { id: 'ada', name: 'ada Tester', area: 'navbar.users', active: true },
    ]);
  });

  it('keeps a person away for five minutes after the last tab left, then reports them gone', () => {
    const watcher = connection('watcher');
    const ada = connection('ada');
    online.join(watcher);
    online.join(ada);
    online.receive(ada, presence('navbar.articles', true));
    batch();

    online.leave(ada);
    batch();

    expect(watcher.socket.received.at(-1)?.people).toEqual([
      {
        id: 'ada',
        name: 'ada Tester',
        area: 'navbar.articles',
        active: false,
      },
    ]);

    vi.advanceTimersByTime(CollabOnlineTimings.awayFor);
    batch();

    expect(watcher.socket.received.at(-1)).toEqual({
      people: [],
      gone: ['ada'],
    });
  });

  it('does not report a person gone who came back in time', () => {
    const watcher = connection('watcher');
    const ada = connection('ada');
    online.join(watcher);
    online.join(ada);
    batch();

    online.leave(ada);
    vi.advanceTimersByTime(CollabOnlineTimings.awayFor - 1000);
    online.join(connection('ada'));
    vi.advanceTimersByTime(CollabOnlineTimings.awayFor);

    expect(watcher.socket.received.flatMap(({ gone }) => gone)).not.toContain(
      'ada'
    );
  });

  it('keeps tenants apart', () => {
    const here = connection('ada', 'test');
    const there = connection('bob', 'other');
    online.join(here);
    online.join(there);
    online.receive(there, presence('navbar.users', true));
    batch();

    expect(
      new Set(
        here.socket.received.flatMap(({ people }) => people.map(({ id }) => id))
      )
    ).toEqual(new Set(['ada']));
  });

  it('refuses a tenant that is full with 1013 and a user with too many tabs with 4429', () => {
    for (let i = 0; i < CollabOnlineLimits.connectionsPerTenant; i++) {
      expect(online.join(connection(`user-${i}`))).toBeUndefined();
    }

    expect(online.join(connection('late'))).toBe(CloseCode.TryAgainLater);
    expect(online.join(connection('late', 'other'))).toBeUndefined();

    for (let i = 0; i < CollabOnlineLimits.connectionsPerUser; i++) {
      expect(online.join(connection('tabs', 'third'))).toBeUndefined();
    }

    expect(online.join(connection('tabs', 'third'))).toBe(CloseCode.TooMany);
  });

  it('hands a ticket frame to the renewal of its connection', () => {
    const ada = connection('ada');
    online.join(ada);
    online.receive(ada, ticketFrame('fresh'));

    expect(ada.renew).toHaveBeenCalledWith('fresh');
  });

  it.each([
    ['an area that is no key', presence('<img src=x>', true)],
    ['an area that is too long', presence('a'.repeat(65), true)],
    ['an unknown frame', Uint8Array.of(1, 0)],
    ['a broken frame', Uint8Array.of(COLLAB_ONLINE_MESSAGE)],
  ])('closes with 4400 on %s', (_name, data) => {
    const ada = connection('ada');
    online.join(ada);
    online.receive(ada, data);

    expect(ada.socket.closed).toBe(CloseCode.BadRequest);
  });

  it('closes a connection that sends too many frames with 4429', () => {
    const ada = connection('ada');
    online.join(ada);

    for (let i = 0; i <= CollabOnlineLimits.framesPerSecond; i++) {
      online.receive(ada, presence('navbar.articles', i % 2 === 0));
    }

    expect(ada.socket.closed).toBe(CloseCode.TooMany);
  });

  it('stays at one frame per connection and batch with a thousand people online', () => {
    const people = Array.from(
      { length: CollabOnlineLimits.connectionsPerTenant },
      (_, i) => connection(`user-${i}`)
    );
    people.forEach(person => online.join(person));

    for (let second = 0; second < 60; second++) {
      people.forEach((person, i) => {
        if ((i + second) % 10 === 0) {
          online.receive(person, presence(`navbar.area${second % 7}`, true));
        }
      });
      vi.advanceTimersByTime(1000);
    }

    const batches = 60_000 / CollabOnlineTimings.batch;

    for (const { socket } of people) {
      expect(socket.frames.length).toBeLessThanOrEqual(batches + 1);
    }
  });
});
