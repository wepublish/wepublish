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
      const { gt, lt, not, in: within } = condition as Record<string, unknown>;

      return (
        (gt === undefined || (value as Date) > (gt as Date)) &&
        (lt === undefined || (value as Date) < (lt as Date)) &&
        (not === undefined || (value !== null && value !== not)) &&
        (within === undefined || (within as unknown[]).includes(value))
      );
    }

    return value instanceof Date && condition instanceof Date ?
        value.getTime() === condition.getTime()
      : value === condition;
  });

/**
 * Enough of Prisma's delegate API for the tables /mcp uses, in memory.
 * Returns copies, as Prisma does, so tests see only what was written, and
 * leaves out the columns PrismaService omits unless a query asks for them.
 */
function table(defaults: () => Row = () => ({}), omitted: string[] = []) {
  const rows: Row[] = [];
  const copy = (row: Row | undefined, omit: Record<string, boolean> = {}) =>
    row ?
      Object.fromEntries(
        Object.entries(row).filter(
          ([column]) => !(omit[column] ?? omitted.includes(column))
        )
      )
    : null;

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
    async findUnique({
      where,
      omit,
    }: {
      where: Where;
      omit?: Record<string, boolean>;
    }) {
      return copy(
        rows.find(row => matches(row, where)),
        omit
      );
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
    async findMany({
      where,
      orderBy,
    }: { where?: Where; orderBy?: { createdAt: 'asc' | 'desc' } } = {}) {
      const found = rows.filter(row => matches(row, where));

      if (orderBy) {
        const sign = orderBy.createdAt === 'desc' ? -1 : 1;
        found.sort(
          (a, b) => sign * (Number(a['createdAt']) - Number(b['createdAt']))
        );
      }

      return found.map(row => copy(row) as Row);
    },
    async update({ where, data }: { where: Where; data: Row }) {
      const row = rows.find(candidate => matches(candidate, where));

      if (!row) {
        throw Object.assign(new Error('Record to update not found.'), {
          code: 'P2025',
        });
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
    async groupBy({ by, where }: { by: string[]; where?: Where }) {
      const groups = new Map<string, Row[]>();

      for (const row of rows.filter(row => matches(row, where))) {
        const key = JSON.stringify(by.map(column => row[column]));
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }

      return [...groups.values()].map(group => ({
        ...Object.fromEntries(by.map(column => [column, group[0][column]])),
        _max: {
          createdAt: new Date(
            Math.max(...group.map(row => Number(row['createdAt'])))
          ),
        },
      }));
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
    privacyMode: null,
    createdAt: new Date(),
  })),
  mcpClient: table(() => ({
    id: `client-row-${++ids}`,
    createdAt: new Date(),
    modifiedAt: new Date(),
    maxAccess: 'read',
    enforcePrivacyMode: true,
    revokedAt: null,
    pausedAt: null,
    createdById: null,
  })),
  user: table(
    () => ({ wepublishLoginSubject: null }),
    ['password', 'totpSecret', 'pendingEmailTokenHash']
  ),
  userRole: table(),
});

export type MemoryPrisma = ReturnType<typeof memoryPrisma>;
