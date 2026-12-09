import { BadRequestException } from '@nestjs/common';
import {
  assertWhereWithinLimits,
  defineWhere,
  LogicalWhereOf,
} from './define-where';

type Fields = {
  color?: string | null;
  size?: number | null;
};

type Compiled = {
  color?: string;
  size?: { gte: number };
  AND?: Compiled | Compiled[];
  OR?: Compiled[];
  NOT?: Compiled | Compiled[];
  nothing?: true;
};

const NOTHING: Compiled = { nothing: true };

const compile = defineWhere<Fields, Compiled>(
  {
    color: color => (color ? { color } : undefined),
    size: size => ({ size: { gte: size } }),
  },
  { nothing: NOTHING }
);

describe('defineWhere', () => {
  it('compiles a single condition', () => {
    expect(compile({ color: 'red' })).toEqual({ color: 'red' });
  });

  it('combines several fields of one rule so that all of them must hold', () => {
    expect(compile({ color: 'red', size: 2 })).toEqual({
      AND: [{ color: 'red' }, { size: { gte: 2 } }],
    });
  });

  it('keeps AND, OR and NOT nested the way they were written', () => {
    expect(
      compile({
        AND: [
          { OR: [{ color: 'red' }, { color: 'blue' }] },
          { NOT: [{ size: 10 }] },
        ],
      })
    ).toEqual({
      AND: [
        { OR: [{ color: 'red' }, { color: 'blue' }] },
        { NOT: [{ size: { gte: 10 } }] },
      ],
    });
  });

  it('combines fields with the groups next to them so that all of them must hold', () => {
    expect(
      compile({
        color: 'red',
        OR: [{ size: 1 }, { size: 2 }],
        NOT: [{ color: 'blue' }],
      })
    ).toEqual({
      AND: [
        { color: 'red' },
        { OR: [{ size: { gte: 1 } }, { size: { gte: 2 } }] },
        { NOT: [{ color: 'blue' }] },
      ],
    });
  });

  it('reads NOT with several conditions as none of them', () => {
    expect(compile({ NOT: [{ color: 'red' }, { color: 'blue' }] })).toEqual({
      NOT: [{ color: 'red' }, { color: 'blue' }],
    });
  });

  it('unwraps an OR or AND that is left with a single condition', () => {
    expect(compile({ OR: [{ color: 'red' }] })).toEqual({ color: 'red' });
    expect(compile({ AND: [{ color: 'red' }] })).toEqual({ color: 'red' });
  });

  it('returns no filter when there are no rules', () => {
    expect(compile(undefined)).toBeUndefined();
    expect(compile(null)).toBeUndefined();
    expect(compile({})).toBeUndefined();
  });

  it('reads a rule without conditions, an empty AND and an empty NOT as matching everything, like Prisma', () => {
    expect(compile({ AND: [], NOT: [] })).toBeUndefined();
    expect(
      compile({ color: 'red', AND: [{}, { color: '' }], NOT: [], OR: null })
    ).toEqual({ color: 'red' });
  });

  it('reads an empty OR as matching nothing, like Prisma', () => {
    expect(compile({ OR: [] })).toEqual(NOTHING);
    expect(compile({ color: 'red', OR: [] })).toEqual({
      AND: [{ color: 'red' }, NOTHING],
    });
  });

  it('reads an OR with a branch that matches everything as matching everything', () => {
    expect(compile({ OR: [{}, { color: 'red' }] })).toBeUndefined();
    expect(compile({ size: 1, OR: [{ color: '' }, { color: 'red' }] })).toEqual(
      { size: { gte: 1 } }
    );
  });

  it('reads NOT of a rule that matches everything as matching nothing', () => {
    expect(compile({ NOT: [{}] })).toEqual(NOTHING);
    expect(compile({ NOT: [{ color: 'red' }, { AND: [] }] })).toEqual(NOTHING);
  });

  it('ignores fields it does not know', () => {
    expect(
      compile({ color: 'red', secret: 'x' } as LogicalWhereOf<Fields>)
    ).toEqual({ color: 'red' });
  });

  it('accepts a single rule where a list is expected', () => {
    expect(
      compile({ AND: { color: 'red' } } as unknown as LogicalWhereOf<Fields>)
    ).toEqual({ color: 'red' });
  });

  it('refuses rules nested deeper than the limit', () => {
    const shallow = defineWhere<Fields, Compiled>(
      { color: color => ({ color }), size: size => ({ size: { gte: size } }) },
      { nothing: NOTHING, limits: { maxDepth: 2, maxConditions: 10 } }
    );

    expect(shallow({ AND: [{ color: 'red' }] })).toEqual({ color: 'red' });
    expect(() => shallow({ AND: [{ OR: [{ color: 'red' }] }] })).toThrow(
      BadRequestException
    );
  });

  it('refuses more conditions than the limit', () => {
    const small = defineWhere<Fields, Compiled>(
      { color: color => ({ color }), size: size => ({ size: { gte: size } }) },
      { nothing: NOTHING, limits: { maxDepth: 10, maxConditions: 2 } }
    );

    expect(small({ color: 'red', OR: [{ size: 1 }] })).toBeDefined();
    expect(() =>
      small({ color: 'red', OR: [{ size: 1 }, { size: 2 }] })
    ).toThrow(BadRequestException);
  });
});

describe('assertWhereWithinLimits', () => {
  it('accepts no rules and rules within the default limits', () => {
    expect(() => assertWhereWithinLimits(undefined)).not.toThrow();
    expect(() =>
      assertWhereWithinLimits({ AND: [{ OR: [{ NOT: [{ id: {} }] }] }] })
    ).not.toThrow();
  });

  it('refuses rules beyond the default limits', () => {
    expect(() =>
      assertWhereWithinLimits({
        AND: [{ OR: [{ NOT: [{ AND: [{ id: {} }] }] }] }],
      })
    ).toThrow(BadRequestException);
    expect(() =>
      assertWhereWithinLimits({
        OR: Array.from({ length: 26 }, (_, index) => ({ id: index })),
      })
    ).toThrow(BadRequestException);
  });
});
