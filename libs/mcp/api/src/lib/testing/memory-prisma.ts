type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const matches = (row: Row, where: Where = {}): boolean =>
  Object.entries(where).every(([key, condition]) => {
    if (key === 'model_idHash') {
      return matches(row, condition as Where);
    }

    const value = row[key];

    if (condition === null) {
      return value === null || value === undefined;
    }

    if (
      condition &&
      typeof condition === 'object' &&
      !(condition instanceof Date)
    ) {
      const { gt, lt, in: within } = condition as Record<string, unknown>;

      return (
        (gt === undefined || (value as Date) > (gt as Date)) &&
        (lt === undefined || (value as Date) < (lt as Date)) &&
        (within === undefined || (within as unknown[]).includes(value))
      );
    }

    return value instanceof Date && condition instanceof Date ?
        value.getTime() === condition.getTime()
      : value === condition;
  });

/**
 * Enough of Prisma's delegate API for the tables /mcp uses, in memory.
 * Returns copies, as Prisma does, so tests see only what was written.
 */
function table(defaults: () => Row = () => ({})) {
  const rows: Row[] = [];
  const copy = (row: Row | undefined) => (row ? { ...row } : null);

  return {
    rows,
    async create({ data }: { data: Row }) {
      const row = { ...defaults(), ...data };
      rows.push(row);
      return { ...row };
    },
    async upsert({
      where,
      create,
      update,
    }: {
      where: Where;
      create: Row;
      update: Row;
    }) {
      const existing = rows.find(row => matches(row, where));

      if (existing) {
        Object.assign(existing, update);
        return { ...existing };
      }

      return this.create({ data: create });
    },
    async findUnique({ where }: { where: Where }) {
      return copy(rows.find(row => matches(row, where)));
    },
    async findUniqueOrThrow({ where }: { where: Where }) {
      const row = rows.find(candidate => matches(candidate, where));

      if (!row) {
        throw new Error('No record was found.');
      }

      return { ...row };
    },
    async findFirst({ where }: { where?: Where } = {}) {
      return copy(rows.find(row => matches(row, where)));
    },
    async findMany({ where }: { where?: Where } = {}) {
      return rows.filter(row => matches(row, where)).map(row => ({ ...row }));
    },
    async update({ where, data }: { where: Where; data: Row }) {
      const row = rows.find(candidate => matches(candidate, where));

      if (!row) {
        throw new Error('Record to update not found.');
      }

      Object.assign(row, data);
      return { ...row };
    },
    async updateMany({ where, data }: { where?: Where; data: Row }) {
      const found = rows.filter(row => matches(row, where));
      found.forEach(row => Object.assign(row, data));
      return { count: found.length };
    },
    async deleteMany({ where }: { where?: Where } = {}) {
      const keep = rows.filter(row => !matches(row, where));
      const count = rows.length - keep.length;
      rows.splice(0, rows.length, ...keep);
      return { count };
    },
    async count({ where }: { where?: Where } = {}) {
      return rows.filter(row => matches(row, where)).length;
    },
  };
}

let ids = 0;

export const memoryPrisma = () => ({
  mcpOAuthArtifact: table(() => ({
    grantId: null,
    accountId: null,
    clientId: null,
    uid: null,
    consumedAt: null,
    stamp: null,
    createdAt: new Date(),
  })),
  mcpClient: table(() => ({
    id: `client-row-${++ids}`,
    createdAt: new Date(),
    modifiedAt: new Date(),
    maxAccess: 'read',
    revokedAt: null,
    createdById: null,
  })),
  user: table(),
  userRole: table(),
});

export type MemoryPrisma = ReturnType<typeof memoryPrisma>;
