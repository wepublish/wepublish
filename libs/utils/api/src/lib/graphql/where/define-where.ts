import { BadRequestException } from '@nestjs/common';

export type LogicalWhereOf<F> = F & {
  AND?: LogicalWhereOf<F>[] | null;
  OR?: LogicalWhereOf<F>[] | null;
  NOT?: LogicalWhereOf<F>[] | null;
};

export type WhereFieldCompilers<F, W> = {
  [K in keyof F]-?: (value: NonNullable<F[K]>) => W | undefined;
};

export type PrismaLogicalWhere<W> = {
  AND?: W | W[];
  OR?: W[];
  NOT?: W | W[];
};

export interface WhereLimits {
  maxDepth: number;
  maxConditions: number;
}

export const DEFAULT_WHERE_LIMITS: WhereLimits = {
  maxDepth: 4,
  maxConditions: 25,
};

export interface WhereOptions<W> {
  /**
   * A filter no record matches, such as `{ id: { in: [] } }`. Needed because
   * Prisma drops an empty `OR` that sits inside an `AND` list.
   */
  nothing: W;
  limits?: WhereLimits;
}

const LOGICAL_KEYS = ['AND', 'OR', 'NOT'] as const;

const toList = <T>(value: T | T[] | null | undefined): T[] => {
  if (value == null) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
};

const isDefined = <T>(value: T | undefined): value is T => value !== undefined;

type AnyWhere = Record<string, unknown>;

const countConditions = (
  node: AnyWhere,
  depth: number,
  limits: WhereLimits
): number => {
  if (depth > limits.maxDepth) {
    throw new BadRequestException(
      `Filter rules may be nested at most ${limits.maxDepth} levels deep.`
    );
  }

  const ownConditions = Object.entries(node).filter(
    ([key, value]) =>
      value != null && !(LOGICAL_KEYS as readonly string[]).includes(key)
  ).length;

  return LOGICAL_KEYS.reduce(
    (count, key) =>
      toList(node[key] as AnyWhere | AnyWhere[]).reduce(
        (sum, child) => sum + countConditions(child, depth + 1, limits),
        count
      ),
    ownConditions
  );
};

export const assertWhereWithinLimits = (
  where: object | null | undefined,
  limits: WhereLimits = DEFAULT_WHERE_LIMITS
) => {
  if (!where) {
    return;
  }

  if (countConditions(where as AnyWhere, 1, limits) > limits.maxConditions) {
    throw new BadRequestException(
      `Filter rules may contain at most ${limits.maxConditions} conditions.`
    );
  }
};

/**
 * `undefined` stands for "matches everything" while compiling, so that no `{}`
 * ever reaches an `AND`/`OR` list, where Prisma 7 would drop it.
 */
export const defineWhere = <F extends object, W extends PrismaLogicalWhere<W>>(
  fields: WhereFieldCompilers<F, W>,
  { nothing, limits = DEFAULT_WHERE_LIMITS }: WhereOptions<W>
) => {
  const fieldNames = Object.keys(fields) as (keyof F)[];

  const compileNode = (node: LogicalWhereOf<F>): W | undefined => {
    const parts: W[] = [];

    for (const field of fieldNames) {
      const value = node[field];

      if (value == null) {
        continue;
      }

      const compiled = fields[field](value as NonNullable<F[keyof F]>);

      if (compiled) {
        parts.push(compiled);
      }
    }

    parts.push(...toList(node.AND).map(compileNode).filter(isDefined));

    if (node.OR != null) {
      const branches = toList(node.OR).map(compileNode);

      if (!branches.length) {
        parts.push(nothing);
      } else if (branches.every(isDefined)) {
        parts.push(
          branches.length === 1 ? branches[0] : ({ OR: branches } as W)
        );
      }
    }

    const negated = toList(node.NOT).map(compileNode);

    if (!negated.every(isDefined)) {
      parts.push(nothing);
    } else if (negated.length) {
      parts.push({ NOT: negated } as W);
    }

    if (!parts.length) {
      return undefined;
    }

    return parts.length === 1 ? parts[0] : ({ AND: parts } as W);
  };

  return (where?: LogicalWhereOf<F> | null): W | undefined => {
    if (!where) {
      return undefined;
    }

    assertWhereWithinLimits(where, limits);

    return compileNode(where);
  };
};
