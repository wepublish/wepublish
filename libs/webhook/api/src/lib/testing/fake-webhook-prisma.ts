/* eslint-disable @typescript-eslint/no-explicit-any */
import { PrismaClient } from '@prisma/client';

type Row = Record<string, any>;
type Where = Record<string, any>;

const same = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date ?
    a.getTime() === b.getTime()
  : (a ?? null) === (b ?? null);

const matches = (row: Row, where: Where = {}): boolean =>
  Object.entries(where).every(([key, condition]) => {
    const value = row[key];

    if (
      condition === null ||
      typeof condition !== 'object' ||
      condition instanceof Date
    ) {
      return same(value, condition);
    }

    return Object.entries(condition).every(([operator, operand]) => {
      switch (operator) {
        case 'in':
          return (operand as unknown[]).includes(value);
        case 'has':
          return (value as unknown[]).includes(operand);
        case 'not':
          return !same(value, operand);
        case 'lte':
          return value != null && value <= (operand as Date);
        case 'lt':
          return value != null && value < (operand as Date);
        case 'gt':
          return value != null && value > (operand as Date);
        default:
          throw new Error(`The fake does not know the filter "${operator}"`);
      }
    });
  });

const apply = (row: Row, data: Row) => {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in value) {
      row[key] += value.increment;
    } else {
      row[key] = value;
    }
  }
};

class Table {
  rows: Row[] = [];
  private nextId = 1;

  constructor(
    private name: string,
    private defaults: () => Row = () => ({}),
    private unique: string[] = []
  ) {}

  add(row: Row): Row {
    const created: Row = {
      id: `${this.name}-${this.nextId++}`,
      ...this.defaults(),
      ...row,
    };
    this.rows.push(created);

    return created;
  }

  protected read(row: Row): Row {
    return structuredClone(row);
  }

  // Like Prisma, a `select` returns the named fields and nothing else.
  private pick(row: Row, select?: Record<string, boolean>): Row {
    const read = this.read(row);

    return select ?
        Object.fromEntries(
          Object.keys(select)
            .filter(key => select[key])
            .map(key => [key, read[key]])
        )
      : read;
  }

  async findMany({ where, take, orderBy, select }: Row = {}) {
    let found = this.rows.filter(row => matches(row, where));

    if (orderBy) {
      const [[key, direction]] = Object.entries(orderBy) as [string, string][];
      found = [...found].sort(
        (a, b) => (a[key] > b[key] ? 1 : -1) * (direction === 'asc' ? 1 : -1)
      );
    }

    return found
      .slice(0, take ?? found.length)
      .map(row => this.pick(row, select));
  }

  async findUnique({ where, select }: Row) {
    const found = this.rows.find(row => matches(row, where));

    return found ? this.pick(found, select) : null;
  }

  async create({ data, select }: Row) {
    return this.pick(this.add(data), select);
  }

  async createMany({ data, skipDuplicates }: Row) {
    let count = 0;

    for (const row of data as Row[]) {
      const duplicate =
        this.unique.length > 0 &&
        this.unique.every(key => row[key] != null) &&
        this.rows.some(existing =>
          this.unique.every(key => existing[key] === row[key])
        );

      if (duplicate) {
        if (!skipDuplicates) {
          throw new Error('Unique constraint failed');
        }

        continue;
      }

      this.add(row);
      count++;
    }

    return { count };
  }

  async createManyAndReturn({ data, skipDuplicates, select }: Row) {
    const created: Row[] = [];

    for (const row of data as Row[]) {
      const before = this.rows.length;

      await this.createMany({ data: [row], skipDuplicates });

      if (this.rows.length > before) {
        created.push(this.pick(this.rows[this.rows.length - 1], select));
      }
    }

    return created;
  }

  async update({ where, data, select }: Row) {
    const found = this.rows.find(row => matches(row, where));

    if (!found) {
      throw new Error(`No ${this.name} to update`);
    }

    apply(found, data);

    return this.pick(found, select);
  }

  // No await before the rows change: like the single SQL statement it stands
  // for, two callers cannot both see the row in its old state.
  async updateMany({ where, data }: Row) {
    const found = this.rows.filter(row => matches(row, where));
    found.forEach(row => apply(row, data));

    return { count: found.length };
  }

  async deleteMany({ where }: Row = {}) {
    const before = this.rows.length;
    this.rows = this.rows.filter(row => !matches(row, where));

    return { count: before - this.rows.length };
  }
}

/** Deliveries are read with their event and endpoint, as the sender asks. */
class DeliveryTable extends Table {
  constructor(private db: FakeWebhookPrisma) {
    super(
      'delivery',
      () => ({
        createdAt: new Date(),
        status: 'pending',
      }),
      ['eventId', 'endpointId']
    );
  }

  protected override read(row: Row) {
    return structuredClone({
      ...row,
      event: this.db.webhookEvent.rows.find(({ id }) => id === row.eventId),
      endpoint: this.db.webhookEndpoint.rows.find(
        ({ id }) => id === row.endpointId
      ),
    });
  }
}

/**
 * Just enough of Prisma, in memory, for the webhook specs. Rows change as
 * they would in the database (unique keys, `updateMany` with its `where`),
 * so a spec can assert on what was stored, not on which call was made.
 */
export class FakeWebhookPrisma {
  webhookEndpoint = new Table('endpoint', () => ({
    description: '',
    eventTypes: [],
    includePersonalData: false,
    secret: 'encrypted:whsec_c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0MTI=',
    previousSecret: null,
    previousSecretExpiresAt: null,
    status: 'active',
    statusReason: null,
    createdById: 'admin',
    apiTokenId: null,
    lastSuccessAt: null,
    failingSince: null,
  }));

  webhookEvent = new Table(
    'event',
    () => ({
      createdAt: new Date(),
      subjectType: null,
      subjectId: null,
      dedupeKey: null,
    }),
    ['dedupeKey']
  );

  webhookAttempt = new Table('attempt');
  user = new Table('user');
  userRole = new Table('role');
  apiToken = new Table('token');

  webhookDelivery = new DeliveryTable(this);

  async $transaction<Result>(run: (tx: this) => Promise<Result>) {
    return run(this);
  }

  asPrisma() {
    return this as unknown as PrismaClient;
  }
}
