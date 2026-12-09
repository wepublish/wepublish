import { compileIdFilter, compileIdWhere } from './id-filter';
import { compileRelatedIds } from './related-ids-filter';

describe('compileIdFilter', () => {
  it('keeps equals, in and notIn', () => {
    expect(
      compileIdFilter({ equals: 'a', in: ['b', 'c'], notIn: ['d'] })
    ).toEqual({ equals: 'a', in: ['b', 'c'], notIn: ['d'] });
  });

  it('keeps empty lists, so that an empty in matches nothing like in Prisma', () => {
    expect(compileIdFilter({ in: [], notIn: ['d'] })).toEqual({
      in: [],
      notIn: ['d'],
    });
  });

  it('returns no filter when no operator is given', () => {
    expect(compileIdFilter({})).toBeUndefined();
    expect(
      compileIdFilter({ equals: null, in: null, notIn: null })
    ).toBeUndefined();
  });
});

describe('compileIdWhere', () => {
  it('filters on the record id', () => {
    expect(compileIdWhere({ in: ['a'] })).toEqual({ id: { in: ['a'] } });
  });

  it('returns no filter when no operator is given', () => {
    expect(compileIdWhere({})).toBeUndefined();
    expect(compileIdWhere({ in: [] })).toEqual({ id: { in: [] } });
  });
});

describe('compileRelatedIds', () => {
  const toTagWhere = (tagId: object) => ({ tagId });

  it('maps some and none onto the join column', () => {
    expect(
      compileRelatedIds(
        {
          some: { id: { in: ['a', 'b'] } },
          none: { id: { equals: 'c' } },
        },
        toTagWhere
      )
    ).toEqual({
      some: { tagId: { in: ['a', 'b'] } },
      none: { tagId: { equals: 'c' } },
    });
  });

  it('keeps an empty in, so that the side matches nothing like in Prisma', () => {
    expect(compileRelatedIds({ some: { id: { in: [] } } }, toTagWhere)).toEqual(
      { some: { tagId: { in: [] } } }
    );
  });

  it('reads a side without an operator as "has any" or "has none", like Prisma', () => {
    expect(
      compileRelatedIds({ some: { id: {} }, none: { id: {} } }, toTagWhere)
    ).toEqual({ some: {}, none: {} });
  });

  it('returns no filter when neither side is given', () => {
    expect(compileRelatedIds({}, toTagWhere)).toBeUndefined();
    expect(
      compileRelatedIds({ some: null, none: null }, toTagWhere)
    ).toBeUndefined();
  });
});
