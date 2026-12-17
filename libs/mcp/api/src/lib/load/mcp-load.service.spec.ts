import {
  DragonflyConnection,
  MemoryDragonflyConnection,
} from '@wepublish/dragonfly/api';
import { FakeDragonfly } from '@wepublish/dragonfly/api/testing';
import { McpLoadService } from './mcp-load.service';

const START = new Date('2026-12-17T10:00:00Z');

const at = (minutes: number, seconds = 0) =>
  vi.setSystemTime(START.getTime() + minutes * 60_000 + seconds * 1000);

const zero = { calls: 0, errors: 0, refused: 0, durationMs: 0 };

describe('McpLoadService', () => {
  let services: McpLoadService[] = [];

  const service = (
    connection: DragonflyConnection = new MemoryDragonflyConnection()
  ) => {
    const created = new McpLoadService(connection);
    services.push(created);

    return created;
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: START });
  });

  afterEach(async () => {
    await Promise.all(services.map(created => created.onModuleDestroy()));
    services = [];
    vi.useRealTimers();
  });

  it('counts calls, errors, refusals and time per client and minute', async () => {
    const load = service();

    load.record('webui', 'ok', 120);
    load.record('webui', 'error', 30);
    load.record('webui', 'refused', 10_000);
    load.record('claude', 'ok', 5);

    const { clients } = await load.read(2);
    const webui = clients.find(({ clientId }) => clientId === 'webui');

    expect(webui?.minutes).toEqual([
      { start: new Date(START.getTime() - 60_000), ...zero },
      { start: START, calls: 2, errors: 1, refused: 1, durationMs: 150 },
    ]);
    expect(webui?.lastHour).toEqual({
      calls: 2,
      errors: 1,
      refused: 1,
      durationMs: 150,
    });
    expect(webui?.lastUsedAt).toEqual(START);
    expect(
      clients.find(({ clientId }) => clientId === 'claude')?.lastDay
    ).toEqual({ calls: 1, errors: 0, refused: 0, durationMs: 5 });
  });

  it('lists the minutes oldest first, and sums the last hour and the last day', async () => {
    const load = service();

    at(-1);
    load.record('webui', 'ok', 100);
    at(30);
    load.record('webui', 'ok', 200);
    at(23 * 60);
    load.record('webui', 'ok', 400);
    at(23 * 60 + 59);
    load.record('webui', 'error', 800);
    at(23 * 60 + 59, 30);

    const [webui] = (await load.read(60)).clients;

    expect(webui.minutes).toHaveLength(60);
    expect(webui.minutes[0].start).toEqual(
      new Date(START.getTime() + 23 * 60 * 60_000)
    );
    expect(webui.minutes[0]).toMatchObject({ calls: 1, durationMs: 400 });
    expect(webui.minutes[59]).toMatchObject({ calls: 1, errors: 1 });
    expect(webui.lastHour).toEqual({
      calls: 2,
      errors: 1,
      refused: 0,
      durationMs: 1200,
    });
    expect(webui.lastDay).toEqual({
      calls: 3,
      errors: 1,
      refused: 0,
      durationMs: 1400,
    });
    expect(webui.lastUsedAt).toEqual(
      new Date(START.getTime() + (23 * 60 + 59) * 60_000)
    );
  });

  it('forgets what is older than a day', async () => {
    const load = service();

    load.record('webui', 'ok', 100);
    at(24 * 60 + 1);

    expect((await load.read(60)).clients).toEqual([]);
  });

  it('lists the most recently used client first', async () => {
    const load = service();

    load.record('claude', 'ok');
    at(1);
    load.record('webui', 'ok');

    expect(
      (await load.read(1)).clients.map(({ clientId }) => clientId)
    ).toEqual(['webui', 'claude']);
  });

  it('adds what other replicas counted, and its own calls only once', async () => {
    const dragonfly = new FakeDragonfly();
    const here = service(dragonfly);
    const there = service(dragonfly);

    here.record('webui', 'ok', 100);
    there.record('webui', 'error', 50);
    there.record('claude', 'refused');
    await vi.advanceTimersByTimeAsync(10_000);
    here.record('webui', 'ok', 1);

    const answer = await here.read(1);

    expect(answer.sharedAcrossReplicas).toBe(true);
    expect(
      answer.clients.find(({ clientId }) => clientId === 'webui')?.lastHour
    ).toEqual({ calls: 3, errors: 1, refused: 0, durationMs: 151 });
    expect(
      answer.clients.find(({ clientId }) => clientId === 'claude')?.lastHour
    ).toEqual({ calls: 0, errors: 0, refused: 1, durationMs: 0 });
  });

  it('writes again what a replica counted after it wrote, without counting it twice', async () => {
    const dragonfly = new FakeDragonfly();
    const here = service(dragonfly);
    const there = service(dragonfly);

    there.record('webui', 'ok', 10);
    await vi.advanceTimersByTimeAsync(10_000);
    there.record('webui', 'ok', 10);
    await vi.advanceTimersByTimeAsync(10_000);

    expect((await here.read(1)).clients[0].lastHour).toMatchObject({
      calls: 2,
      durationMs: 20,
    });
  });

  it('keeps counting in this replica while Dragonfly is away', async () => {
    const dragonfly = new FakeDragonfly();
    const load = service(dragonfly);
    dragonfly.down();

    load.record('webui', 'ok', 100);
    await vi.advanceTimersByTimeAsync(10_000);

    const answer = await load.read(1);
    expect(answer.sharedAcrossReplicas).toBe(false);
    expect(answer.clients[0].lastHour).toMatchObject({ calls: 1 });

    dragonfly.up();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(
      (await service(dragonfly).read(1)).clients[0].lastHour
    ).toMatchObject({ calls: 1 });
  });

  it('says when it counts this replica only', async () => {
    expect((await service().read(1)).sharedAcrossReplicas).toBe(false);
  });

  it('sends only commands the ACL allows, under its own keys, with counts and client ids only', async () => {
    const dragonfly = new FakeDragonfly();
    const load = service(dragonfly);

    load.record('webui', 'ok', 100);
    await vi.advanceTimersByTimeAsync(10_000);
    await load.read(60);

    expect(new Set(dragonfly.commands.map(([name]) => name))).toEqual(
      new Set(['SET', 'INCR', 'MGET'])
    );
    expect(
      dragonfly.commands
        .flatMap(([name, ...rest]) => (name === 'MGET' ? rest : [rest[0]]))
        .every(key => key.startsWith('mcp-load:'))
    ).toBe(true);
    expect(
      dragonfly.commands
        .filter(([name]) => name === 'SET')
        .every(command => command.includes('PX'))
    ).toBe(true);
  });

  it('writes nothing while nothing happens', async () => {
    const dragonfly = new FakeDragonfly();
    service(dragonfly);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(dragonfly.commands).toEqual([]);
  });

  it('writes what is left when the API stops', async () => {
    const dragonfly = new FakeDragonfly();
    const load = service(dragonfly);

    load.record('webui', 'ok', 100);
    await load.onModuleDestroy();

    expect(
      (await service(dragonfly).read(1)).clients[0].lastHour
    ).toMatchObject({ calls: 1 });
  });

  it('tells how many tool calls run and wait in this replica', async () => {
    const load = service();

    expect(await load.read(1)).toMatchObject({
      running: 0,
      waiting: 0,
      capacity: 0,
    });

    load.watch(() => ({ running: 3, waiting: 2, capacity: 4 }));

    expect(await load.read(1)).toMatchObject({
      running: 3,
      waiting: 2,
      capacity: 4,
    });
  });
});
